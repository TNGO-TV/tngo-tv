import { studioSourceHref } from "../domain/news-source";
import { getD1 } from "../../db";
import { NEWS_COLUMNS } from "./news";
import {
  CANONICAL_ORIGIN,
  findSeries,
  NEWS_SECTIONS,
  SLUG_PATTERN,
  type NewsArticleRecord,
  type NewsBlock,
} from "../domain/news";
import { launchManufacturerChannels } from "../domain/manufacturer-channels";
import { ownerIdentityAllowed } from "./customer-context";
import { publishScheduledNews } from "./news-schedule";

export type NewsRole = "writer" | "editor" | "owner";
export async function newsroomRole(email: string, userId: string): Promise<NewsRole | null> {
  if (!email || !userId) return null;
  const row = await getD1()
    .prepare("SELECT role FROM newsroom_roles WHERE account_user_id=?")
    .bind(userId)
    .first<{ role: "writer" | "editor" }>();
  if (row) return row.role;
  return (await newsroomOwner(email, userId)) ? "owner" : null;
}

export async function newsroomOwner(email: string, userId: string) {
  return Boolean(
    ownerIdentityAllowed(email, userId) &&
    (await getD1()
      .prepare(
        `SELECT 1 FROM organization_memberships
    WHERE organization_id='org_tngo' AND status='active' AND role IN ('owner','platform_owner') AND user_email=?`,
      )
      .bind(email)
      .first()),
  );
}

export type StudioArticle = NewsArticleRecord & {
  state: string;
  source: string;
  version: number;
  scheduledAt: string | null;
  editorNote: string;
  tagsJson: string;
};
const columns =
  NEWS_COLUMNS +
  ", state, source, version, scheduled_at AS scheduledAt, tags_json AS tagsJson, editor_note AS editorNote";
export async function studioArticle(slug: string) {
  return getD1()
    .prepare(`SELECT ${columns}, body_json AS bodyJson FROM news_articles WHERE slug=?`)
    .bind(slug)
    .first<StudioArticle>();
}
export async function studioArticles() {
  await publishScheduledNews(getD1());
  return (
    await getD1()
      .prepare(`SELECT ${columns} FROM news_articles ORDER BY updated_at DESC, slug`)
      .all<StudioArticle>()
  ).results;
}

export class NewsInputError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
  }
}
const stringField = (value: unknown, max: number) => {
  if (typeof value !== "string" || value.length > max)
    throw new NewsInputError("A field is missing or too long.");
  return value.trim();
};
export function studioBody(value: unknown): NewsBlock[] {
  if (!Array.isArray(value) || value.length > 300)
    throw new NewsInputError("Use up to 300 body blocks.");
  return value.map((block) => {
    if (!block || typeof block !== "object") throw new NewsInputError("Invalid body block.");
    if (["p", "quote", "h2", "h3"].includes(block.type)) {
      const text = stringField(block.text, 16000);
      if (!text) throw new NewsInputError("Remove or fill in empty text blocks.");
      if (block.sourceHref !== undefined) {
        const href = studioSourceHref(block.sourceHref);
        if (block.type !== "p" || !href)
          throw new NewsInputError("Use a private Studio source link.");
        return { type: "p", spans: [{ t: text, href }] };
      }
      return { type: block.type, spans: [{ t: text }] };
    }
    if (block.type === "image") {
      const src = stringField(block.src, 2000),
        alt = stringField(block.alt, 300),
        credit = stringField(block.credit, 300);
      if (!src || !URL.canParse(src, CANONICAL_ORIGIN) || !alt)
        throw new NewsInputError("Add a body image and its alt text.");
      const url = new URL(src, CANONICAL_ORIGIN);
      if (
        url.origin !== CANONICAL_ORIGIN ||
        (!src.startsWith("/") && !src.startsWith(CANONICAL_ORIGIN + "/"))
      )
        throw new NewsInputError("Upload the image or use an image URL on tngo.tv.");
      return { type: "image", src: url.pathname + url.search, alt, credit };
    }
    if (
      block.type === "film" &&
      typeof block.id === "string" &&
      /^[a-zA-Z0-9_-]{1,160}$/.test(block.id)
    )
      return { type: "film", id: block.id };
    throw new NewsInputError("Choose a supported body block.");
  });
}

export async function saveStudioDraft(
  input: Record<string, unknown>,
  photo?: { key: string; width: number; height: number },
) {
  const slug = stringField(input.slug, 100),
    headline = stringField(input.headline, 200);
  if (slug.length < 3 || !SLUG_PATTERN.test(slug) || ["latest", "images"].includes(slug))
    throw new NewsInputError(
      "Choose a unique slug of 3–100 lowercase letters, numbers and hyphens.",
    );
  if (!headline) throw new NewsInputError("Enter a headline.");
  const series = stringField(input.series, 60),
    section = stringField(input.section, 60);
  if (!findSeries(series) || !NEWS_SECTIONS.some((s) => s.id === section))
    throw new NewsInputError("Choose a series and section.");
  const brand = stringField(input.brandSlug ?? "", 100);
  if (brand && !launchManufacturerChannels.some((c) => c.slug === brand))
    throw new NewsInputError("Choose a founding brand.");
  const tags = stringField(input.tags ?? "", 1000)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const body = studioBody(input.body);
  const values = [
    series,
    section,
    headline,
    stringField(input.blurb, 600),
    JSON.stringify(body),
    brand || null,
    JSON.stringify([...new Set(tags)]),
    stringField(input.imageAlt, 300),
    stringField(input.imageCredit, 300),
  ];
  const now = new Date().toISOString(),
    db = getD1();
  if (input.version == null) {
    const result = await db
      .prepare(
        `INSERT INTO news_articles
      (series,section,headline,blurb,body_json,brand_slug,tags_json,image_alt,image_credit,slug,source_row_id,edition_date,published_at,updated_at,
      hero_image_key,hero_width,hero_height,source,state) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'studio','Draft') ON CONFLICT(slug) DO NOTHING`,
      )
      .bind(
        ...values,
        slug,
        "studio:" + crypto.randomUUID(),
        now.slice(0, 10),
        now,
        now,
        photo?.key ?? null,
        photo?.width ?? null,
        photo?.height ?? null,
      )
      .run();
    if (!result.meta.changes)
      throw new NewsInputError("That slug belongs to another article.", 409);
  } else {
    const result = await db
      .prepare(
        `UPDATE news_articles SET series=?, section=?, headline=?, blurb=?, body_json=?, brand_slug=?, tags_json=?, image_alt=?, image_credit=?,
      hero_image_key=coalesce(?,hero_image_key),hero_width=coalesce(?,hero_width),hero_height=coalesce(?,hero_height),
      updated_at=?, version=version+1 WHERE slug=? AND source='studio' AND state='Draft' AND version=?`,
      )
      .bind(
        ...values,
        photo?.key ?? null,
        photo?.width ?? null,
        photo?.height ?? null,
        now,
        slug,
        Number(input.version),
      )
      .run();
    if (!result.meta.changes)
      throw new NewsInputError(
        "This draft changed or belongs to another source. Reload it before editing.",
        409,
      );
  }
  return studioArticle(slug);
}

export async function transitionArticle(
  slug: string,
  version: number,
  action: string,
  role: NewsRole,
  schedule?: string,
) {
  await publishScheduledNews(getD1());
  const current = await studioArticle(slug);
  if (!current || current.source !== "studio" || current.version !== version)
    throw new NewsInputError("Reload this Studio article before continuing.", 409);
  const transitions: Record<string, string[]> = {
    Draft: ["In review"],
    "In review": ["Draft", "Approved"],
    Approved: ["Draft", "Published"],
    Published: ["Unpublished"],
    Unpublished: ["Draft"],
  };
  if (!transitions[current.state]?.includes(action))
    throw new NewsInputError("This transition is unavailable.", 409);
  if (action === "Approved" && role !== "editor")
    throw new NewsInputError("An editor must approve this article.", 403);
  if (
    action === "In review" &&
    (!current.heroImageKey ||
      !current.imageAlt ||
      !current.imageCredit ||
      !current.blurb ||
      !JSON.parse(current.bodyJson ?? "[]").length)
  )
    throw new NewsInputError(
      "Add the standfirst, body, lead photo, alt text and credit before requesting review.",
    );
  const now = new Date().toISOString();
  const scheduled = action === "Published" && schedule ? new Date(schedule) : null;
  if (scheduled && (!Number.isFinite(scheduled.getTime()) || scheduled.toISOString() <= now))
    throw new NewsInputError("Choose a future publication time.");
  const publishedAt = scheduled?.toISOString() ?? now;
  const result = await getD1()
    .prepare(
      `UPDATE news_articles SET state=?, scheduled_at=?, version=version+1, updated_at=?,
    published_at=CASE WHEN ?='Published' THEN ? ELSE published_at END,
    edition_date=CASE WHEN ?='Published' THEN ? ELSE edition_date END
    WHERE slug=? AND version=? AND source='studio' AND state=?`,
    )
    .bind(
      scheduled ? "Approved" : action,
      scheduled?.toISOString() ?? null,
      now,
      action,
      publishedAt,
      action,
      publishedAt.slice(0, 10),
      slug,
      version,
      current.state,
    )
    .run();
  if (!result.meta.changes) throw new NewsInputError("Another editor changed this article.", 409);
  return studioArticle(slug);
}
