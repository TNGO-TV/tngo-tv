import { heroImagePath } from "./news-image";

// TNGO News: editorial articles published through the TNGO Studio Newsroom.

export const CANONICAL_ORIGIN = "https://tngo.tv";
export const NEWS_DEFAULT_IMAGE = "/branding/tngo-news-default.jpg";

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
  sponsor?: NewsSponsor;
};

/** In News display order (owner, 19 Oct): after the lead story, TNGO Sport News, then Monday MUSE, Industry Watch, Brand Spotlight. */
export const NEWS_SERIES: readonly NewsSeries[] = Object.freeze(
  (
    [
      {
        id: "sport",
        masthead: "TNGO Sport News",
        heading: "TNGO Sport News",
        slugPrefix: "sport",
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
      },
      {
        id: "industry-watch",
        masthead: "TNGO Industry Watch",
        heading: "Industry Watch",
        slugPrefix: "industry-watch",
      },
      {
        id: "brand-spotlight",
        masthead: "TNGO Brand Spotlight",
        heading: "Brand Spotlight",
        slugPrefix: "brand-spotlight",
      },
    ] satisfies NewsSeries[]
  ).map((s) => Object.freeze(s)),
);
export const HEADLINE_SERIES = "monday-muse";

export const findSeries = (series: string) => NEWS_SERIES.find((s) => s.id === series);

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
  | { type: "image"; src: string; alt: string; credit: string }
  | { type: "film"; id: string }
  | { type: "hr" };

export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2000) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export const plainText = (spans: NewsSpan[]) =>
  spans
    .map((s) => s.t)
    .join("")
    .trim();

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

/** The article's slug: the editor's slug, or `<prefix>-<edition date>` when empty, always starting with the series prefix. */
export function seriesSlug(slug: string, prefix: string, editionDate: string) {
  const base = slug || editionDate;
  return base === prefix || base.startsWith(`${prefix}-`) ? base : `${prefix}-${base}`;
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
