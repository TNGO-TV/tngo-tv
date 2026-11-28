import { PublicImage } from "../editorial/public-image";
import type { ReactNode } from "react";

/**
 * Shared Creator rows. Real published items render; an empty row shows its Figma placeholders
 * with their labels (owner, 27 Oct: nothing is hidden when empty; placeholders are part of the design).
 */
export type CreatorTileKind = "film" | "story" | "flare";
export type CreatorTileItem = {
  id: string;
  title: string;
  href: string;
  image: string | null;
  alt?: string;
};

export const CREATOR_PLACEHOLDER_COUNTS: Record<CreatorTileKind, number> = {
  film: 4,
  story: 6,
  flare: 5,
};

export function CreatorRow({
  id,
  title,
  children,
  panel = false,
}: {
  id: string;
  title: string;
  children: ReactNode;
  panel?: boolean;
  empty?: boolean;
}) {
  return (
    <section
      className={panel ? "creatorShelf creatorShelf--panel" : "creatorShelf"}
      id={id}
      aria-labelledby={`${id}-title`}
    >
      <h2 className="creatorShelfTitle creatorSrOnly" id={`${id}-title`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Hero slot: real artwork when present, otherwise its labeled placeholder. */
export function CreatorHero({
  id,
  title,
  image = null,
  alt = "",
  children,
}: {
  id: string;
  title: string;
  image?: string | null;
  alt?: string;
  children?: ReactNode;
}) {
  return (
    <section className="creatorHero" aria-labelledby={id}>
      {image ? (
        <div className="creatorHeroMedia" data-slot="creator_hero">
          <PublicImage
            src={image}
            srcSet={`${image} 1x`}
            width={2560}
            height={1440}
            fetchPriority="high"
            alt={alt}
          />
        </div>
      ) : (
        <div
          className="creatorHeroMedia"
          data-slot="creator_hero"
          data-placeholder-kind="banner"
        ></div>
      )}
      <h1 className="creatorSrOnly" id={id}>
        {title}
      </h1>
      {children ? <div className="creatorHeroCopy">{children}</div> : null}
    </section>
  );
}

/** Empty row: Figma-shaped tiles with their labels. */
export function CreatorPlaceholderTiles({
  kind,
  count = CREATOR_PLACEHOLDER_COUNTS[kind],
}: {
  kind: CreatorTileKind;
  count?: number;
}) {
  return (
    <ul className={`creatorTiles creatorTiles--${kind}`} data-row-placeholders="true">
      {Array.from({ length: count }, (_, index) => (
        <li className="creatorTile" key={`placeholder-${index}`}>
          <span className="creatorTileArt" data-slot={kind} data-placeholder-kind={kind}></span>
        </li>
      ))}
    </ul>
  );
}

export function CreatorTiles({ kind, items }: { kind: CreatorTileKind; items: CreatorTileItem[] }) {
  if (!items.length) return <CreatorPlaceholderTiles kind={kind} />;
  return (
    <ul className={`creatorTiles creatorTiles--${kind}`}>
      {items.map((item) => (
        <li className="creatorTile" key={item.id}>
          <a href={item.href}>
            <span className="creatorTileArt" data-slot={kind}>
              {item.image ? (
                <PublicImage
                  src={item.image}
                  srcSet={`${item.image} 1x`}
                  width={kind === "film" ? 1920 : 1080}
                  height={kind === "film" ? 1080 : kind === "story" ? 1920 : 1350}
                  alt={item.alt ?? ""}
                  loading="lazy"
                />
              ) : null}
            </span>
            <span className="creatorTileTitle">{item.title}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
