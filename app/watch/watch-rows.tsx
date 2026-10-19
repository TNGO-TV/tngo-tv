import Link from "next/link";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";

export type WatchChip = { slug: string; name: string };
export type WatchChannelTile = WatchChip;
export type BrandGroup = { slug: string; name: string; films: PublicWatchFilm[]; stories: PublicWatchFilm[] };

/**
 * Group films and Stories by brand so one brand's content never sits under another brand.
 * Brands keep catalogue order, with the featured brand first; brands without content are omitted.
 */
export function groupByBrand(channels: readonly WatchChip[], films: readonly PublicWatchFilm[], stories: readonly PublicWatchFilm[], firstSlug?: string | null): BrandGroup[] {
  const ordered = firstSlug ? [...channels.filter(c => c.slug === firstSlug), ...channels.filter(c => c.slug !== firstSlug)] : [...channels];
  return ordered.map(channel => ({
    slug: channel.slug, name: channel.name,
    films: films.filter(film => film.channelSlug === channel.slug),
    stories: stories.filter(story => story.channelSlug === channel.slug),
  })).filter(group => group.films.length || group.stories.length);
}

/** 16:9 film tiles. Media slots are neutral placeholders for now (design first); titles wrap and are never cut off. */
export function FilmRow({ id, heading, films, moreHref, level = 2 }: { id: string; heading: string; films: readonly PublicWatchFilm[]; moreHref?: string; level?: 2 | 3 }) {
  if (!films.length) return null;
  const Heading = level === 3 ? "h3" : "h2";
  return <section className="watchRow" aria-labelledby={id}>
    <div className="watchRowHead"><Heading id={id}>{heading}</Heading>{moreHref ? <Link className="watchRowMore" href={moreHref} data-tv-focus="">All<span aria-hidden="true"> →</span></Link> : null}</div>
    <ul className="watchRail watchRailFilms">
      {films.map(film => <li key={film.id}>
        <Link className="watchTile" href={`/watch/films/${encodeURIComponent(film.id)}`} data-tv-focus="">
          <span className="watchMedia watchMediaFilm"><span className="watchTilePlay" aria-hidden="true"><i />Play</span></span>
          <strong className="watchTileTitle">{film.title}</strong>
          <small className="watchTileChannel">{film.channelName}</small>
        </Link>
      </li>)}
    </ul>
  </section>;
}

/** 9:16 Stories tiles from published short-form films only. */
export function StoryRow({ id, heading = "Stories", films, moreHref }: { id: string; heading?: string; films: readonly PublicWatchFilm[]; moreHref: string }) {
  if (!films.length) return null;
  return <section className="watchRow" aria-labelledby={id}>
    <div className="watchRowHead"><h3 id={id}>{heading}</h3><Link className="watchRowMore" href={moreHref} data-tv-focus="">All<span aria-hidden="true"> →</span></Link></div>
    <ul className="watchRail watchRailStories">
      {films.map(film => <li key={film.id}>
        <Link className="watchTile" href={`/watch/films/${encodeURIComponent(film.id)}`} data-tv-focus="">
          <span className="watchMedia watchMediaStory"><span className="watchTilePlay" aria-hidden="true"><i />Play</span></span>
          <strong className="watchTileTitle">{film.title}</strong>
          <small className="watchTileChannel">{film.channelName}</small>
        </Link>
      </li>)}
    </ul>
  </section>;
}

export function BrandChips({ chips, selected }: { chips: readonly WatchChip[]; selected: string | null }) {
  if (!chips.length) return null;
  return <nav className="watchChips" aria-label="Brands">
    <Link href="/watch" aria-current={!selected ? "page" : undefined} data-tv-focus="">All</Link>
    {chips.map(chip => <Link key={chip.slug} href={`/watch?channel=${encodeURIComponent(chip.slug)}`} aria-current={selected === chip.slug ? "page" : undefined} data-tv-focus="">{chip.name}</Link>)}
  </nav>;
}

/** Cross-brand channel index: one 16:9 tile per brand, each opening that brand only. */
export function ChannelIndex({ channels }: { channels: readonly WatchChannelTile[] }) {
  if (!channels.length) return null;
  return <section className="watchRow" aria-labelledby="watch-brands">
    <div className="watchRowHead"><h2 id="watch-brands">Brands</h2></div>
    <ul className="watchRail watchRailFilms">
      {channels.map(channel => <li key={channel.slug}>
        <Link className="watchTile" href={`/watch?channel=${encodeURIComponent(channel.slug)}`} data-tv-focus="">
          <span className="watchMedia watchMediaFilm"></span>
          <strong className="watchTileTitle">{channel.name}</strong>
        </Link>
      </li>)}
    </ul>
  </section>;
}

/** One brand's own rows, headed by the brand name: its films (16:9), then its Stories (9:16). */
export function BrandRows({ group, showHeading = true }: { group: BrandGroup; showHeading?: boolean }) {
  const base = `watch-brand-${group.slug.replace(/[^a-z0-9-]/gi, "")}`;
  return <section className="watchBrand" aria-labelledby={showHeading ? base : undefined}>
    {showHeading ? <h2 className="watchBrandName" id={base}>{group.name}</h2> : null}
    <FilmRow id={`${base}-films`} heading="Films" films={group.films} level={3} />
    <StoryRow id={`${base}-stories`} films={group.stories} moreHref={`/watch/short-form?channel=${encodeURIComponent(group.slug)}`} />
  </section>;
}
