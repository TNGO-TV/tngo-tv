import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";

/** Watch is films only: every tile is a 16:9 film. Flares and Stories live in Social. */
export type WatchTile = {
  id: string;
  title: string;
  channelName: string;
  href: string;
  image: string;
  /** Width variants of the approved tile image. */
  srcSet?: string;
  durationMs?: number;
};

function thumbnailSrcSet(image: string) {
  const separator = image.includes("?") ? "&" : "?";
  return [400, 640, 800, 1280]
    .map((width) => `${image}${separator}width=${width} ${width}w`)
    .join(", ");
}

/** Running time as a streaming service shows it: "1 h 4 min", "12 min", "45 s". */
export function runningTime(durationMs?: number) {
  if (!durationMs || durationMs < 1000) return "";
  const seconds = Math.round(durationMs / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** One film: its 16:9 still, title and channel. */
export function Tile({ item, priority = false }: { item: WatchTile; priority?: boolean }) {
  const time = runningTime(item.durationMs);
  return (
    <Link
      prefetch={false}
      className="wxTile"
      href={item.href}
      aria-label={`${item.title}, ${item.channelName}`}
      data-tv-focus=""
    >
      <span className="wxMedia">
        <img
          src={item.image}
          srcSet={item.srcSet ?? `${item.image} 1x`}
          width={1920}
          height={1080}
          sizes="(max-width: 767px) 78vw, (max-width: 1199px) 42vw, 24vw"
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
        />
        <span className="wxPlayGlyph" aria-hidden="true" />
        {time ? <span className="wxTime">{time}</span> : null}
      </span>
      <strong className="wxTitle">{item.title}</strong>
      <span className="wxMeta">{item.channelName}</span>
    </Link>
  );
}

/** Long-form 16:9 films only; a short-form (9:16) clip is a Story and belongs to Social. */
export function filmTile(film: PublicWatchFilm): WatchTile | null {
  if (!film.thumbnailPath || film.shortForm) return null;
  return {
    id: film.id,
    title: film.title,
    channelName: film.channelName,
    href: `/watch/films/${encodeURIComponent(film.id)}`,
    image: film.thumbnailPath,
    srcSet: thumbnailSrcSet(film.thumbnailPath),
    durationMs: film.durationMs,
  };
}

export function Rail({
  id,
  films = [],
  items,
  priority = false,
  empty,
}: {
  id?: string;
  films?: PublicWatchFilm[];
  items?: WatchTile[];
  priority?: boolean;
  /** Said in place of the row when it has nothing yet. */
  empty: string;
}) {
  const tiles = items ?? films.map(filmTile).filter((item): item is WatchTile => item !== null);
  if (!tiles.length) return <p className="tv-empty">{empty}</p>;
  return (
    <ul className="wxRail" id={id}>
      {tiles.slice(0, 24).map((item, index) => (
        <li key={item.id}>
          <Tile item={item} priority={priority && index === 0} />
        </li>
      ))}
    </ul>
  );
}

export function Section({
  heading,
  more,
  moreLabel,
  id,
  children,
}: {
  heading: string;
  more?: string;
  /** Read out for the "See all" link, e.g. "All films from POF USA". */
  moreLabel?: string;
  id?: string;
  children: ReactNode;
}) {
  const slug = id ?? heading.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  return (
    <section className="wxSection" id={`watch-${slug}`} aria-label={heading}>
      <div className="wxHead">
        <h2>{heading}</h2>
        {more ? (
          <Link
            prefetch={false}
            className="wxMore"
            href={more}
            aria-label={moreLabel ?? `See all: ${heading}`}
            data-tv-focus=""
          >
            See all
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
