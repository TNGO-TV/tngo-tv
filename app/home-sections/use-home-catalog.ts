"use client";
import { useEffect, useState } from "react";
import {
  HOME_BRANDS,
  catalogTiles,
  type CatalogItem,
  type HomeTile,
} from "../../lib/domain/home-media";

export type HomeCatalog = { films: HomeTile[]; stories: HomeTile[]; loaded: boolean };

/** Official brand films and stories from the public channel catalogue. */
export function useHomeCatalog(enabled = true): HomeCatalog {
  const [catalog, setCatalog] = useState<HomeCatalog>({ films: [], stories: [], loaded: false });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Promise.allSettled(
      HOME_BRANDS.map(async (brand) => {
        const response = await fetch(
          `/api/v1/channels/${encodeURIComponent(brand.slug)}/official-media`,
          { cache: "no-store" },
        );
        if (!response.ok) return { films: [], stories: [] };
        const payload = (await response.json()) as { items?: CatalogItem[] };
        return catalogTiles(brand, Array.isArray(payload.items) ? payload.items : []);
      }),
    ).then((results) => {
      if (!active) return;
      const films: HomeTile[] = [],
        stories: HomeTile[] = [];
      for (const result of results)
        if (result.status === "fulfilled") {
          films.push(...result.value.films);
          stories.push(...result.value.stories);
        }
      setCatalog({ films, stories, loaded: true });
    });
    return () => {
      active = false;
    };
  }, [enabled]);
  return catalog;
}
