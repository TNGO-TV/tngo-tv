/**
 * Media placeholders (owner, 27 Oct 2026): placeholders are part of the design. Every empty media
 * slot shows to everyone at its exact Figma shape, with its label, so the owner's team can
 * walk the site and plan media. Formats follow the 11 Oct decisions (Films 16:9, Stories
 * 9:16, Flares 4:5).
 */
export const MEDIA_PLACEHOLDERS = {
  film: { aspect: "16 / 9", label: "Film 16:9 · 1920×1080" },
  image: { aspect: "16 / 9", label: "Image 16:9 · 1920×1080" },
  portrait: { aspect: "4 / 5", label: "Image 4:5 · 1080×1350" },
  story: { aspect: "9 / 16", label: "Story 9:16 · 1080×1920" },
  flare: { aspect: "4 / 5", label: "Flare 4:5 · 1080×1350" },
  banner: { aspect: "16 / 9", label: "Banner 2560×1440" },
  logo: { aspect: "3 / 1", label: "Logo 1800×600" },
  mark: { aspect: "1 / 1", label: "Mark 1200×1200" },
  phone: { aspect: "390 / 844", label: "App screen 390×844" },
  appIcon: { aspect: "1 / 1", label: "App icon 1:1" },
  storeBadge: { aspect: "3 / 1", label: "Store badge 3:1" },
} as const;

export type MediaPlaceholderKind = keyof typeof MEDIA_PLACEHOLDERS;

export function mediaPlaceholder(kind: MediaPlaceholderKind) {
  return MEDIA_PLACEHOLDERS[kind];
}
