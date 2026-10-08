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

type ShelfFilm = { selectionVersion?: number; id: string; playbackStatus: string; videoCategory?: string; showOnChannel?: boolean; shortForm?: boolean; selectedAt?: string | null };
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

/** Reviewed launch selections and customer stories are always intersected with public films. */
export function brandPageShelves<T extends ShelfFilm>(groups: { primary: T; variants: T[] }[], featuredIds: readonly string[] = [], experienceIds: readonly string[] = []) {
  const selected = brandVideoShelves(groups);
  const groupFor = (item: T) => groups.find(group => group.variants.some(variant => variant.id === item.id));
  const resolve = (ids: readonly string[]) => ids.flatMap(id => {
    const item = groups.flatMap(group => group.variants).find(item => item.id === id && item.playbackStatus === "ready" && !item.shortForm);
    return item ? [item] : [];
  }).filter((item, index, all) => all.findIndex(other => groupFor(other) === groupFor(item)) === index).slice(0, 3);
  const experiences = resolve(experienceIds);
  const used = new Set(experiences.map(groupFor));
  const instructional = selected.instructional.filter(item => !used.has(groupFor(item)));
  instructional.forEach(item => used.add(groupFor(item)));
  const managed = groups.some(group => group.variants.some(item => (item.selectionVersion ?? 0) > 0));
  const featured = (managed || selected.featured.length ? selected.featured : resolve(featuredIds)).filter(item => !used.has(groupFor(item))).slice(0, 3);
  return { ...selected, featured, instructional, experiences };
}
