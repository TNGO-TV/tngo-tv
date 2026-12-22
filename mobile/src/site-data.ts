import { AppError } from "./contracts.ts";
import { SITE } from "./runtime.ts";

export type Channel = {
  slug: string;
  name: string;
  description: string;
  logo: string | null;
  banner: string | null;
  bannerAlt: string;
  mobileBanner: string | null;
  mobileBannerAlt: string;
};
export type NewsItem = {
  slug: string;
  section: "feature" | "sport" | "brand-spotlight" | "industry-watch";
  subCategory: string;
  title: string;
  description: string;
  image: string | null;
  date: string;
  path: string;
};
export type Course = {
  id: string;
  slug: string;
  title: string;
  channel: string;
  accessModel: "free" | "paid";
  priceMinor: number | null;
};
export const academyChannels = [
  ["firearms-101", "Firearms 101"],
  ["skills-and-training", "Skills and Training"],
  ["gunsmith", "Gunsmith"],
  ["sport-shooting", "Sport Shooting"],
  ["advanced-skills", "Advanced Skills"],
] as const;
export const newsSections = [
  ["feature", "Feature"],
  ["sport", "Sport"],
  ["brand-spotlight", "Brand Spotlight"],
  ["industry-watch", "Industry Watch"],
] as const;

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AppError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}
export function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
export function realTitle(value: unknown): boolean {
  const title = text(value);
  return Boolean(title) && !/\b(test|demo|example|sample|fixture)\b/i.test(title);
}
export function localPath(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\s]/.test(value)
  )
    return null;
  const url = new URL(value, SITE);
  return url.origin === SITE && !value.includes("..") ? url.pathname + url.search : null;
}
export function siteImage(value: unknown): string | null {
  const path = localPath(value);
  if (path) return SITE + path;
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.origin === SITE || url.origin === "https://tngo.tv")
      return SITE + url.pathname + url.search;
    // Only the server can issue signed Mux thumbnails. Never construct a token on the phone.
    if (url.hostname === "image.mux.com" && Boolean(url.searchParams.get("token"))) return url.href;
  } catch {
    /* malformed media is omitted */
  }
  return null;
}
export function parseChannels(value: unknown): Channel[] {
  const items = object(value).channels;
  if (!Array.isArray(items)) throw new AppError("INVALID_RESPONSE");
  return items.flatMap((item) => {
    const c = object(item);
    if (!/^[a-z0-9-]{1,80}$/.test(text(c.slug)) || !realTitle(c.name)) return [];
    const logo = c.logo && typeof c.logo === "object" ? object(c.logo) : {};
    const hero = c.hero && typeof c.hero === "object" ? object(c.hero) : {};
    return [
      {
        slug: text(c.slug),
        name: text(c.name),
        description: text(c.description),
        logo: siteImage(logo.hero),
        mobileBanner: siteImage(hero.mobileImage),
        mobileBannerAlt: text(hero.alt) || text(c.name),
        banner: siteImage(hero.image),
        bannerAlt: text(hero.alt) || text(c.name),
      },
    ];
  });
}
export function parseNews(value: unknown): NewsItem[] {
  if (!Array.isArray(value)) throw new AppError("INVALID_RESPONSE");
  return value.flatMap((item) => {
    const n = object(item);
    if (!/^[a-z0-9-]{1,100}$/.test(text(n.slug)) || !realTitle(n.headline)) return [];
    const img = n.image && typeof n.image === "object" ? object(n.image) : {};
    return [
      {
        slug: text(n.slug),
        title: text(n.headline),
        description: text(n.blurb),
        // PR #34's Section is editorial classification; Series is not a substitute.
        // PR #34 f5dc7e7 exposes both fields; hosted availability remains unverified.
        section: newsSection(n.section),
        subCategory: realTitle(n.subCategory) ? text(n.subCategory) : "",
        image: siteImage(img.src),
        date: newsDate(text(n.editionDate)),
        path: `/news/${n.slug}`,
      },
    ];
  });
}
export type ArticleSpan = { text: string; bold: boolean; italic: boolean; href: string | null };
export type ArticleBlock =
  | { type: "h2" | "h3" | "h4" | "p" | "quote"; spans: ArticleSpan[] }
  | { type: "ul" | "ol"; items: ArticleSpan[][] }
  | { type: "image"; src: string; alt: string; credit: string }
  | { type: "film"; id: string }
  | { type: "hr" };
export type Article = NewsItem & { body: ArticleBlock[] };
const articleText = ["h2", "h3", "h4", "p", "quote"] as const;
function articleSpans(value: unknown): ArticleSpan[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const span = object(entry);
    // Keep the spaces between marks: trimming here would join words together.
    if (typeof span.t !== "string" || !span.t) return [];
    return [
      {
        text: span.t,
        bold: span.b === 1,
        italic: span.i === 1,
        href: typeof span.href === "string" ? span.href : null,
      },
    ];
  });
}
export function parseArticle(value: unknown, slug: string): Article {
  const article = object(object(value).article);
  const [item] = parseNews([article]);
  if (!item || item.slug !== slug || !Array.isArray(article.body))
    throw new AppError("INVALID_RESPONSE");
  const body = article.body.flatMap((entry): ArticleBlock[] => {
    const block = object(entry);
    const type = text(block.type);
    if (type === "hr") return [{ type }];
    if (type === "image") {
      const src = siteImage(block.src);
      return src ? [{ type, src, alt: text(block.alt), credit: text(block.credit) }] : [];
    }
    if (type === "film")
      return /^[A-Za-z0-9_-]{1,80}$/.test(text(block.id)) ? [{ type, id: text(block.id) }] : [];
    if (type === "ul" || type === "ol") {
      const items = (Array.isArray(block.items) ? block.items : [])
        .map(articleSpans)
        .filter((line) => line.length);
      return items.length ? [{ type, items }] : [];
    }
    const kind = articleText.find((name) => name === type);
    const spans = kind ? articleSpans(block.spans) : [];
    return kind && spans.length ? [{ type: kind, spans }] : [];
  });
  return { ...item, body };
}
export const searchKinds = {
  brands: "Brand Channel",
  films: "Film",
  stories: "Story",
  flares: "Flare",
  courses: "Course",
  news: "News",
  people: "Profile",
} as const;
export type SearchHit = { id: string; kind: keyof typeof searchKinds; title: string; href: string };
export function parseSearch(value: unknown): SearchHit[] {
  const items = object(value).items;
  if (!Array.isArray(items)) throw new AppError("INVALID_RESPONSE");
  return items.flatMap((entry) => {
    const item = object(entry);
    const kind = text(item.kind);
    const href = text(item.href);
    if (
      !Object.hasOwn(searchKinds, kind) ||
      !realTitle(item.title) ||
      !text(item.id) ||
      !/^\/(?!\/)[^\s\\]*$/.test(href)
    )
      return [];
    return [{ id: text(item.id), kind: kind as SearchHit["kind"], title: text(item.title), href }];
  });
}
export function parseCourses(value: unknown): Course[] {
  const catalogue = object(value);
  // Previously shipped mobile catalogues contain only brands. Keep those
  // responses compatible during rollout; malformed course collections fail.
  const items =
    catalogue.courses === undefined && Array.isArray(catalogue.brands) ? [] : catalogue.courses;
  if (!Array.isArray(items)) throw new AppError("INVALID_RESPONSE");
  return items.flatMap((item) => {
    const c = object(item);
    if (
      !realTitle(c.title) ||
      !/^[a-z0-9-]{1,160}$/.test(text(c.slug)) ||
      !/^[A-Za-z0-9_-]{1,200}$/.test(text(c.id))
    )
      return [];
    if (!academyChannels.some(([slug]) => slug === c.channel)) return [];
    if (c.accessModel !== "free" && c.accessModel !== "paid") return [];
    return [
      {
        id: String(c.id),
        slug: text(c.slug),
        title: text(c.title),
        channel: text(c.channel),
        accessModel: c.accessModel,
        priceMinor:
          typeof c.priceMinor === "number" &&
          Number.isSafeInteger(c.priceMinor) &&
          c.priceMinor >= 0
            ? c.priceMinor
            : null,
      },
    ];
  });
}

/** The same date style as tngo.tv's News page, or the text as it came. */
export const newsDate = (date: string) => {
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};
function newsSection(value: unknown): NewsItem["section"] {
  const normalized = text(value).toLowerCase().replaceAll(" ", "-");
  return newsSections.find(([id]) => id === normalized)?.[0] ?? "feature";
}
