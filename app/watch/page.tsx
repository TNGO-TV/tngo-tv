import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { watchCatalogue, watchFlares } from "../../lib/server/watch-catalogue";
import Link from "next/link";
import { PageHead } from "../ui/page-head";
import { filmTile, Rail, Section, type WatchTile } from "./watch-ui";
import { WatchShell } from "./watch-shell";

type WatchRows = { films: WatchTile[]; stories: WatchTile[]; flares: WatchTile[] };
const EMPTY = {
  Films: "No films are published yet.",
  Stories: "No stories are published yet.",
  Flares: "No flares are published yet.",
} as const;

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
    // More pages through the row, then returns to its first page.
    more[heading] =
      paged[key].length && offset + 12 < all[key].length
        ? `/watch?${query}tab=${key}&page=${current + 1}#watch-${key}`
        : `/watch?${query}tab=${key}#watch-${key}`;
  }
  const lead = (["Films", "Stories", "Flares"] as const).find(
    (heading) => paged[heading.toLowerCase() as keyof WatchRows].length,
  );
  return (
    <WatchShell>
      <AgeGateBoundary />
      <div className="tv-surface">
        <PageHead
          eyebrow="Watch"
          title="Films, stories and flares"
          lede="New work from the brands and creators on TNGO."
        >
          <nav className="wxTabs" aria-label="Formats">
            {(["films", "stories", "flares"] as const).map((key) => (
              <Link
                key={key}
                prefetch={false}
                className="tv-chip"
                href={`/watch?${query}tab=${key}#watch-${key}`}
                aria-current={active === key ? "page" : undefined}
                data-tv-focus=""
              >
                {key[0].toUpperCase() + key.slice(1)}
              </Link>
            ))}
          </nav>
        </PageHead>
        <main className="wxMain tv-container">
          {(["Films", "Stories", "Flares"] as const).map((heading) => {
            const key = heading.toLowerCase() as keyof WatchRows;
            return (
              <Section
                key={heading}
                heading={heading}
                more={paged[key].length ? more[heading] : undefined}
              >
                <Rail
                  items={paged[key]}
                  kind={key === "films" ? "film" : key === "stories" ? "story" : "flare"}
                  priority={heading === lead}
                  empty={EMPTY[heading]}
                />
              </Section>
            );
          })}
        </main>
      </div>
    </WatchShell>
  );
}
