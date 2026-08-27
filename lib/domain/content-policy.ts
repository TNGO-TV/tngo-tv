export const CONTENT_CLASSIFICATIONS = [
  "tngo_original",
  "independent_editorial",
  "creator_published",
  "manufacturer_published",
  "sponsored",
  "firearms_101",
] as const;

export type ContentClassification = (typeof CONTENT_CLASSIFICATIONS)[number];

export const CHANNEL_TYPES = [
  "platform",
  "creator",
  "manufacturer",
  "range",
  "instructor",
] as const;

export type ChannelType = (typeof CHANNEL_TYPES)[number];

const channelClassifications: Record<ChannelType, readonly ContentClassification[]> = {
  platform: CONTENT_CLASSIFICATIONS,
  creator: ["creator_published", "sponsored", "firearms_101"],
  manufacturer: ["manufacturer_published", "sponsored", "firearms_101"],
  range: ["creator_published", "sponsored", "firearms_101"],
  instructor: ["creator_published", "sponsored", "firearms_101"],
};

export function isContentClassification(
  value: string,
): value is ContentClassification {
  return CONTENT_CLASSIFICATIONS.includes(value as ContentClassification);
}

export function classificationAllowed(
  channelType: string,
  classification: ContentClassification,
) {
  if (!CHANNEL_TYPES.includes(channelType as ChannelType)) return false;
  return channelClassifications[channelType as ChannelType].includes(classification);
}

export function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function requiresSafetyReview(classification: ContentClassification) {
  return classification === "firearms_101";
}
