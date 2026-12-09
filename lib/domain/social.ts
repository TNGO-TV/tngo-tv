export const SOCIAL_TYPES = ["viewer", "creator", "brand", "instructor"] as const;
export const REPORT_REASONS = [
  "Harassment",
  "Hate",
  "Violence",
  "Spam",
  "Privacy",
  "Other",
] as const;
export type SocialProfile = {
  id: string;
  name: string;
  bio: string;
  type: (typeof SOCIAL_TYPES)[number];
  verified: number;
  privacy: string;
  channel_id: string | null;
  channel_slug?: string;
  status: string;
  onboarded: number;
  mutual?: number;
  interests_json: string;
  followers_count?: number;
  following_count?: number;
  flares_count?: number;
};
export type SocialImage = {
  id: string;
  alt: string;
  width: number;
  height: number;
  position: number;
};
export type SocialFlare = {
  id: string;
  profile_id: string;
  name: string;
  type: string;
  verified: number;
  caption: string;
  tags_json: string;
  created_at: string;
  status: string;
  visibility: string;
  version: number;
  images: SocialImage[];
  hit: number;
  miss: number;
  flip: number;
  bunker: number;
  mine: string | null;
  saved: number;
  flipped: number;
};
/** A Flare posted by a verified brand or creator channel, shown in the Social feed. */
export type BrandFeedFlare = {
  id: string;
  source: "brand";
  created_at: string;
  caption: string;
  channel: { slug: string; name: string; type: "brand" | "creator"; href: string };
  image: { src: string; alt: string };
  href: string;
};
/** An official short-form (9:16) clip from a verified channel, shown in Social's Stories row. */
export type BrandStory = {
  id: string;
  name: string;
  caption: string;
  poster: string;
  href: string;
};
export class SocialError extends Error {
  constructor(
    public code: string,
    public status = 400,
  ) {
    super(code);
  }
}
export function textValue(value: unknown, max: number, required = false) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim()))
    throw new SocialError("INVALID_INPUT");
  return value.trim();
}
export function opaqueId(value: unknown) {
  const id = textValue(value, 200, true);
  if (!/^[A-Za-z0-9:_-]+$/.test(id)) throw new SocialError("INVALID_ID");
  return id;
}
export function flareInput(input: Record<string, unknown>) {
  const caption = textValue(input.caption, 2200),
    visibility = input.visibility === "followers" ? "followers" : "public";
  if (input.status !== "draft" && input.status !== "published")
    throw new SocialError("INVALID_STATUS");
  if (
    !Array.isArray(input.images) ||
    input.images.length > 10 ||
    (input.status === "published" && !input.images.length)
  )
    throw new SocialError("ONE_TO_TEN_IMAGES_REQUIRED");
  const images = input.images.map((x: unknown) => {
    if (!x || typeof x !== "object") throw new SocialError("INVALID_IMAGE");
    const o = x as Record<string, unknown>;
    return { id: opaqueId(o.id), alt: textValue(o.alt, 500) };
  });
  if (new Set(images.map((i) => i.id)).size !== images.length)
    throw new SocialError("DUPLICATE_IMAGE");
  if (!Array.isArray(input.tags) || input.tags.length > 30) throw new SocialError("INVALID_TAGS");
  const tags = input.tags.map((t) => {
    if (!t || typeof t !== "object") throw new SocialError("INVALID_TAG");
    const o = t as Record<string, unknown>;
    if (!["brand", "product", "people"].includes(String(o.type)))
      throw new SocialError("INVALID_TAG");
    return { type: o.type, value: textValue(o.value, 100, true) };
  });
  return { caption, visibility, status: input.status, images, tags };
}
/** Accept only still WebP. Rebuild the RIFF container without EXIF, XMP, ICC or unknown chunks. */
export function sanitiseFlareWebp(bytes: Uint8Array) {
  const ascii = (i: number, n: number) => String.fromCharCode(...bytes.subarray(i, i + n));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length < 20 ||
    bytes.length > 12 * 1024 * 1024 ||
    ascii(0, 4) !== "RIFF" ||
    ascii(8, 4) !== "WEBP" ||
    view.getUint32(4, true) + 8 !== bytes.length
  )
    throw new SocialError("WEBP_REQUIRED");
  let width = 0,
    height = 0,
    hasPixels = false;
  const chunks: Uint8Array[] = [];
  for (let i = 12; i < bytes.length;) {
    if (i + 8 > bytes.length) throw new SocialError("INVALID_IMAGE");
    const tag = ascii(i, 4),
      size = view.getUint32(i + 4, true),
      end = i + 8 + size + (size % 2);
    if (end > bytes.length) throw new SocialError("INVALID_IMAGE");
    if (tag === "ANIM" || tag === "ANMF") throw new SocialError("STILL_IMAGE_REQUIRED");
    if (tag === "VP8X") {
      if (size !== 10 || bytes[i + 8] & 2) throw new SocialError("STILL_IMAGE_REQUIRED");
      const chunk = bytes.slice(i, end);
      chunk[8] &= ~(0x20 | 0x08 | 0x04);
      chunks.push(chunk);
    }
    if (tag === "VP8 ") {
      if (size < 10 || ascii(i + 11, 3) !== "\x9d\x01\x2a") throw new SocialError("INVALID_IMAGE");
      width = view.getUint16(i + 14, true) & 0x3fff;
      height = view.getUint16(i + 16, true) & 0x3fff;
      hasPixels = true;
      chunks.push(bytes.slice(i, end));
    }
    if (tag === "VP8L") {
      if (size < 5 || bytes[i + 8] !== 0x2f) throw new SocialError("INVALID_IMAGE");
      const bits = view.getUint32(i + 9, true);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
      hasPixels = true;
      chunks.push(bytes.slice(i, end));
    }
    if (tag === "ALPH") chunks.push(bytes.slice(i, end));
    i = end;
  }
  if (!hasPixels || width < 240 || width > 4096 || height > 5120 || width * 5 !== height * 4)
    throw new SocialError("FLARE_4_5_REQUIRED");
  const length = 12 + chunks.reduce((n, c) => n + c.length, 0),
    out = new Uint8Array(length);
  out.set(bytes.subarray(0, 12));
  new DataView(out.buffer).setUint32(4, length - 8, true);
  let offset = 12;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return { bytes: out, width, height };
}
