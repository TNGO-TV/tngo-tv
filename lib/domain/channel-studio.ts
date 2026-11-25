export const CHANNEL_STUDIO_TYPES = [
  "manufacturer",
  "creator",
  "range",
  "instructor",
  "business",
] as const;

export type ChannelStudioType = (typeof CHANNEL_STUDIO_TYPES)[number];

export const CHANNEL_STUDIO_TYPE_SQL =
  "('manufacturer', 'creator', 'range', 'instructor', 'business')";

export function isChannelStudioType(value: string): value is ChannelStudioType {
  return CHANNEL_STUDIO_TYPES.includes(value as ChannelStudioType);
}

export function channelTypeLabel(value: string) {
  if (value === "manufacturer") return "Brand";
  if (value === "creator") return "Creator";
  if (value === "range") return "Range";
  if (value === "instructor") return "Instructor";
  if (value === "business") return "Business";
  return "Channel";
}

export function channelVerificationLabel(value: string) {
  return `TNGO Verified ${channelTypeLabel(value)}`;
}

export const CHANNEL_ARTWORK_SPECS = [
  {
    slot: "logo_on_light",
    title: "Logo for light surfaces",
    description: "The authentic dark or full-colour horizontal logo. No badge or background baked in.",
    width: 1800,
    height: 600,
    safeWidth: 1620,
    safeHeight: 420,
    required: true,
    mimeTypes: ["image/png"],
    formatLabel: "Transparent PNG",
    maxBytes: 4 * 1024 * 1024,
  },
  {
    slot: "logo_on_dark",
    title: "Logo for dark surfaces",
    description: "The authentic light or reversed horizontal logo. No verified badge baked in.",
    width: 1800,
    height: 600,
    safeWidth: 1620,
    safeHeight: 420,
    required: false,
    mimeTypes: ["image/png"],
    formatLabel: "Transparent PNG",
    maxBytes: 4 * 1024 * 1024,
  },
  {
    slot: "compact_mark",
    title: "Compact mark / avatar",
    description: "A genuine compact logo for small cards and profile surfaces.",
    width: 1200,
    height: 1200,
    safeWidth: 900,
    safeHeight: 900,
    required: false,
    mimeTypes: ["image/png"],
    formatLabel: "Transparent PNG",
    maxBytes: 4 * 1024 * 1024,
  },
  {
    slot: "channel_hero",
    title: "Channel hero photograph",
    description: "A clean, enticing photograph. Keep logos, badges and text out of the image.",
    width: 2560,
    height: 1440,
    safeWidth: 2304,
    safeHeight: 1152,
    required: true,
    mimeTypes: ["image/jpeg", "image/webp", "image/png"],
    formatLabel: "JPG, WebP or PNG",
    maxBytes: 10 * 1024 * 1024,
  },
  {
    slot: "channel_hero_mobile",
    title: "Mobile channel hero photograph",
    description: "A portrait version of the channel photograph. Channel text is displayed separately; keep logos and text out of the image.",
    width: 1080,
    height: 1920,
    safeWidth: 864,
    safeHeight: 1344,
    required: true,
    mimeTypes: ["image/jpeg", "image/webp", "image/png"],
    formatLabel: "JPG, WebP or PNG",
    maxBytes: 8 * 1024 * 1024,
  },
  {
    slot: "film_thumbnail",
    title: "Landscape film thumbnail",
    description: "The standard TNGO player and library image. Do not add a play icon; TNGO supplies it.",
    width: 1920,
    height: 1080,
    safeWidth: 1728,
    safeHeight: 972,
    required: false,
    mimeTypes: ["image/jpeg", "image/webp", "image/png"],
    formatLabel: "JPG, WebP or PNG",
    maxBytes: 8 * 1024 * 1024,
  },
  {
    slot: "portrait_cover",
    title: "Portrait programme cover",
    description: "For genuinely portrait or vertical programming. Never relabel landscape media as portrait.",
    width: 1080,
    height: 1920,
    safeWidth: 864,
    safeHeight: 1440,
    required: false,
    mimeTypes: ["image/jpeg", "image/webp", "image/png"],
    formatLabel: "JPG, WebP or PNG",
    maxBytes: 8 * 1024 * 1024,
  },
  {
    slot: "square_social",
    title: "Square social artwork",
    description: "A reusable announcement tile for social profiles and channel updates.",
    width: 1080,
    height: 1080,
    safeWidth: 864,
    safeHeight: 864,
    required: false,
    mimeTypes: ["image/jpeg", "image/webp", "image/png"],
    formatLabel: "JPG, WebP or PNG",
    maxBytes: 8 * 1024 * 1024,
  },
  {
    slot: "series_cover",
    title: "Series / playlist cover",
    description: "Landscape key art for a recurring programme, collection or campaign.",
    width: 1920,
    height: 1080,
    safeWidth: 1728,
    safeHeight: 972,
    required: false,
    mimeTypes: ["image/jpeg", "image/webp", "image/png"],
    formatLabel: "JPG, WebP or PNG",
    maxBytes: 8 * 1024 * 1024,
  },
] as const;

export type ChannelArtworkSlot = (typeof CHANNEL_ARTWORK_SPECS)[number]["slot"];

export function isChannelArtworkSlot(value: string): value is ChannelArtworkSlot {
  return CHANNEL_ARTWORK_SPECS.some((spec) => spec.slot === value);
}

export function isChannelLogoSlot(slot: ChannelArtworkSlot) {
  return slot === "logo_on_light" || slot === "logo_on_dark" || slot === "compact_mark";
}

export function channelArtworkSpec(slot: string) {
  return CHANNEL_ARTWORK_SPECS.find((spec) => spec.slot === slot) ?? null;
}

export function channelArtworkTemplatePath(slot: ChannelArtworkSlot) {
  return `/studio/artwork-templates/${slot}.svg`;
}
