import { logError } from "./log";
// Imports approved TNGO News articles from the TNGO Newsroom in Notion.
//  - Reads only rows whose Status is Approved (the editorial approval gate), and for
//    series that share a database only rows whose Series matches.
//  - Converts the linked edition page (or, when Edition page is empty, the row's own
//    page) into the stored article body.
//  - Upserts by slug, so a repeated import updates the article and never duplicates it.
//  - On the live site, writes back Status → Published and Live URL → the tngo.tv page.
//    The test site imports read-only and never changes Notion, so it cannot consume an
//    approval meant for the live site.
// The Notion token comes from the hosted secret NOTION_TOKEN and is never logged.
import { HERO_RULES, heroProblem, originalPhotoProblem, readImageInfo } from "../domain/news-image";
import {
  NEWS_SERIES,
  canonicalArticleUrl,
  notionBlocksToArticle,
  parseNewsRow,
  rowInSource,
  type NewsRowFields,
  type NewsSource,
  type NotionBlock,
  type NotionRow,
} from "../domain/news";
import { wroteRow } from "./d1-changes";

type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number } }>;
      first(): Promise<unknown>;
    };
  };
};

export type NewsSyncOptions = {
  db: D1Like;
  token: string;
  /** "live" writes back to Notion; "test" is read-only. */
  mode: "live" | "test";
  /** Skip the run when the last attempt is more recent than this. */
  minIntervalSeconds: number;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  /** Saves a checked headline photo in TNGO's own storage (R2). */
  preparePhoto?: (slug: string, bytes: Uint8Array, focal?: number) => Promise<Hero>;
  storeImage: (key: string, bytes: Uint8Array, contentType: string) => Promise<void>;
};

export type NewsSyncResult = {
  ran: boolean;
  imported: string[];
  skipped: Array<{ headline: string; reason: string }>;
  writeBackFailed: string[];
  error?: string;
};

const NOTION_API = "https://api.notion.com/v1";
const NOTION_VERSION = "2025-09-03";
const SOURCE = "notion:newsroom";
const MAX_BLOCK_REQUESTS = 60;

class NotionClient {
  requests = 0;
  constructor(
    private token: string,
    private fetchImpl: typeof fetch,
  ) {}
  async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      this.requests++;
      const response = await this.fetchImpl(`${NOTION_API}${path}`, {
        method: init.method ?? "GET",
        headers: {
          authorization: `Bearer ${this.token}`,
          "notion-version": NOTION_VERSION,
          "content-type": "application/json",
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (response.status === 429 && attempt === 0) {
        const wait = Math.min(Number(response.headers.get("retry-after") ?? "1") || 1, 5);
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        continue;
      }
      if (!response.ok)
        throw Object.assign(new Error(`Notion request failed (HTTP ${response.status})`), {
          status: response.status,
        });
      return (await response.json()) as T;
    }
    throw new Error("Notion is rate limiting; try again shortly.");
  }

  async approvedRows(source: NewsSource, statuses: string[]): Promise<NotionRow[]> {
    const status =
      statuses.length === 1
        ? { property: "Status", select: { equals: statuses[0] } }
        : { or: statuses.map((name) => ({ property: "Status", select: { equals: name } })) };
    const filter = source.select
      ? {
          and: [
            status,
            { property: source.select.property, select: { equals: source.select.equals } },
          ],
        }
      : status;
    const rows: NotionRow[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.call<{
        results: NotionRow[];
        has_more: boolean;
        next_cursor: string | null;
      }>(`/data_sources/${source.dataSourceId}/query`, {
        method: "POST",
        body: {
          page_size: 50,
          start_cursor: cursor,
          filter,
          sorts: [{ property: "Edition date", direction: "descending" }],
        },
      });
      rows.push(...page.results);
      cursor = page.has_more && page.next_cursor ? page.next_cursor : undefined;
    } while (cursor && rows.length < 200);
    return rows;
  }

  async blocks(blockId: string, depth = 0): Promise<NotionBlock[]> {
    const blocks: NotionBlock[] = [];
    let cursor: string | undefined;
    do {
      if (this.requests > MAX_BLOCK_REQUESTS)
        throw new Error("The edition page is too large to import.");
      const query = new URLSearchParams({ page_size: "100" });
      if (cursor) query.set("start_cursor", cursor);
      const page = await this.call<{
        results: NotionBlock[];
        has_more: boolean;
        next_cursor: string | null;
      }>(`/blocks/${blockId}/children?${query}`);
      blocks.push(...page.results);
      cursor = page.has_more && page.next_cursor ? page.next_cursor : undefined;
    } while (cursor);
    if (depth < 2) {
      for (const block of blocks) {
        if (
          block.has_children &&
          block.id &&
          ["bulleted_list_item", "numbered_list_item", "quote", "callout"].includes(block.type)
        ) {
          block.children = await this.blocks(block.id, depth + 1);
        }
      }
    }
    return blocks;
  }

  markPublished(rowId: string, liveUrl: string, note: string) {
    return this.call(`/pages/${rowId}`, {
      method: "PATCH",
      body: {
        properties: {
          Status: { select: { name: "Published" } },
          "Live URL": { url: liveUrl },
          "Site notes": { rich_text: [{ text: { content: note } }] },
        },
      },
    });
  }

  /** Sends an approved row back to Hold with the reason it could not be published. */
  markHold(rowId: string, note: string) {
    return this.call(`/pages/${rowId}`, {
      method: "PATCH",
      body: {
        properties: {
          Status: { select: { name: "Hold" } },
          "Site notes": { rich_text: [{ text: { content: note.slice(0, 1900) } }] },
        },
      },
    });
  }
}

type Hero = { key: string; width: number; height: number };

/** Downloads the headline photo, checks it against the photo standard and stores it. */
async function importHero(
  f: NewsRowFields,
  options: NewsSyncOptions,
  fetchImpl: typeof fetch,
): Promise<{ hero: Hero } | { problem: string }> {
  const source = f.heroFileUrl ?? f.heroImageUrl;
  if (!source)
    return {
      problem:
        "Add the headline photo in Hero image (4:3 to 16:9 landscape, at least 1920 pixels wide).",
    };
  let response: Response;
  try {
    response = await fetchImpl(source, { redirect: "follow", signal: AbortSignal.timeout(20000) });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.news.download", error);
    }

    return {
      problem: "The headline photo could not be downloaded. Upload it again in Hero image.",
    };
  }
  if (!response.ok)
    return {
      problem: `The headline photo could not be downloaded (HTTP ${response.status}). Upload it again in Hero image.`,
    };
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > HERO_RULES.maxBytes)
    return {
      problem:
        heroProblem({ type: "image/jpeg", width: 1920, height: 1080 }, declared) ??
        "The headline photo is too large.",
    };
  const bytes = new Uint8Array(await response.arrayBuffer());
  const info = readImageInfo(bytes);
  const problem = options.preparePhoto
    ? originalPhotoProblem(info, bytes.length)
    : heroProblem(info, bytes.length);
  if (problem || !info) return { problem: problem ?? "The headline photo could not be read." };
  if (options.preparePhoto) return { hero: await options.preparePhoto(f.slug, bytes, f.focalY) };
  // Older storage adapters can retain an already correctly framed original.
  if (info.width * 9 !== info.height * 16) throw new Error("Photo processing is unavailable.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = `${f.slug}/${hash}.${info.type.split("/")[1].replace("jpeg", "jpg")}`;
  await options.storeImage(`news/hero/${key}`, bytes, info.type);
  return { hero: { key, width: info.width, height: info.height } };
}

async function saveArticle(
  db: D1Like,
  f: NewsRowFields,
  bodyJson: string,
  now: string,
  hero: Hero,
) {
  await db
    .prepare(
      `
    INSERT INTO news_articles (slug, series, source_row_id, headline, blurb, lead_story, edition_date, hero_image_url,
      image_alt, image_credit, body_json, source_edited_at, published_at, updated_at, hero_image_key, hero_width, hero_height, section, sub_category, review_film_id, brand_slug, story_ids_json, flare_ids_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_row_id) DO UPDATE SET
      slug = excluded.slug,
      series = excluded.series, headline = excluded.headline,
      blurb = excluded.blurb, lead_story = excluded.lead_story, edition_date = excluded.edition_date,
      hero_image_url = excluded.hero_image_url, image_alt = excluded.image_alt, image_credit = excluded.image_credit,
      body_json = excluded.body_json, source_edited_at = excluded.source_edited_at, updated_at = excluded.updated_at,
      hero_image_key = excluded.hero_image_key, hero_width = excluded.hero_width, hero_height = excluded.hero_height,
      section = excluded.section, sub_category = excluded.sub_category, review_film_id = excluded.review_film_id, brand_slug = excluded.brand_slug, story_ids_json = excluded.story_ids_json, flare_ids_json = excluded.flare_ids_json
  `,
    )
    .bind(
      f.slug,
      f.series,
      f.rowId,
      f.headline,
      f.blurb,
      f.leadStory,
      f.editionDate,
      f.heroImageUrl?.startsWith("https://") ? f.heroImageUrl : null,
      f.imageAlt,
      f.imageCredit,
      bodyJson,
      f.sourceEditedAt,
      now,
      now,
      hero.key,
      hero.width,
      hero.height,
      f.section,
      f.subCategory,
      f.reviewFilmId,
      f.brandSlug,
      JSON.stringify(f.storyIds),
      JSON.stringify(f.flareIds),
    )
    .run();
}

/** Claims the sync slot; returns false when another run started within the interval. */
async function claim(db: D1Like, now: Date, minIntervalSeconds: number) {
  await db.prepare("INSERT OR IGNORE INTO news_sync_state (source) VALUES (?)").bind(SOURCE).run();
  const threshold = new Date(now.getTime() - minIntervalSeconds * 1000).toISOString();
  const result = await db
    .prepare(
      "UPDATE news_sync_state SET last_attempt_at = ? WHERE source = ? AND (last_attempt_at IS NULL OR last_attempt_at <= ?)",
    )
    .bind(now.toISOString(), SOURCE, threshold)
    .run();
  return wroteRow(result);
}

export async function syncNewsFromNotion(options: NewsSyncOptions): Promise<NewsSyncResult> {
  const result: NewsSyncResult = { ran: false, imported: [], skipped: [], writeBackFailed: [] };
  const now = (options.now ?? (() => new Date()))();
  if (!options.token) return { ...result, error: "NOTION_TOKEN is not configured." };
  if (!(await claim(options.db, now, options.minIntervalSeconds))) return result;
  result.ran = true;
  const fetchImpl = options.fetchImpl ?? fetch;
  const client = new NotionClient(options.token, fetchImpl);
  const statuses = options.mode === "live" ? ["Approved"] : ["Approved", "Published"];
  try {
    for (const series of NEWS_SERIES) {
      for (const row of await client.approvedRows(series.source, statuses)) {
        if (!rowInSource(row, series.source)) continue; // another series' row: never imported, never sent to Hold
        const parsed = parseNewsRow(row, series.id);
        const hold = async (headline: string, reason: string) => {
          result.skipped.push({ headline, reason });
          if (options.mode === "live") {
            try {
              await client.markHold(row.id, `Not published: ${reason}`);
            } catch (error) {
              const failure = error as { name?: string; status?: number } | null;
              if (
                failure?.name !== "AbortError" &&
                !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
              ) {
                logError("public.news.hold", error);
              }

              result.writeBackFailed.push(headline);
            }
          }
        };
        if (!parsed.ok) {
          await hold(String(row.id).slice(0, 8), parsed.reason);
          continue;
        }
        const f = parsed.fields;
        if (f.rowId.startsWith("studio:")) {
          await hold(f.headline, "That article belongs to Studio.");
          continue;
        }
        if (!statuses.includes(f.status)) continue; // defence in depth: the query filter is the gate, this re-checks it
        if (!f.imageAlt) f.imageAlt = f.headline; // optional: the headline describes the photo when no alt text is given
        const photo = await importHero(f, options, fetchImpl);
        if ("problem" in photo) {
          await hold(f.headline, photo.problem);
          continue;
        }
        client.requests = 0;
        const body = notionBlocksToArticle(await client.blocks(f.editionPageId), {
          masthead: series.masthead,
        });
        if (!body.length) {
          await hold(
            f.headline,
            f.bodyFromRow
              ? "Add the article to this row's page, or link it in Edition page."
              : "The edition page has no publishable content.",
          );
          continue;
        }
        try {
          await saveArticle(options.db, f, JSON.stringify(body), now.toISOString(), photo.hero);
        } catch (error) {
          if (!String(error).includes("UNIQUE constraint failed: news_articles.slug")) throw error;
          await hold(f.headline, "That slug belongs to another article.");
          continue;
        }
        result.imported.push(f.slug);
        if (options.mode === "live" && f.status === "Approved") {
          try {
            await client.markPublished(
              f.rowId,
              canonicalArticleUrl(f.slug),
              `Published on tngo.tv ${now.toISOString().slice(0, 16).replace("T", " ")} UTC.`,
            );
          } catch (error) {
            const failure = error as { name?: string; status?: number } | null;
            if (
              failure?.name !== "AbortError" &&
              !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
            ) {
              logError("public.news.writeback", error);
            }

            result.writeBackFailed.push(f.slug);
          }
        }
      }
    }
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.news.sync", error);
    }

    result.error = "Import failed.";
  }
  await options.db
    .prepare(
      "UPDATE news_sync_state SET last_success_at = CASE WHEN ? IS NULL THEN ? ELSE last_success_at END, last_error = ?, last_imported = ? WHERE source = ?",
    )
    .bind(
      result.error ?? null,
      now.toISOString(),
      result.error ??
        (result.skipped.length
          ? result.skipped
              .map((item) => item.headline + ": " + item.reason)
              .join(" · ")
              .slice(0, 1800)
          : result.writeBackFailed.length
            ? `Published on TNGO but could not update Notion for: ${result.writeBackFailed.join(", ")}`
            : null),
      result.imported.length,
      SOURCE,
    )
    .run();
  return result;
}

export async function newsSyncStatus(db: D1Like) {
  return (
    (await db
      .prepare(
        "SELECT last_attempt_at AS lastAttemptAt, last_success_at AS lastSuccessAt, last_error AS lastError, last_imported AS lastImported FROM news_sync_state WHERE source = ?",
      )
      .bind(SOURCE)
      .first()) ?? null
  );
}

/** Whether a request path should trigger a background import. */
export const triggersNewsSync = (pathname: string) =>
  (pathname === "/" || /^\/(news|api\/v1\/news)(\/|\.|$)/.test(pathname)) &&
  !pathname.startsWith("/news/images/");
