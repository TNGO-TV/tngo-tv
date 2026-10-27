import type { SocialFlare } from "./social-data.ts";
export type FlareSave = {
  id: string;
  version: number;
  caption: string;
  visibility: "public" | "followers";
  status: "draft" | "published";
  images: { id: string; alt: string }[];
  tags: { type: string; value: string }[];
};
/** An uncertain write is reconciled by identity/version before any explicit retry. */
export function reconcileFlareSave(
  snapshot: FlareSave,
  flare: SocialFlare,
): "saved" | "retry" | "conflict" {
  if (flare.id !== snapshot.id) return "conflict";
  if (flare.version === snapshot.version) return "retry";
  if (flare.version !== snapshot.version + 1) return "conflict";
  return flare.caption === snapshot.caption &&
    flare.visibility === snapshot.visibility &&
    flare.status === snapshot.status &&
    JSON.stringify(flare.images.map((i) => ({ id: i.id, alt: i.alt }))) ===
      JSON.stringify(snapshot.images) &&
    JSON.stringify(flare.tags) === JSON.stringify(snapshot.tags)
    ? "saved"
    : "conflict";
}
