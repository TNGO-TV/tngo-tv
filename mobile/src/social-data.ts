import { AppError } from "./contracts.ts";
import { object, text, siteImage, realTitle } from "./site-data.ts";
import type { createTransport } from "./transport.ts";
export type SocialApi = ReturnType<typeof createTransport>;
export type SocialImage = {
  id: string;
  width: number;
  height: number;
  alt: string;
  position: number;
};
export type SocialProfile = {
  id: string;
  name: string;
  bio: string;
  type: "viewer" | "brand" | "creator" | "instructor";
  verified: boolean;
  following: boolean;
  mutual?: boolean;
  channelSlug: string | null;
};
export type SocialFlare = {
  id: string;
  profileId: string;
  name: string;
  type: string;
  verified: boolean;
  caption: string;
  tags: { type: "brand" | "product" | "people"; value: string }[];
  createdAt: string;
  status: "draft" | "published";
  visibility: "public" | "followers";
  version: number;
  images: SocialImage[];
  hit: number;
  miss: number;
  flip: number;
  bunker: number;
  mine: "hit" | "miss" | null;
  saved: boolean;
  flipped: boolean;
};
export type SocialComment = {
  id: string;
  profileId: string;
  parentId: string | null;
  name: string;
  body: string;
  hit: number;
  miss: number;
  mine: "hit" | "miss" | null;
  createdAt: string;
};
const opaque = /^[A-Za-z0-9:_-]{1,200}$/;
function invalid(): never {
  throw new AppError("INVALID_RESPONSE");
}
export function socialId(value: unknown): string {
  if (typeof value !== "string" || !opaque.test(value)) invalid();
  return value;
}
const array = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) invalid();
  return value;
};
function bounded(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max) invalid();
  return value;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    invalid();
  return value;
}
function flag(value: unknown): boolean {
  if (![0, 1, false, true].includes(value as boolean)) invalid();
  return value === true || value === 1;
}
function date(value: unknown): string {
  const v = bounded(value, 64);
  if (!Number.isFinite(Date.parse(v))) invalid();
  return v;
}
export function parseSocialProfile(value: unknown): SocialProfile {
  const p = object(value);
  if (!["viewer", "brand", "creator", "instructor"].includes(text(p.type)))
    invalid();
  return {
    id: socialId(p.id),
    name: bounded(p.name, 80),
    bio: bounded(p.bio ?? "", 500),
    type: p.type as SocialProfile["type"],
    verified: flag(p.verified),
    following: flag(p.following ?? 0),
    ...(p.mutual === undefined ? {} : { mutual: flag(p.mutual) }),
    channelSlug: /^[a-z0-9-]{1,160}$/.test(text(p.channel_slug))
      ? text(p.channel_slug)
      : null,
  };
}
export function parseSocialMe(value: unknown) {
  const m = object(value);
  return m.profile == null ? null : parseSocialProfile(m.profile);
}
export function parseSocialOwnedChannels(value: unknown) {
  const rows = array(object(value).channels);
  if (rows.length > 1000) invalid();
  const channels = rows
    .filter((entry) => realTitle(object(entry).name))
    .map((entry) => {
      const item = object(entry);
      return { id: socialId(item.id), name: bounded(item.name, 200) };
    });
  if (new Set(channels.map((channel) => channel.id)).size !== channels.length)
    invalid();
  return channels;
}
export function parseSocialImage(value: unknown): SocialImage {
  const i = object(value),
    width = count(i.width),
    height = count(i.height);
  if (width < 240 || width > 4096 || height > 5120 || width * 5 !== height * 4)
    invalid();
  return {
    id: socialId(i.id),
    width,
    height,
    alt: bounded(i.alt ?? "", 500),
    position: count(i.position ?? 0),
  };
}
export function parseSocialFlare(value: unknown): SocialFlare {
  const f = object(value);
  if (
    !["draft", "published"].includes(text(f.status)) ||
    !["public", "followers"].includes(text(f.visibility)) ||
    ![null, "hit", "miss"].includes(f.mine as null)
  )
    invalid();
  let tags: unknown;
  try {
    tags = JSON.parse(bounded(f.tags_json, 12000));
  } catch {
    invalid();
  }
  const parsedTags = array(tags).map((entry) => {
    const tag = object(entry);
    if (!["brand", "product", "people"].includes(text(tag.type))) invalid();
    return {
      type: tag.type as "brand" | "product" | "people",
      value: bounded(tag.value, 100),
    };
  });
  if (parsedTags.length > 30) invalid();
  const images = array(f.images).map(parseSocialImage);
  if (
    images.length > 10 ||
    (f.status === "published" && !images.length) ||
    new Set(images.map((i) => i.id)).size !== images.length
  )
    invalid();
  return {
    id: socialId(f.id),
    profileId: socialId(f.profile_id),
    name: bounded(f.name, 80),
    type: bounded(f.type, 20),
    verified: flag(f.verified),
    caption: bounded(f.caption, 2200),
    tags: parsedTags,
    createdAt: date(f.created_at),
    status: f.status as SocialFlare["status"],
    visibility: f.visibility as SocialFlare["visibility"],
    version: count(f.version),
    images: images.sort((a, b) => a.position - b.position),
    hit: count(f.hit),
    miss: count(f.miss),
    flip: count(f.flip),
    bunker: count(f.bunker),
    mine: f.mine as SocialFlare["mine"],
    saved: flag(f.saved),
    flipped: flag(f.flipped),
  };
}
export const parseSocialDetail = (value: unknown) =>
  parseSocialFlare(object(value).flare);
export function parseSocialFeed(value: unknown) {
  const items = array(object(value).items).map(parseSocialFlare);
  if (
    items.length > 24 ||
    new Set(items.map((i) => i.id)).size !== items.length
  )
    invalid();
  return items; // Server ordering and visibility remain authoritative.
}
export const parseSocialPeople = (value: unknown) =>
  array(object(value).profiles).map(parseSocialProfile);
export function parseSocialProfilePage(value: unknown) {
  const p = object(value);
  const courseRows = array(p.courses ?? []);
  if (courseRows.length > 60) invalid();
  const courses = courseRows
    .filter((entry) => realTitle(object(entry).title))
    .map((entry) => {
      const c = object(entry),
        slug = bounded(c.slug, 160),
        id = socialId(c.id);
      if (!/^[a-z0-9-]+$/.test(slug)) invalid();
      const cover = c.coverUrl;
      return {
        id,
        slug,
        title: bounded(c.title, 200),
        cover:
          cover === `/api/academy/covers/${slug}`
            ? siteImage(cover)
            : null,
      };
    });
  return {
    profile: parseSocialProfile(p.profile),
    items: parseSocialFeed(p),
    courses,
  };
}
export function parseSocialComments(value: unknown): SocialComment[] {
  const items = array(object(value).comments);
  if (items.length > 400) invalid();
  return items.map((entry) => {
    const c = object(entry);
    if (![null, "hit", "miss"].includes(c.mine as null)) invalid();
    return {
      id: socialId(c.id),
      profileId: socialId(c.profile_id),
      parentId: c.parent_id == null ? null : socialId(c.parent_id),
      name: bounded(c.name, 80),
      body: bounded(c.body, 2000),
      hit: count(c.hit),
      miss: count(c.miss),
      mine: c.mine as SocialComment["mine"],
      createdAt: date(c.created_at),
    };
  });
}

export function parseSocialStories(value: unknown) {
  const list = array(object(value).stories);
  if (list.length > 24) invalid();
  return list.map((entry) => {
    const item = object(entry);
    return {
      id: socialId(item.id),
      name: bounded(item.name, 80),
      caption: bounded(item.caption, 2200),
      poster: siteImage(item.poster),
    };
  });
}
export function parseSocialFilms(value: unknown) {
  const list = array(object(value).items);
  if (list.length > 60) invalid();
  return list
    .filter((entry) => realTitle(object(entry).title))
    .map((entry) => {
      const item = object(entry),
        id = socialId(item.id);
      if (
        !/^[A-Za-z0-9_-]{1,80}$/.test(id) ||
        item.href !== `/watch/films/${encodeURIComponent(id)}`
      )
        invalid();
      return {
        id,
        title: bounded(item.title, 200),
        image: siteImage(item.image),
      };
    });
}
export function parseSocialConnections(value: unknown) {
  const input = object(value),
    profiles = parseSocialPeople(input);
  if (profiles.length > 48) invalid();
  const raw = input.next,
    next =
      raw == null
        ? null
        : { id: socialId(object(raw).id), name: bounded(object(raw).name, 80) };
  if (
    next &&
    (!profiles.length ||
      profiles.at(-1)?.id !== next.id ||
      profiles.at(-1)?.name !== next.name)
  )
    invalid();
  return { profiles, next };
}
export type SocialCursor = { createdAt: string; id: string };
export function socialFlarePagePath(
  profile: string | null,
  mode: "following" | "discover",
  cursor?: SocialCursor,
) {
  if (!["following", "discover"].includes(mode)) invalid();
  const base = profile
    ? `/api/social/profiles/${socialId(profile)}/flares`
    : `/api/social/feed?mode=${mode}`;
  if (!cursor) return base;
  const before = date(cursor.createdAt),
    id = socialId(cursor.id);
  return (
    base +
    (profile ? "?" : "&") +
    `before=${encodeURIComponent(before)}&beforeId=${encodeURIComponent(id)}`
  );
}
export function socialImagePath(id: string, width: number) {
  socialId(id);
  return `/api/social/images/${id}?width=${Math.max(240, Math.min(1440, Math.round(width)))}`;
}
export function socialPathAllowed(
  path: string,
  write: boolean,
  method: string,
) {
  let url: URL;
  try {
    url = new URL(path, "https://native.invalid");
  } catch {
    return false;
  }
  if (
    url.origin !== "https://native.invalid" ||
    url.pathname !== path.split("?")[0] ||
    url.hash ||
    /[\\\s]/.test(path)
  )
    return false;
  const parts = url.pathname.split("/");
  if (parts[1] !== "api" || parts[2] !== "social" || parts.length > 6)
    return false;
  const area = parts[3],
    target = parts[4],
    action = parts[5];
  if (target !== undefined && !opaque.test(target)) return false;
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length) return false;
  if (area === "messages") {
    if (write) return method === "POST" && !!target && keys.length === 0 && (!action || ["read", "mute"].includes(action));
    return !action && keys.every(key => key === "before") && (!url.searchParams.has("before") || (!!target && /^[1-9][0-9]*$/.test(url.searchParams.get("before")!) && Number.isSafeInteger(Number(url.searchParams.get("before")))));
  }
  if (write) {
    if (method !== "POST" || keys.length) return false;
    if (!target)
      return [
        "me",
        "flares",
        "images",
        "reports",
        "comments",
        "notifications",
        "stories",
      ].includes(area);
    return (
      (area === "profiles" && ["follow", "block"].includes(action)) ||
      (area === "flares" && action === "reaction") ||
      (area === "comments" && ["delete", "reaction"].includes(action)) ||
      (area === "stories" && ["play", "status", "publish"].includes(action))
    );
  }
  if (action) {
    if (area !== "profiles" || !target) return false;
    const params = url.searchParams;
    if (action === "media")
      return (
        keys.length === 1 &&
        keys[0] === "kind" &&
        ["films", "stories"].includes(params.get("kind")!)
      );
    if (action === "flares") {
      if (
        keys.some((key) => !["before", "beforeId"].includes(key)) ||
        params.has("before") !== params.has("beforeId")
      )
        return false;
      return (
        !params.has("before") ||
        (Number.isFinite(Date.parse(params.get("before")!)) &&
          opaque.test(params.get("beforeId")!))
      );
    }
    if (action === "connections") {
      if (
        keys.some((key) => !["mode", "beforeName", "beforeId"].includes(key)) ||
        !["followers", "following"].includes(params.get("mode")!)
      )
        return false;
      if (params.has("beforeName") !== params.has("beforeId")) return false;
      return (
        !params.has("beforeId") ||
        (opaque.test(params.get("beforeId")!) &&
          (params.get("beforeName")?.length ?? 81) <= 80)
      );
    }
    return false;
  }
  const permitted: Record<string, string[]> = {
    me: [],
    feed: ["mode", "before", "beforeId"],
    bunker: [],
    profiles: ["q", "type", "mode"],
    flares: [],
    comments: ["type"],
    images: ["width"],
    stories: ["mode"],
    notifications: ["kind"],
  };
  if (
    !Object.hasOwn(permitted, area) ||
    keys.some((k) => !permitted[area].includes(k))
  )
    return false;
  if (
    target &&
    !["profiles", "flares", "comments", "images", "stories"].includes(area)
  )
    return false;
  if (area === "images") {
    const width = Number(url.searchParams.get("width"));
    return !!target && Number.isInteger(width) && width >= 240 && width <= 1440;
  }
  if (
    url.searchParams.has("mode") &&
    !(
      area === "stories"
        ? ["following", "discover", "bunker"]
        : area === "feed"
          ? ["following", "discover"]
          : ["following", "discover", "followers"]
    ).includes(url.searchParams.get("mode")!)
  )
    return false;
  if (
    area === "feed" &&
    (url.searchParams.has("before") !== url.searchParams.has("beforeId") ||
      (url.searchParams.has("beforeId") &&
        !opaque.test(url.searchParams.get("beforeId")!)))
  )
    return false;
  if (
    url.searchParams.has("q") &&
    (url.searchParams.get("q")?.length ?? 0) > 100
  )
    return false;
  if (
    url.searchParams.has("type") &&
    ![
      "viewer",
      "brand",
      "creator",
      "instructor",
      "flare",
      "story",
      "",
    ].includes(url.searchParams.get("type")!)
  )
    return false;
  if (
    url.searchParams.has("before") &&
    !Number.isFinite(Date.parse(url.searchParams.get("before")!))
  )
    return false;
  return true;
}
export const socialOK = (value: unknown) => {
  if (object(value).ok !== true) invalid();
  return true;
};
export const socialCreated = (value: unknown) => socialId(object(value).id);
export const reportReasons = [
  "Harassment",
  "Hate",
  "Violence",
  "Spam",
  "Privacy",
  "Other",
] as const;
