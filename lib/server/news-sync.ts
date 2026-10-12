// Imports approved TNGO News articles from the TNGO Newsroom in Notion.
//  - Reads only rows whose Status is Approved (the editorial approval gate).
//  - Converts the linked edition page into the stored article body.
//  - Upserts by slug, so a repeated import updates the article and never duplicates it.
//  - On the live site, writes back Status → Published and Live URL → the tngo.tv page.
//    The test site imports read-only and never changes Notion, so it cannot consume an
//    approval meant for the live site.
// The Notion token comes from the hosted secret NOTION_TOKEN and is never logged.
import {
  NEWS_SERIES, canonicalArticleUrl, notionBlocksToArticle, parseNewsRow,
  type NewsRowFields, type NotionBlock, type NotionRow,
} from "../domain/news";

type D1Like = {
  prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<{ meta?: { changes?: number } }>; first(): Promise<unknown> } };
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
  constructor(private token: string, private fetchImpl: typeof fetch) {}
  async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      this.requests++;
      const response = await this.fetchImpl(`${NOTION_API}${path}`, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${this.token}`, "notion-version": NOTION_VERSION, "content-type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (response.status === 429 && attempt === 0) {
        const wait = Math.min(Number(response.headers.get("retry-after") ?? "1") || 1, 5);
        await new Promise(resolve => setTimeout(resolve, wait * 1000));
        continue;
      }
      const body = await response.json().catch(() => ({})) as T & { message?: string; code?: string };
      if (!response.ok) throw new Error(`Notion ${response.status} ${body.code ?? ""}: ${String(body.message ?? "request failed").slice(0, 160)}`);
      return body;
    }
    throw new Error("Notion is rate limiting; try again shortly.");
  }

  async approvedRows(dataSourceId: string, statuses: string[]): Promise<NotionRow[]> {
    const rows: NotionRow[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.call<{ results: NotionRow[]; has_more: boolean; next_cursor: string | null }>(`/data_sources/${dataSourceId}/query`, {
        method: "POST",
        body: {
          page_size: 50,
          start_cursor: cursor,
          filter: statuses.length === 1
            ? { property: "Status", select: { equals: statuses[0] } }
            : { or: statuses.map(name => ({ property: "Status", select: { equals: name } })) },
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
      if (this.requests > MAX_BLOCK_REQUESTS) throw new Error("The edition page is too large to import.");
      const query = new URLSearchParams({ page_size: "100" });
      if (cursor) query.set("start_cursor", cursor);
      const page = await this.call<{ results: NotionBlock[]; has_more: boolean; next_cursor: string | null }>(`/blocks/${blockId}/children?${query}`);
      blocks.push(...page.results);
      cursor = page.has_more && page.next_cursor ? page.next_cursor : undefined;
    } while (cursor);
    if (depth < 2) {
      for (const block of blocks) {
        if (block.has_children && block.id && ["bulleted_list_item", "numbered_list_item", "quote", "callout"].includes(block.type)) {
          block.children = await this.blocks(block.id, depth + 1);
        }
      }
    }
    return blocks;
  }

  markPublished(rowId: string, liveUrl: string) {
    return this.call(`/pages/${rowId}`, { method: "PATCH", body: { properties: { Status: { select: { name: "Published" } }, "Live URL": { url: liveUrl } } } });
  }
}

async function saveArticle(db: D1Like, f: NewsRowFields, bodyJson: string, now: string) {
  // A renamed slug moves the article rather than leaving a second copy behind.
  await db.prepare("DELETE FROM news_articles WHERE source_row_id = ? AND slug <> ?").bind(f.rowId, f.slug).run();
  await db.prepare(`
    INSERT INTO news_articles (slug, series, source_row_id, headline, blurb, lead_story, edition_date, hero_image_url,
      image_alt, image_credit, body_json, source_edited_at, published_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      series = excluded.series, source_row_id = excluded.source_row_id, headline = excluded.headline,
      blurb = excluded.blurb, lead_story = excluded.lead_story, edition_date = excluded.edition_date,
      hero_image_url = excluded.hero_image_url, image_alt = excluded.image_alt, image_credit = excluded.image_credit,
      body_json = excluded.body_json, source_edited_at = excluded.source_edited_at, updated_at = excluded.updated_at
  `).bind(f.slug, f.series, f.rowId, f.headline, f.blurb, f.leadStory, f.editionDate, f.heroImageUrl,
    f.imageAlt, f.imageCredit, bodyJson, f.sourceEditedAt, now, now).run();
}

/** Claims the sync slot; returns false when another run started within the interval. */
async function claim(db: D1Like, now: Date, minIntervalSeconds: number) {
  await db.prepare("INSERT OR IGNORE INTO news_sync_state (source) VALUES (?)").bind(SOURCE).run();
  const threshold = new Date(now.getTime() - minIntervalSeconds * 1000).toISOString();
  const result = await db.prepare("UPDATE news_sync_state SET last_attempt_at = ? WHERE source = ? AND (last_attempt_at IS NULL OR last_attempt_at <= ?)")
    .bind(now.toISOString(), SOURCE, threshold).run();
  return (result.meta?.changes ?? 0) === 1;
}

export async function syncNewsFromNotion(options: NewsSyncOptions): Promise<NewsSyncResult> {
  const result: NewsSyncResult = { ran: false, imported: [], skipped: [], writeBackFailed: [] };
  const now = (options.now ?? (() => new Date()))();
  if (!options.token) return { ...result, error: "NOTION_TOKEN is not configured." };
  if (!(await claim(options.db, now, options.minIntervalSeconds))) return result;
  result.ran = true;
  const client = new NotionClient(options.token, options.fetchImpl ?? fetch);
  const statuses = options.mode === "live" ? ["Approved"] : ["Approved", "Published"];
  try {
    for (const series of NEWS_SERIES) {
      for (const row of await client.approvedRows(series.dataSourceId, statuses)) {
        const parsed = parseNewsRow(row, series.id);
        if (!parsed.ok) { result.skipped.push({ headline: String(row.id).slice(0, 8), reason: parsed.reason }); continue; }
        const f = parsed.fields;
        if (!statuses.includes(f.status)) continue; // defence in depth: the query filter is the gate, this re-checks it
        client.requests = 0;
        const body = notionBlocksToArticle(await client.blocks(f.editionPageId), { masthead: series.masthead });
        if (!body.length) { result.skipped.push({ headline: f.headline, reason: "The edition page has no publishable content" }); continue; }
        await saveArticle(options.db, f, JSON.stringify(body), now.toISOString());
        result.imported.push(f.slug);
        if (options.mode === "live" && f.status === "Approved") {
          try { await client.markPublished(f.rowId, canonicalArticleUrl(f.slug)); }
          catch { result.writeBackFailed.push(f.slug); }
        }
      }
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message.slice(0, 300) : "Import failed.";
  }
  await options.db.prepare("UPDATE news_sync_state SET last_success_at = CASE WHEN ? IS NULL THEN ? ELSE last_success_at END, last_error = ?, last_imported = ? WHERE source = ?")
    .bind(result.error ?? null, now.toISOString(), result.error ?? (result.writeBackFailed.length ? `Published on TNGO but could not update Notion for: ${result.writeBackFailed.join(", ")}` : null), result.imported.length, SOURCE).run();
  return result;
}

export async function newsSyncStatus(db: D1Like) {
  return (await db.prepare("SELECT last_attempt_at AS lastAttemptAt, last_success_at AS lastSuccessAt, last_error AS lastError, last_imported AS lastImported FROM news_sync_state WHERE source = ?").bind(SOURCE).first()) ?? null;
}

/** Whether a request path should trigger a background import. */
export const triggersNewsSync = (pathname: string) => /^\/(news|api\/v1\/news)(\/|\.|$)/.test(pathname);
