import Link from "next/link";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";

/*
 * Layout-only Watch blocks (owner: build the infrastructure first, copy later). Media slots are
 * plain, correctly sized tiles; titles and brand names render as grey placeholder bars with the
 * real name kept only as the accessible label. Visible words: Films, Stories, All, Play.
 */
export type WatchChip = { slug: string; name: string };
export type BrandGroup = { slug: string; name: string; films: PublicWatchFilm[]; stories: PublicWatchFilm[] };

/** Group films and Stories by brand so one brand's content never sits under another brand. */
export function groupByBrand(channels: readonly WatchChip[], films: readonly PublicWatchFilm[], stories: readonly PublicWatchFilm[], firstSlug?: string | null): BrandGroup[] {
  const ordered = firstSlug ? [...channels.filter(c => c.slug === firstSlug), ...channels.filter(c => c.slug !== firstSlug)] : [...channels];
  return ordered.map(channel => ({
    slug: channel.slug, name: channel.name,
    films: films.filter(film => film.channelSlug === channel.slug),
    stories: stories.filter(story => story.channelSlug === channel.slug),
  })).filter(group => group.films.length || group.stories.length);
}

/** Grey placeholder bars standing in for text (two-line title area, then a short channel bar). */
export function TitleBars({ lines = 2, sub = true, size = "tile" }: { lines?: 1 | 2; sub?: boolean; size?: "tile" | "hero" }) {
  return <span className={`watchBars watchBars-${size}`} aria-hidden="true">
    <i className="watchBar watchBarTitle" />{lines === 2 ? <i className="watchBar watchBarTitle watchBarShort" /> : null}
    {sub ? <i className="watchBar watchBarSub" /> : null}
  </span>;
}

function Tile({ film, kind }: { film: PublicWatchFilm; kind: "film" | "story" }) {
  return <li>
    <Link className="watchTile" href={`/watch/films/${encodeURIComponent(film.id)}`} aria-label={`${film.title}, ${film.channelName}`} data-tv-focus="">
      <span className={`watchMedia ${kind === "film" ? "watchMediaFilm" : "watchMediaStory"}`}><span className="watchTilePlay" aria-hidden="true"><i />Play</span></span>
      <TitleBars />
    </Link>
  </li>;
}

export function FilmRow({ id, films, moreHref }: { id: string; films: readonly PublicWatchFilm[]; moreHref?: string }) {
  if (!films.length) return null;
  return <section className="watchRow" aria-labelledby={id}>
    <div className="watchRowHead"><h3 id={id}>Films</h3>{moreHref ? <Link className="watchRowMore" href={moreHref} data-tv-focus="">All</Link> : null}</div>
    <ul className="watchRail watchRailFilms">{films.map(film => <Tile key={film.id} film={film} kind="film" />)}</ul>
  </section>;
}

export function StoryRow({ id, films, moreHref }: { id: string; films: readonly PublicWatchFilm[]; moreHref: string }) {
  if (!films.length) return null;
  return <section className="watchRow" aria-labelledby={id}>
    <div className="watchRowHead"><h3 id={id}>Stories</h3><Link className="watchRowMore" href={moreHref} data-tv-focus="">All</Link></div>
    <ul className="watchRail watchRailStories">{films.map(film => <Tile key={film.id} film={film} kind="story" />)}</ul>
  </section>;
}

/** Brand filter chips: "All", then one bar-chip per brand (name is the accessible label only). */
export function BrandChips({ chips, selected }: { chips: readonly WatchChip[]; selected: string | null }) {
  if (!chips.length) return null;
  return <nav className="watchChips" aria-label="Brands">
    <Link href="/watch" aria-current={!selected ? "page" : undefined} data-tv-focus="">All</Link>
    {chips.map(chip => <Link key={chip.slug} className="watchChipBar" href={`/watch?channel=${encodeURIComponent(chip.slug)}`} aria-label={chip.name} aria-current={selected === chip.slug ? "page" : undefined} data-tv-focus=""><i aria-hidden="true" /></Link>)}
  </nav>;
}

/** One brand's own block: brand mark slot + name bar, its Films (16:9), then its Stories (9:16). */
export function BrandRows({ group }: { group: BrandGroup }) {
  const base = `watch-brand-${group.slug.replace(/[^a-z0-9-]/gi, "")}`;
  return <section className="watchBrand" aria-label={group.name}>
    <Link className="watchBrandHead" href={`/watch?channel=${encodeURIComponent(group.slug)}`} aria-label={group.name} data-tv-focus=""><span className="watchBrandMark" aria-hidden="true" /><TitleBars lines={1} sub={false} /></Link>
    <FilmRow id={`${base}-films`} films={group.films} />
    <StoryRow id={`${base}-stories`} films={group.stories} moreHref={`/watch/short-form?channel=${encodeURIComponent(group.slug)}`} />
  </section>;
}
