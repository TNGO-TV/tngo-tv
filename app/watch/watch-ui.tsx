import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";

export type TileKind = "film" | "story" | "flare";
export type WatchTile = {
  id: string;
  title: string;
  channelName: string;
  href: string;
  image: string;
  kind: TileKind;
  responsive?: boolean;
  /** Width variants of the approved tile image. */
  srcSet?: string;
};

/** Desktop Figma 82:13101 / 82:13581 visible columns. CSS still collapses on tablet/phone. */
export const PLACECARD_COUNTS = { film: 3, story: 5, flare: 4 } as const;
export const PLACECARD_SIZE: Record<TileKind, string> = {
  film: "16:9 · 1920×1080",
  story: "9:16 · 1080×1920",
  flare: "4:5 · 1080×1350",
};
export const headingKind = { Films: "film", Stories: "story", Flares: "flare" } as const;

function thumbnailSrcSet(image: string) {
  const separator = image.includes("?") ? "&" : "?";
  return [400, 640, 800, 1280]
    .map((width) => `${image}${separator}width=${width} ${width}w`)
    .join(", ");
}

/** Foundations Tile, with reviewed content replacing Figma's size/title slots. */
export function Tile({ item, priority = false }: { item: WatchTile; priority?: boolean }) {
  const sizes =
    item.kind === "story"
      ? "(max-width: 767px) calc(100vw - 40px), (max-width: 1199px) 30vw, 20vw"
      : "(max-width: 767px) calc(100vw - 40px), (max-width: 1199px) 45vw, 33vw";
  return (
    <Link
      prefetch={false}
      className={`wxTile wxTile-${item.kind}`}
      href={item.href}
      aria-label={`${item.title}, ${item.channelName}`}
      data-tv-focus=""
    >
      <span className={`wxMedia wxMedia-${item.kind}`}>
        <span
          className={`wxBadge wxBadge-${item.kind === "flare" ? "image" : "video"}`}
          aria-hidden="true"
        >
          {item.kind === "flare" ? "IMAGE" : "▶ VIDEO"}
        </span>
        <img
          src={item.image}
          srcSet={
            item.srcSet ?? (item.responsive ? thumbnailSrcSet(item.image) : `${item.image} 1x`)
          }
          width={item.kind === "film" ? 1920 : 1080}
          height={item.kind === "film" ? 1080 : item.kind === "story" ? 1920 : 1350}
          sizes={item.responsive || item.srcSet ? sizes : undefined}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
        />
      </span>
      <strong className="wxTitle">{item.title}</strong>
      <span className="wxMeta">{item.channelName}</span>
    </Link>
  );
}

/** Grey Figma placecard — infrastructure placeholder, not brand media or invented copy. */
export function PlaceTile({ kind }: { kind: TileKind }) {
  return (
    <div className={`wxTile wxTile-${kind} wxTile-placecard`} data-placecard="true">
      <span className={`wxMedia wxMedia-${kind}`} data-placeholder-kind={kind}></span>
    </div>
  );
}

export function filmTile(film: PublicWatchFilm): WatchTile | null {
  if (!film.thumbnailPath) return null;
  return {
    id: film.id,
    title: film.title,
    channelName: film.channelName,
    href: `/watch/films/${encodeURIComponent(film.id)}`,
    image: film.thumbnailPath,
    srcSet: thumbnailSrcSet(film.thumbnailPath),
    kind: film.shortForm ? "story" : "film",
    responsive: true,
  };
}

export function Rail({
  id,
  films = [],
  items,
  kind,
  priority = false,
}: {
  id?: string;
  films?: PublicWatchFilm[];
  items?: WatchTile[];
  kind?: TileKind;
  priority?: boolean;
}) {
  const tiles = items ?? films.map(filmTile).filter((item): item is WatchTile => item !== null);
  const railKind = kind ?? tiles[0]?.kind ?? "film";
  if (!tiles.length) {
    return (
      <ul className={`wxRail wxRail-${railKind}`} id={id} data-placecards="true">
        {Array.from({ length: PLACECARD_COUNTS[railKind] }, (_, index) => (
          <li key={`placecard-${railKind}-${index}`}>
            <PlaceTile kind={railKind} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className={`wxRail wxRail-${railKind}`} id={id}>
      {tiles.slice(0, 12).map((item, index) => (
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
  children,
}: {
  heading: "Films" | "Stories" | "Flares" | "Continue watching";
  more?: string;
  children: ReactNode;
}) {
  return (
    <section
      className="wxSection"
      id={`watch-${heading.toLowerCase().replaceAll(" ", "-")}`}
      aria-label={heading}
    >
      <div className="wxHead">
        <h2>{heading}</h2>
        {more ? (
          <Link
            prefetch={false}
            className="wxMore"
            href={more}
            aria-label={`More ${heading.toLowerCase().replaceAll(" ", "-")}`}
            data-tv-focus=""
          >
            More
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
