/**
 * Media placeholders (owner, 6 Dec 2026): an empty media slot shows a neat neutral box at the
 * slot's shape, with no size, format or wireframe text. The label is the slot's accessible name
 * only; it is never drawn on the page.
 */
export const MEDIA_PLACEHOLDERS = {
  film: { aspect: "16 / 9", label: "Film" },
  image: { aspect: "16 / 9", label: "Image" },
  portrait: { aspect: "4 / 5", label: "Image" },
  story: { aspect: "9 / 16", label: "Story" },
  flare: { aspect: "4 / 5", label: "Flare" },
  banner: { aspect: "16 / 9", label: "Banner" },
  logo: { aspect: "3 / 1", label: "Logo" },
  mark: { aspect: "1 / 1", label: "Mark" },
  phone: { aspect: "390 / 844", label: "App screen" },
  appIcon: { aspect: "1 / 1", label: "App icon" },
  storeBadge: { aspect: "3 / 1", label: "Store badge" },
} as const;

export type MediaPlaceholderKind = keyof typeof MEDIA_PLACEHOLDERS;

export function mediaPlaceholder(kind: MediaPlaceholderKind) {
  return MEDIA_PLACEHOLDERS[kind];
}
