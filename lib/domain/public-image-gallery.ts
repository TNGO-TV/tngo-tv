export type PublicGalleryImage = {
  id: string;
  mediaKind: string;
  localPreviewPath: string | null;
};

type GalleryOptions = {
  view: "channel" | "library";
  excludeImagePaths?: readonly (string | null | undefined)[];
};

/**
 * Select photographs from an already-public media response. This is a display
 * selector, not a publication or URL-authorization check.
 *
 * URL identity trims surrounding whitespace only: hosts, queries, case and
 * fragments remain significant. Original records and URLs remain unchanged.
 * Banner photographs are omitted from channel previews, never from the library.
 */
export function selectPublicGalleryImages<T extends PublicGalleryImage>(
  items: readonly T[],
  { view, excludeImagePaths = [] }: GalleryOptions,
): T[] {
  const excludedPaths = new Set(
    view === "channel"
      ? excludeImagePaths.flatMap((path) => (path?.trim() ? [path.trim()] : []))
      : [],
  );
  // An alternative preview of the same stable media ID is still the banner.
  const excludedIds = new Set(
    items.flatMap((item) =>
      item.mediaKind === "image" && excludedPaths.has(item.localPreviewPath?.trim() ?? "")
        ? [item.id]
        : [],
    ),
  );
  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();

  return items.filter((item) => {
    const path = item.localPreviewPath?.trim();
    if (item.mediaKind !== "image" || !path || excludedIds.has(item.id)) return false;
    const duplicate = seenIds.has(item.id) || seenPaths.has(path);
    seenIds.add(item.id);
    seenPaths.add(path);
    return !duplicate;
  });
}
