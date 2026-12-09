import type { Metadata } from "next";
import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import { watchCatalogue } from "../../lib/server/watch-catalogue";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";
import { filmTile, Rail, runningTime, Section, type WatchTile } from "./watch-ui";
import { WatchShell } from "./watch-shell";

export const metadata: Metadata = { title: "Watch | TNGO TV", alternates: { canonical: "/watch" } };

function heroSrcSet(image: string) {
  const separator = image.includes("?") ? "&" : "?";
  return [800, 1280, 1920]
    .map((width) => `${image}${separator}width=${width} ${width}w`)
    .join(", ");
}

/** The featured film across the top, the way a streaming service opens. */
function Hero({ film, channelHref }: { film: PublicWatchFilm; channelHref: string }) {
  const href = `/watch/films/${encodeURIComponent(film.id)}`;
  const time = runningTime(film.durationMs);
  return (
    <section className="wxHero" aria-label={`Featured: ${film.title}`}>
      <img
        className="wxHeroArt"
        src={film.thumbnailPath}
        srcSet={film.thumbnailPath ? heroSrcSet(film.thumbnailPath) : undefined}
        sizes="100vw"
        width={1920}
        height={1080}
        alt=""
        fetchPriority="high"
        decoding="async"
      />
      <div className="wxHeroShade" aria-hidden="true" />
      <div className="wxHeroBody tv-container">
        <p className="wxHeroEyebrow">
          <span>Featured film</span>
          <span aria-hidden="true">/</span>
          <span>{film.channelName}</span>
        </p>
        <h1 className="wxHeroTitle">{film.title}</h1>
        {film.description ? <p className="wxHeroLede">{film.description}</p> : null}
        <div className="wxHeroActions">
          <Link prefetch={false} className="wxHeroPlay" href={href} data-tv-focus="">
            <span className="wxHeroPlayIcon" aria-hidden="true" />
            Play
          </Link>
          <Link prefetch={false} className="wxHeroChannel" href={channelHref} data-tv-focus="">
            {film.channelName}
          </Link>
          {time ? <span className="wxHeroTime">{time}</span> : null}
        </div>
      </div>
    </section>
  );
}

export default async function WatchPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string }>;
}) {
  const { channel } = await searchParams;
  const catalogue = await watchCatalogue(typeof channel === "string" ? channel : null);
  const films = catalogue.films;
  const tiles = films.map(filmTile).filter((item): item is WatchTile => !!item);
  const featured = films[0];
  // One row per channel, in the order its newest film appears.
  const channels: { slug: string; name: string; href: string; tiles: WatchTile[] }[] = [];
  films.forEach((film, index) => {
    let row = channels.find((entry) => entry.slug === film.channelSlug);
    if (!row) {
      row = {
        slug: film.channelSlug,
        name: film.channelName,
        href: film.channelPath ?? `/brands/${encodeURIComponent(film.channelSlug)}`,
        tiles: [],
      };
      channels.push(row);
    }
    row.tiles.push(tiles[index]);
  });
  const filtered = catalogue.channelSlug !== null;
  const featuredChannel = channels.find((row) => row.slug === featured?.channelSlug);
  return (
    <WatchShell>
      <AgeGateBoundary />
      <div className="tv-surface wxHome">
        {featured ? (
          <Hero film={featured} channelHref={featuredChannel?.href ?? "/brands"} />
        ) : (
          <header className="wxEmptyHead tv-container">
            <p className="wxHeroEyebrow">
              <span>Watch</span>
            </p>
            <h1 className="wxHeroTitle">Films</h1>
            <p className="wxHeroLede">
              Films from the brands and creators on TNGO play here as soon as they are published.
            </p>
          </header>
        )}
        <main className="wxMain tv-container">
          {filtered ? (
            <Section heading={featured ? `Films from ${featured.channelName}` : "Films"} id="films">
              <Rail
                items={tiles}
                priority={!featured}
                empty="No films are published on this channel yet."
              />
            </Section>
          ) : (
            <>
              <Section heading="New on TNGO" id="films">
                <Rail items={tiles} priority={!featured} empty="No films are published yet." />
              </Section>
              {/* A channel gets its own row once it has two films and is not the only channel. */}
              {channels.length > 1
                ? channels
                    .filter((row) => row.tiles.length > 1)
                    .map((row) => (
                      <Section
                        key={row.slug}
                        heading={`From ${row.name}`}
                        id={`channel-${row.slug}`}
                        more={`/watch?channel=${encodeURIComponent(row.slug)}`}
                        moreLabel={`All films from ${row.name}`}
                      >
                        <Rail items={row.tiles} empty="" />
                      </Section>
                    ))
                : null}
            </>
          )}
          {filtered ? (
            <Link prefetch={false} className="wxBack" href="/watch" data-tv-focus="">
              All films
            </Link>
          ) : null}
        </main>
      </div>
    </WatchShell>
  );
}
