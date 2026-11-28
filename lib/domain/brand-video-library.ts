export const BRAND_VIDEO_CATEGORIES = [
  { value: "general", label: "General videos" },
  { value: "instructional", label: "Instructional videos" },
  { value: "product", label: "Product videos" },
  { value: "brand_story", label: "Brand stories" },
] as const;
export type BrandVideoCategory = (typeof BRAND_VIDEO_CATEGORIES)[number]["value"];
export type BrandShelfCapacity = { featuredLimit?: number; productLimit?: number };
/** Public rendering consumes the server response; this never grants a plan or write permission. */
export function brandShelfCapacity(capacity: BrandShelfCapacity = {}) {
  return {
    featured: capacity.featuredLimit === 12 ? 12 : 3,
    product: capacity.productLimit === 12 ? 12 : 3,
    instructional: 3,
    shortForm: 3,
  };
}
export function brandVideoCategory(value: unknown): BrandVideoCategory {
  return BRAND_VIDEO_CATEGORIES.find((category) => category.value === value)?.value ?? "general";
}
type ShelfFilm = {
  selectionVersion?: number;
  id: string;
  playbackStatus: string;
  videoCategory?: string;
  showOnChannel?: boolean;
  shortForm?: boolean;
  selectedAt?: string | null;
};
/** A film group appears once. Overflow remains available in the public library. */
export function brandVideoShelves<T extends ShelfFilm>(
  groups: { primary: T; variants: T[] }[],
  capacity: BrandShelfCapacity = {},
) {
  const featured: T[] = [],
    product: T[] = [],
    instructional: T[] = [],
    shortForm: T[] = [],
    library: T[] = [];
  const shelves = { featured, product, instructional, shortForm };
  const limits = brandShelfCapacity(capacity);
  const newest = (a: T, b: T) =>
    (Date.parse(b.selectedAt ?? "") || 0) - (Date.parse(a.selectedAt ?? "") || 0) ||
    a.id.localeCompare(b.id);
  const selectedGroups = groups.map((group) => ({
    group,
    selected: group.variants
      .filter((item) => item.showOnChannel && item.playbackStatus === "ready")
      .sort(newest)[0],
  }));
  selectedGroups.sort((a, b) =>
    a.selected && b.selected
      ? newest(a.selected, b.selected)
      : a.selected
        ? -1
        : b.selected
          ? 1
          : 0,
  );
  for (const { group, selected } of selectedGroups) {
    const category = brandVideoCategory(selected?.videoCategory);
    const key = selected?.shortForm
      ? "shortForm"
      : category === "instructional"
        ? "instructional"
        : category === "product"
          ? "product"
          : "featured";
    const shelf = shelves[key];
    if (selected && shelf.length < limits[key]) shelf.push(selected);
    else library.push(group.primary);
  }
  return { ...shelves, library };
}
/** Reviewed launch selections and customer stories are intersected with public playable films. */
export function brandPageShelves<T extends ShelfFilm>(
  groups: { primary: T; variants: T[] }[],
  featuredIds: readonly string[] = [],
  experienceIds: readonly string[] = [],
  capacity: BrandShelfCapacity = {},
) {
  const selected = brandVideoShelves(groups, capacity);
  const limits = brandShelfCapacity(capacity);
  const groupFor = (item: T) =>
    groups.find((group) => group.variants.some((variant) => variant.id === item.id));
  const resolve = (ids: readonly string[], limit: number) =>
    ids
      .flatMap((id) => {
        const item = groups
          .flatMap((group) => group.variants)
          .find((item) => item.id === id && item.playbackStatus === "ready" && !item.shortForm);
        return item ? [item] : [];
      })
      .filter(
        (item, index, all) =>
          all.findIndex((other) => groupFor(other) === groupFor(item)) === index,
      )
      .slice(0, limit);
  const experiences = resolve(experienceIds, 3);
  const used = new Set(experiences.map(groupFor));
  const instructional = selected.instructional.filter((item) => !used.has(groupFor(item)));
  instructional.forEach((item) => used.add(groupFor(item)));
  const product = selected.product.filter((item) => !used.has(groupFor(item)));
  product.forEach((item) => used.add(groupFor(item)));
  const managed = groups.some((group) =>
    group.variants.some((item) => (item.selectionVersion ?? 0) > 0),
  );
  const featured = (
    managed || selected.featured.length ? selected.featured : resolve(featuredIds, limits.featured)
  )
    .filter((item) => !used.has(groupFor(item)))
    .slice(0, limits.featured);
  return { ...selected, featured, product, instructional, experiences };
}
