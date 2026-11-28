type Film = { id: string; title: string; playbackStatus: string; shortForm?: boolean };

// Group only the named export families observed in the Archon catalogue.
// Different titles elsewhere remain separate; originals and approval records are untouched.
export function groupBrandFilms<T extends Film>(slug: string, films: T[]) {
  const groups = new Map<string, { title: string; variants: T[] }>();
  const seen = new Set<string>();
  for (const film of films) {
    if (seen.has(film.id)) continue;
    seen.add(film.id);
    const family =
      slug === "archon-firearms"
        ? /^ARCHON (?:HD|INSTA) 24P (?:30|60)SEC$/i.test(film.title)
          ? "Archon"
          : /^Control (?:portrait3|prechod [12]|Resize)$/i.test(film.title)
            ? "Control"
            : /^VERSATILITY (?:portrait|RESIZE)$/i.test(film.title)
              ? "Versatility"
              : null
        : null;
    const key = family
      ? `family:${family}:${film.shortForm ? "short_form" : "standard"}`
      : `id:${film.id}`;
    const group = groups.get(key) ?? { title: family ?? film.title, variants: [] };
    group.variants.push(film);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    primary: group.variants.find((film) => film.playbackStatus === "ready") ?? group.variants[0],
  }));
}
