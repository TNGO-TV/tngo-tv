export const SEARCH_TABS = [
  "all",
  "brands",
  "films",
  "stories",
  "flares",
  "courses",
  "news",
  "people",
] as const;
export type SearchTab = (typeof SEARCH_TABS)[number];
export type SearchResult = {
  id: string;
  kind: SearchTab;
  title: string;
  href: string;
  image?: string;
  imageSet?: string;
};
export function searchExpression(query: string) {
  const words =
    query
      .slice(0, 100)
      .match(/[\p{L}\p{N}]+/gu)
      ?.slice(0, 12) ?? [];
  return words.map((word) => '"' + word + '"*').join(" AND ");
}
