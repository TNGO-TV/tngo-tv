import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";

export type TileKind = "film" | "story" | "flare";
export type WatchTile = { id: string; title: string; channelName: string; href: string; image: string; kind: TileKind; responsive?: boolean };

/** Foundations Tile, with reviewed content replacing Figma's size/title slots. */
export function Tile({ item, priority = false }: { item: WatchTile; priority?: boolean }) {
  const sizes = item.kind === "story" ? "(max-width: 767px) calc(100vw - 40px), (max-width: 1199px) 30vw, 20vw" : "(max-width: 767px) calc(100vw - 40px), (max-width: 1199px) 45vw, 33vw";
  return <Link prefetch={false} className={`wxTile wxTile-${item.kind}`} href={item.href} aria-label={`${item.title}, ${item.channelName}`} data-tv-focus="">
    <span className={`wxMedia wxMedia-${item.kind}`}>
      <span className={`wxBadge wxBadge-${item.kind === "flare" ? "image" : "video"}`} aria-hidden="true">{item.kind === "flare" ? "IMAGE" : "▶ VIDEO"}</span>
      <img src={item.image} srcSet={item.responsive ? [400, 800, 1280].map(width => `${item.image}&width=${width} ${width}w`).join(", ") : undefined}
        sizes={item.responsive ? sizes : undefined} alt="" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />
    </span>
    <strong className="wxTitle">{item.title}</strong><span className="wxMeta">{item.channelName}</span>
  </Link>;
}

export function filmTile(film: PublicWatchFilm): WatchTile | null {
  if (!film.thumbnailPath) return null;
  return { id: film.id, title: film.title, channelName: film.channelName, href: `/watch/films/${encodeURIComponent(film.id)}`,
    image: film.thumbnailPath, kind: film.shortForm ? "story" : "film", responsive: true };
}

export function Rail({ id, films = [], items, priority = false }: { id?: string; films?: PublicWatchFilm[]; items?: WatchTile[]; priority?: boolean }) {
  const tiles = items ?? films.map(filmTile).filter((item): item is WatchTile => item !== null);
  if (!tiles.length) return null;
  return <ul className={`wxRail wxRail-${tiles[0].kind}`} id={id}>
    {tiles.slice(0, 12).map((item, index) => <li key={item.id}><Tile item={item} priority={priority && index === 0} /></li>)}
  </ul>;
}

export function Section({ heading, more, children }: { heading: "Films" | "Stories" | "Flares"; more?: string; children: ReactNode }) {
  return <section className="wxSection" id={`watch-${heading.toLowerCase()}`} aria-label={heading}>
    <div className="wxHead"><h2>{heading}</h2>{more ? <Link prefetch={false} className="wxMore" href={more} aria-label={`More ${heading.toLowerCase()}`} data-tv-focus="">More</Link> : null}</div>
    {children}
  </section>;
}
