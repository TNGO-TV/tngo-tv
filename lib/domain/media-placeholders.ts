/** The shape of each kind of empty media slot. An empty slot is a plain neutral box at this
 * aspect ratio: it shows no size, format or chip text (owner, 6 Dec 2026). */
export const MEDIA_PLACEHOLDERS = {
  film: { aspect: "16 / 9" },
  image: { aspect: "16 / 9" },
  portrait: { aspect: "4 / 5" },
  story: { aspect: "9 / 16" },
  flare: { aspect: "4 / 5" },
  banner: { aspect: "16 / 9" },
  logo: { aspect: "3 / 1" },
  mark: { aspect: "1 / 1" },
  phone: { aspect: "390 / 844" },
  appIcon: { aspect: "1 / 1" },
  storeBadge: { aspect: "3 / 1" },
} as const;

export type MediaPlaceholderKind = keyof typeof MEDIA_PLACEHOLDERS;

export function mediaPlaceholder(kind: MediaPlaceholderKind) {
  return MEDIA_PLACEHOLDERS[kind];
}
