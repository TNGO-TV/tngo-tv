/**
 * TNGO's standard field limits (owner, 27 Nov 2026), in one place. Forms show a
 * live counter and the server refuses anything longer. They follow the common
 * social-platform standard: short names and bios, long posts.
 *
 * Long names and links never break a page: names wrap, and links render as an
 * icon with the address behind it (app/channels/channel-link-icons.tsx).
 */
export const CONTENT_LIMITS = {
  /** A member's display name. */
  displayName: { min: 2, max: 30 },
  /** A member's @handle. */
  handle: { min: 2, max: 30 },
  /** A member bio (owner, 27 Nov 2026: 300). */
  bio: { min: 0, max: 300 },
  /** Brand, creator or business channel name. Company names can be long. */
  channelName: { min: 2, max: 100 },
  /** Channel About text. */
  about: { min: 1, max: 600 },
  /** A Flare caption. */
  flareCaption: { min: 0, max: 2200 },
  /** Image alt text. */
  altText: { min: 0, max: 500 },
  /** A website or profile address. Shown as an icon, so length never matters on the page. */
  url: { min: 0, max: 2048 },
} as const;

export type ContentLimitField = keyof typeof CONTENT_LIMITS;

/** "12/300": the counter shown under a limited field. */
export function limitCounter(field: ContentLimitField, value: string) {
  return `${[...value].length}/${CONTENT_LIMITS[field].max}`;
}

/** Character count that treats emoji and accented letters as one character each. */
export function characterCount(value: string) {
  return [...value].length;
}

export function withinLimit(field: ContentLimitField, value: string) {
  const length = characterCount(value);
  return length >= CONTENT_LIMITS[field].min && length <= CONTENT_LIMITS[field].max;
}
