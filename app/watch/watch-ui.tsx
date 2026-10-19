import Link from "next/link";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";

/**
 * Watch layout blocks (brief: Figma "06 Watch & Player"). Layout only: titles, brand names and
 * marks are neutral placeholder slots; real names travel only as accessible labels.
 * Sizes: films 16:9, Stories 9:16, Flares 4:5; media always fill the tile (no letterbox).
 */
export type TileKind = "film" | "story" | "flare";
export type BrandChip = { slug: string; name: string };
export type BrandGroup = { slug: string; name: string; films: PublicWatchFilm[]; stories: PublicWatchFilm[] };

/** Two-line title area (title line + short second line); one line for compact heads. */
export function Bars({ lines = 2, size = "tile" }: { lines?: 1 | 2; size?: "tile" | "head" | "hero" }) {
  return <span className={`wxBars wxBars-${size}`} aria-hidden="true">
    {size === "hero" ? <i className="wxBar wxBarKicker" /> : null}
    <i className="wxBar wxBarMain" />
    {lines === 2 ? <i className="wxBar wxBarSecond" /> : null}
  </span>;
}

export function PlayPill() {
  return <span className="wxPlay" aria-hidden="true"><i />Play</span>;
}

export function Tile({ kind, href, label }: { kind: TileKind; href: string; label: string }) {
  return <Link className={`wxTile wxTile-${kind}`} href={href} aria-label={label} data-tv-focus="">
    <span className={`wxMedia wxMedia-${kind}`}><PlayPill /></span>
    <Bars />
  </Link>;
}

function Chevron({ href, label }: { href: string; label: string }) {
  return <Link className="wxMore" href={href} aria-label={label} data-tv-focus="">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
  </Link>;
}

const filmHref = (film: PublicWatchFilm) => `/watch/films/${encodeURIComponent(film.id)}`;
const tileLabel = (film: PublicWatchFilm) => `${film.title}, ${film.channelName}`;

/** A horizontal rail of tiles. Films and Stories may share a rail; each keeps its own size. */
export function Rail({ id, films, stories = [] }: { id?: string; films: PublicWatchFilm[]; stories?: PublicWatchFilm[] }) {
  if (!films.length && !stories.length) return null;
  return <ul className="wxRail" id={id}>
    {films.map(film => <li key={film.id}><Tile kind="film" href={filmHref(film)} label={tileLabel(film)} /></li>)}
    {stories.map(story => <li key={story.id}><Tile kind="story" href={filmHref(story)} label={tileLabel(story)} /></li>)}
  </ul>;
}

/** One-word section heading ("Films", "Stories") with an icon-only more link. */
export function Section({ heading, more, children }: { heading: "Films" | "Stories"; more?: string; children: React.ReactNode }) {
  return <section className="wxSection" aria-label={heading}>
    <div className="wxHead"><h2>{heading}</h2>{more ? <Chevron href={more} label={heading} /> : null}</div>
    {children}
  </section>;
}

/** A brand block: mark slot + name bar, then only that brand's films and Stories. */
export function BrandBlock({ group }: { group: BrandGroup }) {
  const href = `/watch?channel=${encodeURIComponent(group.slug)}`;
  return <section className="wxBrand" aria-label={group.name}>
    <div className="wxHead">
      <Link className="wxBrandHead" href={href} aria-label={group.name} data-tv-focus=""><span className="wxMark" aria-hidden="true" /><Bars lines={1} size="head" /></Link>
      <Chevron href={href} label={group.name} />
    </div>
    <Rail films={group.films} stories={group.stories} />
  </section>;
}

/** Brand filter: "All" plus one placeholder chip per brand (name as label). */
export function Chips({ chips, selected }: { chips: BrandChip[]; selected: string | null }) {
  return <nav className="wxChips" aria-label="Brands">
    <Link href="/watch" aria-current={selected ? undefined : "page"} data-tv-focus="">All</Link>
    {chips.map(chip => <Link key={chip.slug} className="wxChipBar" href={`/watch?channel=${encodeURIComponent(chip.slug)}`} aria-label={chip.name}
      aria-current={chip.slug === selected ? "page" : undefined} data-tv-focus=""><i aria-hidden="true" /></Link>)}
  </nav>;
}

/** Groups films and Stories per brand (catalogue order, first brand first). Brands never mix. */
export function groupByBrand(channels: BrandChip[], films: PublicWatchFilm[], stories: PublicWatchFilm[], firstSlug?: string | null): BrandGroup[] {
  const order = [...channels];
  for (const item of [...films, ...stories]) if (!order.some(channel => channel.slug === item.channelSlug)) order.push({ slug: item.channelSlug, name: item.channelName });
  if (firstSlug) order.sort((a, b) => Number(b.slug === firstSlug) - Number(a.slug === firstSlug));
  return order.map(channel => ({
    slug: channel.slug, name: channel.name,
    films: films.filter(film => film.channelSlug === channel.slug),
    stories: stories.filter(story => story.channelSlug === channel.slug),
  })).filter(group => group.films.length || group.stories.length);
}
