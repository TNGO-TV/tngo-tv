import { AppError } from "./contracts.ts";
import { SITE } from "./runtime.ts";
import { object, realTitle, text } from "./site-data.ts";

export const homeSlots = {
  hero: 16 / 9, "hero-phone": 9 / 16, intro: 16 / 9,
  "channel-brands": 16 / 9, "channel-creators": 16 / 9, "channel-academy": 16 / 9, "channel-news": 16 / 9,
  "live-broadcast-trailer": 16 / 9, films: 16 / 9, stories: 9 / 16, flares: 4 / 5,
  "app-screen": 390 / 844, "app-icon": 1, "app-store": 3, "google-play": 3,
  "opportunity-brands": 4 / 5, "opportunity-instructors": 4 / 5, "opportunity-creators": 4 / 5,
  "academy-firearms-101": 16 / 9, "academy-skills-and-training": 16 / 9, "academy-gunsmith": 16 / 9,
  "academy-sport-shooting": 16 / 9, "academy-advanced-skills": 16 / 9,
} as const;
export type HomeSlot = keyof typeof homeSlots;
export type HomeMedia = { slot: HomeSlot; image: string | null; video: string | null; muxPlaybackId: string | null; width: number; height: number; title: string; alt: string; href: string | null };
export type CalendarEvent = { id: string; date: string; name: string; discipline: string; location: string; image: string | null; link: string | null;
  /** The club or series that runs the event, and its own wording for the dates and level. */
  organizer: string; organizerLogo: string | null; dates: string; level: string };
export type PublicHome = { media: HomeMedia[]; events: CalendarEvent[] };
export const eventId = /^[a-z0-9][a-z0-9-]{0,99}$/;
export const validMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export function validDate(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}
export function publicHref(value: unknown): string | null {
  if (typeof value !== "string" || !value || /[\s\\]/.test(value) || value.startsWith("//") || value.includes("..")) return null;
  try {
    if (!value.startsWith("/") && !value.startsWith("https://")) return null;
    const url = new URL(value, SITE);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if ([SITE, "https://tngo.tv"].includes(url.origin)) return url.pathname + url.search + url.hash;
    return url.href;
  } catch { return null; }
}
export function publicImage(value: unknown) {
  const href = publicHref(value); if (!href) return null;
  const url = new URL(href, SITE);
  if (url.hostname === "image.mux.com" && !url.searchParams.get("token")) return null;
  return url.href;
}
/** A film file on the site itself. Members' films use signed streams instead. */
export function publicVideo(value: unknown) {
  const href = publicHref(value);
  if (!href) return null;
  const url = new URL(href, SITE);
  return url.origin === SITE && /\.(?:mp4|m4v)$/i.test(url.pathname) ? url.href : null;
}
/** Matches the shared Home/editorial and calendar publication tolerance. */
export function matchesPublishedShape(width: unknown, height: unknown, ratio: number) {
  return typeof width === "number" && typeof height === "number" && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 && Math.abs(width / height - ratio) < 0.002;
}
function entries(value: unknown): unknown[] { if (!Array.isArray(value)) throw new AppError("INVALID_RESPONSE"); return value; }
export function parseEvents(value: unknown): CalendarEvent[] {
  const seen = new Set<string>();
  return entries(value).flatMap((entry) => {
    const e = object(entry), id = text(e.id), date = text(e.date);
    if (!eventId.test(id) || !validDate(date) || !realTitle(e.name) || seen.has(id)) return [];
    seen.add(id);
    return [{ id, date, name: text(e.name), discipline: text(e.discipline), location: text(e.location),
      image: matchesPublishedShape(e.imageWidth, e.imageHeight, 16 / 9) ? publicImage(e.image) : null, link: publicHref(e.link),
      organizer: text(e.organizer), organizerLogo: publicImage(e.organizerLogo), dates: text(e.dates), level: text(e.level) }];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
export function parseCalendar(value: unknown) { return parseEvents(object(value).events); }
export function parseEvent(value: unknown, id: string) {
  const records = parseEvents([object(value).event]);
  if (records.length !== 1 || records[0].id !== id) throw new AppError("INVALID_RESPONSE");
  return records[0];
}
export function parseHome(value: unknown): PublicHome {
  const response = object(value), seen = new Set<string>();
  const media = entries(response.media).flatMap((entry): HomeMedia[] => {
    const m = object(entry), slot = text(m.slot);
    if (!Object.hasOwn(homeSlots, slot) || seen.has(slot) || !matchesPublishedShape(m.width, m.height, homeSlots[slot as HomeSlot]) || (text(m.title) && !realTitle(m.title))) return [];
    const image = publicImage(m.image), video = publicVideo(m.video), muxPlaybackId = /^[a-zA-Z0-9]{1,200}$/.test(text(m.muxPlaybackId)) ? text(m.muxPlaybackId) : null;
    if (!image && !video && !muxPlaybackId) return [];
    seen.add(slot);
    return [{ slot: slot as HomeSlot, image, video, muxPlaybackId, width: m.width as number, height: m.height as number, title: text(m.title), alt: text(m.alt), href: publicHref(m.href) }];
  });
  // The legacy `content` document is deliberately not a substitute for published media.
  return { media, events: parseEvents(response.events).slice(0, 5) };
}
export function calendarPath(options: { month?: string; limit?: number; upcoming?: boolean } = {}) {
  if (options.month !== undefined && !validMonth(options.month)) throw new AppError("INVALID_RESPONSE");
  if (options.limit !== undefined && (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100)) throw new AppError("INVALID_RESPONSE");
  const query = new URLSearchParams();
  if (options.month) query.set("month", options.month);
  if (options.limit !== undefined) query.set("limit", String(options.limit));
  if (options.upcoming !== undefined) query.set("upcoming", String(options.upcoming));
  return `/api/v1/calendar${query.size ? `?${query}` : ""}`;
}
export function calendarDetailPath(id: string) { if (!eventId.test(id)) throw new AppError("INVALID_RESPONSE"); return `/api/v1/calendar/${id}`; }
export function publicReadPath(path: string) {
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\s#]/.test(path)) return false;
  if (path === "/api/v1/homepage") return true;
  if (/^\/api\/v1\/calendar\/[a-z0-9][a-z0-9-]{0,99}$/.test(path)) return true;
  if (!["/api/v1/calendar", "/api/v1/news"].includes(path.split("?")[0])) return false;
  const url = new URL(path, SITE);
  if (url.origin !== SITE || url.hash || !["/api/v1/calendar", "/api/v1/news"].includes(url.pathname)) return false;
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length || keys.some((k) => !["limit", ...(url.pathname.endsWith("calendar") ? ["month", "upcoming"] : [])].includes(k))) return false;
  const limit = url.searchParams.get("limit"), month = url.searchParams.get("month"), upcoming = url.searchParams.get("upcoming");
  return (!limit || (/^[1-9]\d*$/.test(limit) && Number(limit) <= (url.pathname.endsWith("news") ? 50 : 100))) &&
    (month === null || validMonth(month)) && (upcoming === null || ["true", "false"].includes(upcoming)) &&
    (!url.searchParams.has("limit") || !!limit);
}
export const monthName = (month: string, long = false) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: long ? "long" : "short", timeZone: "UTC" });
/** Twelve months a person can move through, across the new year, always holding the one shown. */
export function calendarMonths(selected: string, today = new Date()) {
  const from = (month: string, add: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + add, 1)).toISOString().slice(0, 7);
  const now = Array.from({ length: 12 }, (_, i) => from(today.toISOString().slice(0, 7), i - 2));
  return now.includes(selected) ? now : Array.from({ length: 12 }, (_, i) => from(selected, i));
}
export const eventDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
