import { AppError } from "./contracts.ts";
import { SITE } from "./runtime.ts";

export type Channel = {
  slug: string;
  name: string;
  description: string;
  logo: string | null;
  website: string | null;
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
  return (
    Boolean(title) && !/\b(test|demo|example|sample|fixture)\b/i.test(title)
  );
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
  return url.origin === SITE && !value.includes("..")
    ? url.pathname + url.search
    : null;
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
    if (
      url.hostname === "image.mux.com" &&
      Boolean(url.searchParams.get("token"))
    )
      return url.href;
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
    if (!/^[a-z0-9-]{1,80}$/.test(text(c.slug)) || !realTitle(c.name))
      return [];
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
        website: null,
      },
    ];
  });
}
export function parseNews(value: unknown): NewsItem[] {
  if (!Array.isArray(value)) throw new AppError("INVALID_RESPONSE");
  return value.flatMap((item) => {
    const n = object(item);
    if (!/^[a-z0-9-]{1,100}$/.test(text(n.slug)) || !realTitle(n.headline))
      return [];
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
        date: text(n.editionDate),
        path: `/news/${n.slug}`,
      },
    ];
  });
}
export function parseCourses(value: unknown): Course[] {
  const catalogue = object(value);
  // Previously shipped mobile catalogues contain only brands. Keep those
  // responses compatible during rollout; malformed course collections fail.
  const items = catalogue.courses === undefined && Array.isArray(catalogue.brands) ? [] : catalogue.courses;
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

function newsSection(value: unknown): NewsItem["section"] {
  const normalized = text(value).toLowerCase().replaceAll(" ", "-");
  return newsSections.find(([id]) => id === normalized)?.[0] ?? "feature";
}
