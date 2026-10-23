import type { ReactNode } from "react";

/**
 * Shared Creator rows. Only real published items render; an empty row renders nothing
 * (owner rule, 19 Oct: no placeholder tiles, no made-up artwork).
 */
export type CreatorTileKind = "film" | "story" | "flare";
export type CreatorTileItem = { id: string; title: string; href: string; image: string | null; alt?: string };

export const CREATOR_PLACEHOLDER_COUNTS: Record<CreatorTileKind, number> = { film: 4, story: 6, flare: 5 };

export function CreatorRow({ id, title, children, panel = false, empty = false }: { id: string; title: string; children: ReactNode; panel?: boolean; empty?: boolean }) {
  if (empty) return null;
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
      {image ? <div className="creatorHeroMedia" data-slot="creator_hero"><img src={image} alt={alt} /></div> : null}
      <h1 className="creatorSrOnly" id={id}>{title}</h1>
      {children ? <div className="creatorHeroCopy">{children}</div> : null}
    </section>
  );
}

/** Empty rows show nothing (owner rule). Kept so existing call sites compile. */
export function CreatorPlaceholderTiles(_: { kind: CreatorTileKind; count?: number }) {
  return null;
}

export function CreatorTiles({ kind, items }: { kind: CreatorTileKind; items: CreatorTileItem[] }) {
  if (!items.length) return null;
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
