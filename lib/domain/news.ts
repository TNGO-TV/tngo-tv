import { heroImagePath } from "./news-image";

// TNGO News: editorial articles imported from the TNGO Newsroom in Notion.
// Monday MUSE is the first series; further series are added to NEWS_SERIES.
// Only rows the editor sets to Approved are imported. Draft and Hold rows are
// never read into TNGO, and nothing internal (Notion ids, notes) is exposed.

export const CANONICAL_ORIGIN = "https://tngo.tv";
export const NEWS_DEFAULT_IMAGE = "/branding/tngo-news-default.jpg";

export type NewsSeries = { id: string; masthead: string; dataSourceId: string };
export const NEWS_SERIES: readonly NewsSeries[] = Object.freeze([
  { id: "monday-muse", masthead: "TNGO Monday MUSE", dataSourceId: "3f025575-9254-4084-ba96-81353f9b8b39" },
]);
export const HEADLINE_SERIES = "monday-muse";

export const NEWS_FEED_ORIGINS: readonly string[] = Object.freeze([
  "https://customnation.co.za",
  "https://www.customnation.co.za",
  "https://shotbonus.com",
  "https://ammosync.com",
]);

// ---------- article body ----------
export type NewsSpan = { t: string; b?: 1; i?: 1; c?: 1; href?: string };
export type NewsBlock =
  | { type: "h2" | "h3" | "h4" | "p" | "quote"; spans: NewsSpan[] }
  | { type: "ul" | "ol"; items: NewsSpan[][] }
  | { type: "hr" };

type NotionRichText = { plain_text?: string; href?: string | null; text?: { content?: string; link?: { url?: string } | null }; annotations?: { bold?: boolean; italic?: boolean; code?: boolean } };
export type NotionBlock = { id?: string; type: string; has_children?: boolean; children?: NotionBlock[] } & Record<string, unknown>;

export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2000) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch { return undefined; }
}

export function spansFrom(rich: unknown): NewsSpan[] {
  if (!Array.isArray(rich)) return [];
  const spans: NewsSpan[] = [];
  for (const item of rich as NotionRichText[]) {
    const t = String(item?.plain_text ?? item?.text?.content ?? "");
    if (!t) continue;
    const span: NewsSpan = { t: t.slice(0, 5000) };
    const a = item.annotations ?? {};
    if (a.bold) span.b = 1;
    if (a.italic) span.i = 1;
    if (a.code) span.c = 1;
    const href = safeHref(item.href ?? item.text?.link?.url);
    if (href) span.href = href;
    spans.push(span);
  }
  return spans;
}

export const plainText = (spans: NewsSpan[]) => spans.map(s => s.t).join("").trim();

// Headings an editor uses for notes that must never be published.
const PRIVATE_HEADING = /^(private|internal|do not publish|not for publication|editorial (notes?|checklist|only)|notes? (for|to) (the )?editors?|for editors?( only)?)\b/i;
export const isPrivateHeading = (text: string) => PRIVATE_HEADING.test(text.trim());

const HEADING_LEVEL: Record<string, number> = { heading_1: 1, heading_2: 2, heading_3: 3 };

/** Converts Notion blocks (with nested `children` already attached) into the stored article body. */
export function notionBlocksToArticle(blocks: NotionBlock[], options: { masthead?: string } = {}): NewsBlock[] {
  const out: NewsBlock[] = [];
  let skipBelowLevel = 0; // inside a private section: skip until a heading at this level or higher
  let first = true;
  const pushList = (kind: "ul" | "ol", spans: NewsSpan[]) => {
    const last = out[out.length - 1];
    if (last && last.type === kind) last.items.push(spans);
    else out.push({ type: kind, items: [spans] });
  };
  const walkListChildren = (kind: "ul" | "ol", children: NotionBlock[] | undefined) => {
    for (const child of children ?? []) {
      const childKind = child.type === "numbered_list_item" ? "ol" : child.type === "bulleted_list_item" ? "ul" : null;
      const spans = spansFrom((child[child.type] as { rich_text?: unknown })?.rich_text);
      if (childKind && spans.length) pushList(kind, spans);
      else if (child.type === "paragraph" && spans.length) pushList(kind, spans);
      walkListChildren(kind, child.children);
    }
  };
  for (const block of blocks) {
    const data = (block[block.type] ?? {}) as { rich_text?: unknown };
    const spans = spansFrom(data.rich_text);
    const level = HEADING_LEVEL[block.type];
    if (level) {
      const text = plainText(spans);
      if (skipBelowLevel && level > skipBelowLevel) continue;
      skipBelowLevel = 0;
      if (isPrivateHeading(text)) { skipBelowLevel = level; continue; }
      if (first && options.masthead && text.toLowerCase() === options.masthead.toLowerCase()) { first = false; continue; }
      first = false;
      if (text) out.push({ type: level === 1 ? "h2" : level === 2 ? "h2" : "h3", spans });
      continue;
    }
    if (skipBelowLevel) continue;
    first = false;
    switch (block.type) {
      case "paragraph":
        if (spans.length) out.push({ type: "p", spans });
        break;
      case "quote":
      case "callout":
        if (spans.length) out.push({ type: "quote", spans });
        break;
      case "bulleted_list_item":
      case "numbered_list_item": {
        const kind = block.type === "numbered_list_item" ? "ol" : "ul";
        if (spans.length) pushList(kind, spans);
        walkListChildren(kind, block.children);
        break;
      }
      case "divider":
        out.push({ type: "hr" });
        break;
      default:
        break; // images, embeds, toggles, tables and unknown blocks are not published
    }
    if (out.length > 3000) break;
  }
  while (out.length && out[out.length - 1].type === "hr") out.pop();
  return out;
}

// ---------- Notion row → article ----------
type NotionFile = { type?: string; file?: { url?: string }; external?: { url?: string } };
type NotionProperty = { type?: string; title?: unknown; rich_text?: unknown; url?: string | null; date?: { start?: string } | null; select?: { name?: string } | null; files?: NotionFile[] };
export type NotionRow = { id: string; last_edited_time?: string; properties: Record<string, NotionProperty> };

const text = (p?: NotionProperty) => plainText(spansFrom(p?.title ?? p?.rich_text));
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type NewsRowFields = {
  rowId: string; series: string; slug: string; headline: string; blurb: string; leadStory: string;
  editionDate: string; editionPageId: string; heroImageUrl: string | null; heroFileUrl: string | null; imageAlt: string; imageCredit: string;
  status: string; sourceEditedAt: string | null;
};

export function notionPageIdFromUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.replace(/-/g, "").match(/([0-9a-f]{32})(?:[?#/]|$)/i);
  return match ? match[1].toLowerCase() : null;
}

/** Reads one syndication row. Returns the reason when the row cannot be published as entered. */
export function parseNewsRow(row: NotionRow, series: string): { ok: true; fields: NewsRowFields } | { ok: false; reason: string } {
  const p = row.properties ?? {};
  const headline = text(p["Headline"]).slice(0, 200);
  const slug = text(p["Slug"]).toLowerCase();
  const editionDate = String(p["Edition date"]?.date?.start ?? "").slice(0, 10);
  const editionPageId = notionPageIdFromUrl(p["Edition page"]?.url);
  const hero = safeHref(p["Hero image URL"]?.url ?? undefined);
  const file = (p["Hero image"]?.files ?? [])[0];
  const heroFile = safeHref(file?.file?.url ?? file?.external?.url);
  if (!headline) return { ok: false, reason: "Headline is empty" };
  if (!SLUG_PATTERN.test(slug) || slug.length > 100) return { ok: false, reason: "Slug must be lower-case words joined by hyphens" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(editionDate)) return { ok: false, reason: "Edition date is missing" };
  if (!editionPageId) return { ok: false, reason: "Edition page link is missing" };
  if (hero && !hero.startsWith("https://")) return { ok: false, reason: "Hero image URL must start with https://" };
  return {
    ok: true,
    fields: {
      rowId: row.id, series, slug, headline, editionDate, editionPageId,
      blurb: text(p["Blurb"]).slice(0, 600),
      leadStory: text(p["Lead story"]).slice(0, 300),
      heroImageUrl: hero ?? null,
      heroFileUrl: heroFile ?? null,
      imageAlt: text(p["Image alt text"]).slice(0, 300),
      imageCredit: text(p["Image credit"]).slice(0, 300),
      status: p["Status"]?.select?.name ?? "",
      sourceEditedAt: row.last_edited_time ?? null,
    },
  };
}

// ---------- public shapes ----------
export type NewsArticleRecord = {
  slug: string; series: string; headline: string; blurb: string; leadStory: string; editionDate: string;
  heroImageUrl: string | null; imageAlt: string; imageCredit: string; publishedAt: string; updatedAt: string; bodyJson?: string;
  heroImageKey?: string | null; heroWidth?: number | null; heroHeight?: number | null;
};
export type NewsFeedItem = {
  slug: string; series: string; headline: string; blurb: string; leadStory: string; editionDate: string; url: string;
  image: { src: string; alt: string; credit: string } | null; publishedAt: string;
};

export const articlePath = (slug: string) => `/news/${encodeURIComponent(slug)}`;
export const canonicalArticleUrl = (slug: string) => `${CANONICAL_ORIGIN}${articlePath(slug)}`;
export const seriesMasthead = (series: string) => NEWS_SERIES.find(s => s.id === series)?.masthead ?? "TNGO News";

export function toFeedItem(a: NewsArticleRecord): NewsFeedItem {
  return {
    slug: a.slug, series: a.series, headline: a.headline, blurb: a.blurb, leadStory: a.leadStory,
    editionDate: a.editionDate, url: canonicalArticleUrl(a.slug),
    image: a.heroImageKey ? { src: `${CANONICAL_ORIGIN}${heroImagePath(a.heroImageKey, 1920)}`, alt: a.imageAlt || a.headline, credit: a.imageCredit } : null,
    publishedAt: a.publishedAt,
  };
}

export function parseBody(json: string | undefined | null): NewsBlock[] {
  try { const value = JSON.parse(json ?? "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}

export function displayEditionDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

// ---------- indexing, CORS, RSS ----------
/** Only the news section of the live site is indexable. The test site stays noindex everywhere. */
/** Local address of an article's headline photo, or the TNGO default. */
export const articleImage = (a: Pick<NewsArticleRecord, "heroImageKey">, width?: number) => a.heroImageKey ? heroImagePath(a.heroImageKey, width) : NEWS_DEFAULT_IMAGE;

export function isIndexableNewsPath(hostname: string, pathname: string) {
  return hostname === "tngo.tv" && /^\/news(\/|$)/.test(pathname) && pathname !== "/news/latest";
}

export function newsCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { "cache-control": "public, max-age=300", vary: "Origin" };
  if (origin && NEWS_FEED_ORIGINS.includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, OPTIONS";
    headers["access-control-max-age"] = "86400";
  }
  return headers;
}

const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function buildNewsRss(items: NewsFeedItem[]): string {
  const entries = items.map(item => [
    "<item>",
    `<title>${xml(item.headline)}</title>`,
    `<link>${xml(item.url)}</link>`,
    `<guid isPermaLink="true">${xml(item.url)}</guid>`,
    `<pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate>`,
    `<description>${xml(item.blurb)}</description>`,
    item.image ? `<enclosure url="${xml(item.image.src)}" type="image/jpeg" length="0"/>` : "",
    "</item>",
  ].join("")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>TNGO News</title>
<link>${CANONICAL_ORIGIN}/news</link>
<atom:link href="${CANONICAL_ORIGIN}/news/rss.xml" rel="self" type="application/rss+xml"/>
<description>The TNGO Monday MUSE and TNGO TV news: shooting sports, hunting and the firearms industry.</description>
<language>en</language>
${entries}
</channel>
</rss>
`;
}
