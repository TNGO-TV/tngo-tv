export const BRAND_VIDEO_CATEGORIES = [
  { value: "general", label: "General videos" },
  { value: "instructional", label: "Instructional videos" },
  { value: "product", label: "Product videos" },
  { value: "brand_story", label: "Brand stories" },
] as const;
export type BrandVideoCategory = (typeof BRAND_VIDEO_CATEGORIES)[number]["value"];

export function brandVideoCategory(value: unknown): BrandVideoCategory {
  return BRAND_VIDEO_CATEGORIES.find(category => category.value === value)?.value ?? "general";
}

type ShelfFilm = { id: string; playbackStatus: string; videoCategory?: string; showOnChannel?: boolean; shortForm?: boolean; selectedAt?: string | null };
/** A film group appears once. Older selections remain available in the library. */
export function brandVideoShelves<T extends ShelfFilm>(groups: { primary: T; variants: T[] }[]) {
  const featured: T[] = [], instructional: T[] = [], shortForm: T[] = [], library: T[] = [];
  const newest = (a: T, b: T) => (Date.parse(b.selectedAt ?? "") || 0) - (Date.parse(a.selectedAt ?? "") || 0) || a.id.localeCompare(b.id);
  const selectedGroups = groups.map(group => ({ group, selected: group.variants.filter(item => item.showOnChannel && item.playbackStatus === "ready").sort(newest)[0] }));
  selectedGroups.sort((a, b) => a.selected && b.selected ? newest(a.selected, b.selected) : a.selected ? -1 : b.selected ? 1 : 0);
  for (const { group, selected } of selectedGroups) {
    const shelf = selected?.shortForm ? shortForm : selected && brandVideoCategory(selected.videoCategory) === "instructional" ? instructional : featured;
    if (selected && shelf.length < 3) shelf.push(selected);
    else library.push(group.primary);
  }
  return { featured, instructional, shortForm, library };
}
