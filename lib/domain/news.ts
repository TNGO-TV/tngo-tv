import { heroImagePath } from "./news-image";

// TNGO News: editorial articles imported from the TNGO Newsroom in Notion.
// Each series names where its rows come from (its source). Only rows the editor sets
// to Approved are imported. Draft and Hold rows are never read into TNGO, and nothing
// internal (Notion ids, notes) is exposed.

export const CANONICAL_ORIGIN = "https://tngo.tv";
export const NEWS_DEFAULT_IMAGE = "/branding/tngo-news-default.jpg";

/** "TNGO News — Series" in the TNGO Newsroom: one database, split by its Series select. */
export const NEWS_SERIES_DATA_SOURCE = "c18593b4-2f7c-4809-8bce-357ba37a5f0b";

/**
 * Where a series' rows come from. Today every source is a Notion data source with the
 * Monday MUSE schema, optionally narrowed to one value of a select property. A different
 * source (for example Shot Bonus News Articles for Sport) is added as a new `kind`
 * with its own reader, without changing the series list or the public pages.
 */
export type NewsSource = {
  kind: "notion";
  dataSourceId: string;
  select?: { property: string; equals: string };
};
export type NewsSponsor = {
  name: string;
  url: string;
  logo: string;
  logoWidth: number;
  logoHeight: number;
};
export type NewsSeries = {
  id: string;
  masthead: string;
  heading: string;
  slugPrefix: string;
  source: NewsSource;
  sponsor?: NewsSponsor;
};

const seriesSource = (name: string): NewsSource => ({
  kind: "notion",
  dataSourceId: NEWS_SERIES_DATA_SOURCE,
  select: { property: "Series", equals: name },
});

/** In News display order (owner, 19 Oct): after the lead story, TNGO Sport News, then Monday MUSE, Industry Watch, Brand Spotlight. */
export const NEWS_SERIES: readonly NewsSeries[] = Object.freeze(
  (
    [
      {
        id: "sport",
        masthead: "TNGO Sport News",
        heading: "TNGO Sport News",
        slugPrefix: "sport",
        source: seriesSource("Sport"),
        // Official Shot Bonus lockup from shotbonus.com, unchanged (white wordmark, for dark backgrounds).
        sponsor: {
          name: "ShotBonus.com",
          url: "https://shotbonus.com",
          logo: "/branding/sponsors/shotbonus-lockup.png",
          logoWidth: 832,
          logoHeight: 132,
        },
      },
      {
        id: "monday-muse",
        masthead: "TNGO Monday MUSE",
        heading: "Monday MUSE",
        slugPrefix: "monday-muse",
        source: { kind: "notion", dataSourceId: "3f025575-9254-4084-ba96-81353f9b8b39" },
      },
      {
        id: "industry-watch",
        masthead: "TNGO Industry Watch",
        heading: "Industry Watch",
        slugPrefix: "industry-watch",
        source: seriesSource("Industry Watch"),
      },
      {
        id: "brand-spotlight",
        masthead: "TNGO Brand Spotlight",
        heading: "Brand Spotlight",
        slugPrefix: "brand-spotlight",
        source: seriesSource("Brand Spotlight"),
      },
    ] satisfies NewsSeries[]
  ).map((s) => Object.freeze(s)),
);
export const HEADLINE_SERIES = "monday-muse";

export const findSeries = (series: string) => NEWS_SERIES.find((s) => s.id === series);

/** Whether a row belongs to the series' source (re-checks the Notion query filter). */
export function rowInSource(row: NotionRow, source: NewsSource) {
  return (
    !source.select ||
    row.properties?.[source.select.property]?.select?.name === source.select.equals
  );
}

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
  | { type: "image"; src: string; alt: string; credit: string; width?: number; height?: number }
  | { type: "film"; id: string }
  | { type: "hr" };

type NotionRichText = {
  plain_text?: string;
  href?: string | null;
  text?: { content?: string; link?: { url?: string } | null };
  annotations?: { bold?: boolean; italic?: boolean; code?: boolean };
};
export type NotionBlock = {
  id?: string;
  type: string;
  has_children?: boolean;
  children?: NotionBlock[];
} & Record<string, unknown>;

export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2000) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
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

export const plainText = (spans: NewsSpan[]) =>
  spans
    .map((s) => s.t)
    .join("")
    .trim();

// Headings an editor uses for notes that must never be published.
const PRIVATE_HEADING =
  /^(private|internal|do not publish|not for publication|editorial (notes?|checklist|only)|notes? (for|to) (the )?editors?|for editors?( only)?)\b/i;
export const isPrivateHeading = (text: string) => PRIVATE_HEADING.test(text.trim());

const HEADING_LEVEL: Record<string, number> = { heading_1: 1, heading_2: 2, heading_3: 3 };

/** Converts Notion blocks (with nested `children` already attached) into the stored article body. */
export function notionBlocksToArticle(
  blocks: NotionBlock[],
  options: { masthead?: string } = {},
): NewsBlock[] {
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
      const childKind =
        child.type === "numbered_list_item"
          ? "ol"
          : child.type === "bulleted_list_item"
            ? "ul"
            : null;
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
      if (isPrivateHeading(text)) {
        skipBelowLevel = level;
        continue;
      }
      if (first && options.masthead && text.toLowerCase() === options.masthead.toLowerCase()) {
        first = false;
        continue;
      }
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
type NotionProperty = {
  number?: number | null;
  type?: string;
  title?: unknown;
  rich_text?: unknown;
  url?: string | null;
  date?: { start?: string } | null;
  select?: { name?: string } | null;
  files?: NotionFile[];
};
export type NotionRow = {
  id: string;
  last_edited_time?: string;
  properties: Record<string, NotionProperty>;
};

const text = (p?: NotionProperty) => plainText(spansFrom(p?.title ?? p?.rich_text));
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const NEWS_SECTIONS = [
  { id: "feature", title: "Feature" },
  { id: "sport", title: "Sport" },
  { id: "brand-spotlight", title: "Brand Spotlight" },
  { id: "industry-watch", title: "Industry Watch" },
] as const;
export type NewsSection = (typeof NEWS_SECTIONS)[number]["id"];
export function newsSection(value: unknown): NewsSection {
  const name = String(value ?? "")
    .trim()
    .toLowerCase()
    .replaceAll(" ", "-");
  return NEWS_SECTIONS.find((s) => s.id === name)?.id ?? "feature";
}

export type NewsRowFields = {
  section: NewsSection;
  subCategory: string;
  reviewFilmId: string | null;
  brandSlug: string | null;
  storyIds: string[];
  flareIds: string[];
  focalY?: number;
  rowId: string;
  series: string;
  slug: string;
  headline: string;
  blurb: string;
  leadStory: string;
  editionDate: string;
  editionPageId: string;
  bodyFromRow: boolean;
  heroImageUrl: string | null;
  heroFileUrl: string | null;
  imageAlt: string;
  imageCredit: string;
  status: string;
  sourceEditedAt: string | null;
};

export function notionPageIdFromUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.replace(/-/g, "").match(/([0-9a-f]{32})(?:[?#/]|$)/i);
  return match ? match[1].toLowerCase() : null;
}

/** The article's slug: the editor's slug, or `<prefix>-<edition date>` when empty, always starting with the series prefix. */
export function seriesSlug(slug: string, prefix: string, editionDate: string) {
  const base = slug || editionDate;
  return base === prefix || base.startsWith(`${prefix}-`) ? base : `${prefix}-${base}`;
}

/**
 * Reads one row. Returns the reason when the row cannot be published as entered.
 * When Edition page is empty the article body is the row's own Notion page
 * (`bodyFromRow`), so an editor can write the article straight into the row.
 */
export function parseNewsRow(
  row: NotionRow,
  series: string,
): { ok: true; fields: NewsRowFields } | { ok: false; reason: string } {
  const p = row.properties ?? {};
  const config = findSeries(series);
  const headline = text(p["Headline"]).slice(0, 200);
  const editionDate = String(p["Edition date"]?.date?.start ?? "").slice(0, 10);
  const slug = seriesSlug(text(p["Slug"]).toLowerCase(), config?.slugPrefix ?? series, editionDate);
  const linkedPage = notionPageIdFromUrl(p["Edition page"]?.url);
  const editionPageId = linkedPage ?? notionPageIdFromUrl(row.id);
  const hero = safeHref(p["Hero image URL"]?.url ?? undefined);
  const file = (p["Hero image"]?.files ?? [])[0];
  const heroFile = safeHref(file?.file?.url ?? file?.external?.url);
  if (!headline) return { ok: false, reason: "Headline is empty" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(editionDate))
    return { ok: false, reason: "Edition date is missing" };
  if (!SLUG_PATTERN.test(slug) || slug.length > 100)
    return { ok: false, reason: "Slug must be lower-case words joined by hyphens" };
  if (!editionPageId) return { ok: false, reason: "Edition page link is missing" };
  if (hero && !hero.startsWith("https://"))
    return { ok: false, reason: "Hero image URL must start with https://" };
  return {
    ok: true,
    fields: {
      rowId: row.id,
      focalY: p["Focal Y"]?.number ?? undefined,
      series,
      slug,
      headline,
      editionDate,
      editionPageId,
      bodyFromRow: !linkedPage,
      storyIds: text(p["Story IDs"])
        .split(/[,\s]+/)
        .filter((id) => /^[a-zA-Z0-9_-]{1,160}$/.test(id))
        .slice(0, 20),
      flareIds: text(p["Flare IDs"])
        .split(/[,\s]+/)
        .filter((id) => /^[a-zA-Z0-9_-]{1,160}$/.test(id))
        .slice(0, 20),
      section: newsSection(p["Section"]?.select?.name),
      subCategory: text(p["Sub-category"]).slice(0, 100),
      reviewFilmId: /^[a-zA-Z0-9_-]{1,160}$/.test(text(p["Review film ID"]))
        ? text(p["Review film ID"])
        : null,
      brandSlug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text(p["Brand slug"]))
        ? text(p["Brand slug"])
        : null,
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
  section?: NewsSection;
  subCategory?: string;
  reviewFilmId?: string | null;
  brandSlug?: string | null;
  storyIdsJson?: string;
  flareIdsJson?: string;
  slug: string;
  series: string;
  headline: string;
  blurb: string;
  leadStory: string;
  editionDate: string;
  heroImageUrl: string | null;
  imageAlt: string;
  imageCredit: string;
  publishedAt: string;
  updatedAt: string;
  bodyJson?: string;
  heroImageKey?: string | null;
  heroWidth?: number | null;
  heroHeight?: number | null;
};
/** Display only a real photograph whose original shape is already 16:9. */
export function hasNewsPhoto(
  a: Pick<NewsArticleRecord, "heroImageKey" | "heroWidth" | "heroHeight">,
): boolean {
  return Boolean(
    a.heroImageKey &&
    a.heroWidth &&
    a.heroHeight &&
    Math.abs(a.heroWidth / a.heroHeight - 16 / 9) < 0.002,
  );
}
export type NewsFeedItem = {
  slug: string;
  series: string;
  section: NewsSection;
  subCategory: string;
  headline: string;
  blurb: string;
  leadStory: string;
  editionDate: string;
  url: string;
  image: { src: string; alt: string; credit: string } | null;
  publishedAt: string;
};

export const articlePath = (slug: string) => `/news/${encodeURIComponent(slug)}`;
export const canonicalArticleUrl = (slug: string) => `${CANONICAL_ORIGIN}${articlePath(slug)}`;
export const seriesMasthead = (series: string) => findSeries(series)?.masthead ?? "TNGO News";
/** "TNGO Sport News sponsored by ShotBonus.com"; the masthead alone for unsponsored series. */
export const seriesTitle = (series: string) => {
  const s = findSeries(series);
  return s?.sponsor ? `${s.masthead} sponsored by ${s.sponsor.name}` : seriesMasthead(series);
};

export function toFeedItem(a: NewsArticleRecord): NewsFeedItem {
  return {
    slug: a.slug,
    series: a.series,
    section: newsSection(a.section),
    subCategory: typeof a.subCategory === "string" ? a.subCategory : "",
    headline: a.headline,
    blurb: a.blurb,
    leadStory: a.leadStory,
    editionDate: a.editionDate,
    url: canonicalArticleUrl(a.slug),
    image:
      a.heroImageKey && hasNewsPhoto(a)
        ? {
            src: `${CANONICAL_ORIGIN}${heroImagePath(a.heroImageKey, 1920)}`,
            alt: a.imageAlt || a.headline,
            credit: a.imageCredit,
          }
        : null,
    publishedAt: a.publishedAt,
  };
}

export function parseBody(json: string | undefined | null): NewsBlock[] {
  try {
    const value = JSON.parse(json ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function displayEditionDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}

// ---------- indexing, CORS, RSS ----------
/** Only the news section of the live site is indexable. The test site stays noindex everywhere. */
/** Local address of an article's headline photo, or the TNGO default. */
export const articleImage = (a: Pick<NewsArticleRecord, "heroImageKey">, width?: number) =>
  a.heroImageKey ? heroImagePath(a.heroImageKey, width) : NEWS_DEFAULT_IMAGE;

export function isIndexableNewsPath(hostname: string, pathname: string) {
  return hostname === "tngo.tv" && /^\/news(\/|$)/.test(pathname) && pathname !== "/news/latest";
}

export function newsCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "cache-control": "public, max-age=300",
    vary: "Origin",
  };
  if (origin && NEWS_FEED_ORIGINS.includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, OPTIONS";
    headers["access-control-max-age"] = "86400";
  }
  return headers;
}

const xml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const listJoin = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
/** Names every series, so the feed description stays right when a series is added. */
export const NEWS_RSS_DESCRIPTION = `${listJoin(NEWS_SERIES.map((s) => seriesTitle(s.id)))}: shooting sports, hunting and the firearms industry.`;

export function buildNewsRss(
  items: NewsFeedItem[],
  enclosures = new Map<string, { type: string; length: number }>(),
): string {
  const entries = items
    .map((item) =>
      [
        "<item>",
        `<title>${xml(item.headline)}</title>`,
        `<link>${xml(item.url)}</link>`,
        `<guid isPermaLink="true">${xml(item.url)}</guid>`,
        `<pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate>`,
        `<description>${xml(item.blurb)}</description>`,
        `<category>${xml(seriesTitle(item.series))}</category>`,
        item.image && enclosures.has(item.slug)
          ? `<enclosure url="${xml(item.image.src)}" type="${xml(enclosures.get(item.slug)!.type)}" length="${enclosures.get(item.slug)!.length}"/>`
          : "",
        item.image
          ? `<media:content url="${xml(item.image.src)}" medium="image"${item.image.src.includes("/1920.webp") ? ' type="image/webp" width="1920" height="1080"' : ""}><media:description>${xml(item.image.alt)}</media:description><media:credit>${xml(item.image.credit)}</media:credit></media:content>`
          : "",
        "</item>",
      ].join(""),
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>TNGO News</title>
<link>${CANONICAL_ORIGIN}/news</link>
<atom:link href="${CANONICAL_ORIGIN}/news/rss.xml" rel="self" type="application/rss+xml"/>
<description>${xml(NEWS_RSS_DESCRIPTION)}</description>
<language>en</language>
${entries}
</channel>
</rss>
`;
}

/** An image is readable only while the article actually references it. */
export function articleBodyImageKey(article: NewsArticleRecord, file: string) {
  if (!/^[a-f0-9]{32}\.webp$/.test(file)) return null;
  const suffix = article.slug + "/" + file;
  return parseBody(article.bodyJson).some(
    (b) => b.type === "image" && b.src === "/news/body-images/" + suffix,
  )
    ? "news/body/" + suffix
    : null;
}
