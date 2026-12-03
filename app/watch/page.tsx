import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { watchCatalogue, watchFlares } from "../../lib/server/watch-catalogue";
import { filmTile, type WatchTile } from "./watch-ui";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/watch.json";
import { WatchFrame } from "./watch-frame";
import { watchBindings, type WatchRows } from "./watch-exact-bindings";

export const metadata: Metadata = { title: "Watch | TNGO TV", alternates: { canonical: "/watch" } };

export default async function WatchPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string; tab?: string; page?: string }>;
}) {
  const { channel, tab, page } = await searchParams;
  const active = ["films", "stories", "flares"].includes(tab ?? "") ? tab : "films";
  const pageNumber = Math.min(4, Math.max(1, Math.floor(Number(page) || 1)));
  const catalogue = await watchCatalogue(typeof channel === "string" ? channel : null, {
    tab: active,
    page: pageNumber,
  });
  const rows: { heading: "Films" | "Stories" | "Flares"; items: WatchTile[] }[] = [
    {
      heading: "Films",
      items: catalogue.films.map(filmTile).filter((item): item is WatchTile => !!item),
    },
    {
      heading: "Stories",
      items: catalogue.stories.map(filmTile).filter((item): item is WatchTile => !!item),
    },
    { heading: "Flares", items: catalogue.flares },
  ];
  const query = channel ? `channel=${encodeURIComponent(channel)}&` : "";
  const flares = catalogue.deferFlares
    ? await watchFlares(catalogue.channelSlug).catch((error) => {
        const failure = error as { name?: string; status?: number } | null;
        if (
          failure?.name !== "AbortError" &&
          !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
        ) {
          logError("public.watch.index", error);
        }
        return [];
      })
    : catalogue.flares;
  const all = { films: rows[0].items, stories: rows[1].items, flares };
  const more: Record<string, string> = {};
  const paged: WatchRows = { films: [], stories: [], flares: [] };
  for (const heading of ["Films", "Stories", "Flares"] as const) {
    const key = heading.toLowerCase() as keyof WatchRows;
    const current = active === key ? pageNumber : 1,
      offset = (current - 1) * 12;
    paged[key] = all[key].slice(offset, offset + 12);
    // Figma 82:* keeps More on every row; it pages through the row, then returns to its first page.
    more[heading] =
      paged[key].length && offset + 12 < all[key].length
        ? `/watch?${query}tab=${key}&page=${current + 1}#watch-${key}`
        : `/watch?${query}tab=${key}#watch-${key}`;
  }
  const frames = layouts as unknown as RouteLayouts;
  return (
    <>
      <AgeGateBoundary />
      <WatchFrame bindings={watchBindings(frames, paged, query, more)} />
    </>
  );
}
