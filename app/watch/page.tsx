import type { Metadata } from "next";
import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import { watchCatalogue } from "../../lib/server/watch-catalogue";
import { Rail, Section, filmTile, headingKind, type WatchTile } from "./watch-ui";
import { WatchShell } from "./watch-shell";
import { DeferredFlares } from "./deferred-flares";
import "./watch.css";

export const metadata: Metadata = { title: "Watch | TNGO TV", alternates: { canonical: "/watch" } };

export default async function WatchPage({ searchParams }: { searchParams: Promise<{ channel?: string; tv?: string; tab?: string; page?: string }> }) {
  const { channel, tv, tab, page } = await searchParams;
  const active = ["films", "stories", "flares"].includes(tab ?? "") ? tab : "films";
  const pageNumber = Math.min(4, Math.max(1, Math.floor(Number(page) || 1)));
  const catalogue = await watchCatalogue(typeof channel === "string" ? channel : null, { tab: active, page: pageNumber });
  const rows: { heading: "Films" | "Stories" | "Flares"; items: WatchTile[] }[] = [
    { heading: "Films", items: catalogue.films.map(filmTile).filter((item): item is WatchTile => !!item) },
    { heading: "Stories", items: catalogue.stories.map(filmTile).filter((item): item is WatchTile => !!item) },
    { heading: "Flares", items: catalogue.flares },
  ];
  const query = channel ? `channel=${encodeURIComponent(channel)}&` : "";
  return <WatchShell tv={tv === "1"}>
    <AgeGateBoundary />
    <main className="wxMain">
      <h1>Watch</h1>
      <nav className="wxTabs" aria-label="Watch formats">{rows.map(row => <Link key={row.heading} prefetch={false}
        href={`/watch?${query}tab=${row.heading.toLowerCase()}#watch-${row.heading.toLowerCase()}`} aria-current={active === row.heading.toLowerCase() ? "page" : undefined} data-tv-focus="">{row.heading}</Link>)}</nav>
      {catalogue.failed ? <Link prefetch={false} className="wxRetry" href={`/watch?${query}tab=${active}`} data-tv-focus="">Retry</Link> : null}
      {rows.map((row, index) => {
        if (row.heading === "Flares" && catalogue.deferFlares) return null;
        const current = active === row.heading.toLowerCase() ? pageNumber : 1;
        const offset = (current - 1) * 12;
        const items = row.items.slice(offset, offset + 12);
        const kind = headingKind[row.heading];
        // Figma 82:* keeps More on every row; empty catalogue uses the tab anchor.
        const more = items.length
          ? (offset + 12 < row.items.length ? `/watch?${query}tab=${row.heading.toLowerCase()}&page=${current + 1}#watch-${row.heading.toLowerCase()}` : `/watch?${query}tab=${row.heading.toLowerCase()}#watch-${row.heading.toLowerCase()}`)
          : `/watch?${query}tab=${row.heading.toLowerCase()}#watch-${row.heading.toLowerCase()}`;
        return <Section key={row.heading} heading={row.heading} more={more}>
          <Rail items={items} kind={kind} priority={index === 0 && items.length > 0} />
        </Section>;
      })}
      {catalogue.deferFlares ? <DeferredFlares key={`${catalogue.channelSlug}:${active === "flares" ? pageNumber : 1}`}
        channel={catalogue.channelSlug} page={active === "flares" ? pageNumber : 1} /> : null}
    </main>
  </WatchShell>;
}
