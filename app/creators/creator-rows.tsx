import type { ReactNode } from "react";

/**
 * Shared Creator rows. Real published items render as tiles; an empty row renders neutral
 * placeholder tiles at the media standard (hero 16:9, films 16:9, Stories 9:16, Flares 4:5).
 * Placeholders carry data-slot so real media can replace them without layout changes.
 */
export type CreatorTileKind = "channel" | "film" | "story" | "flare";
export type CreatorTileItem = { id: string; title: string; href: string; image: string | null; alt?: string };

export const CREATOR_PLACEHOLDER_COUNTS: Record<CreatorTileKind, number> = { channel: 6, film: 4, story: 6, flare: 5 };

export function CreatorRow({ id, title, children, panel = false }: { id: string; title: string; children: ReactNode; panel?: boolean }) {
  return (
    <section className={panel ? "creatorShelf creatorShelf--panel" : "creatorShelf"} id={id} aria-labelledby={`${id}-title`}>
      <h2 className="creatorShelfTitle creatorSrOnly" id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

/** 16:9 hero slot: real artwork when present, otherwise a neutral placeholder fill. */
export function CreatorHero({ id, title, image = null, alt = "", children }: { id: string; title: string; image?: string | null; alt?: string; children?: ReactNode }) {
  return (
    <section className="creatorHero" aria-labelledby={id}>
      <div className="creatorHeroMedia" data-slot="creator_hero" data-placeholder={image ? undefined : "true"} aria-hidden={image ? undefined : "true"}>
        {image ? <img src={image} alt={alt} /> : null}
      </div>
      <h1 className="creatorSrOnly" id={id}>{title}</h1>
      {children ? <div className="creatorHeroCopy">{children}</div> : null}
    </section>
  );
}

export function CreatorPlaceholderTiles({ kind, count = CREATOR_PLACEHOLDER_COUNTS[kind] }: { kind: CreatorTileKind; count?: number }) {
  return (
    <ul className={`creatorTiles creatorTiles--${kind}`} data-placeholder="true" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <li className="creatorTile creatorTile--placeholder" key={index}>
          <span className="creatorTileArt" data-slot={kind} />
        </li>
      ))}
    </ul>
  );
}

export function CreatorTiles({ kind, items }: { kind: CreatorTileKind; items: CreatorTileItem[] }) {
  if (!items.length) return <CreatorPlaceholderTiles kind={kind} />;
  return (
    <ul className={`creatorTiles creatorTiles--${kind}`}>
      {items.map(item => (
        <li className="creatorTile" key={item.id}>
          <a href={item.href}>
            <span className="creatorTileArt" data-slot={kind}>{item.image ? <img src={item.image} alt={item.alt ?? ""} loading="lazy" /> : null}</span>
            <span className="creatorTileTitle">{item.title}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
