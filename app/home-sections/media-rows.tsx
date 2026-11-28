import { PublicImage } from "../editorial/public-image";
import type { HomeTile, HomeTileKind } from "../../lib/domain/home-media";

/** One Netflix-style row. Every slot keeps its exact ratio; empty slots are plain panels. */
export function MediaRow({
  id,
  title,
  kind,
  tiles,
  slots,
}: {
  id: string;
  title: string;
  kind: Exclude<HomeTileKind, "brand">;
  tiles: HomeTile[];
  slots: number;
}) {
  const list: Array<HomeTile | null> = Array.from(
    { length: Math.max(slots, tiles.length) },
    (_, index) => tiles[index] ?? null,
  );
  return (
    <section className={`homeRow homeRow-${kind}`} id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="homeRowTitle">
        {title}
      </h2>
      <ul className="homeRowTiles">
        {list.map((tile, index) => (
          <li
            key={tile?.id ?? `empty-${index}`}
            className={`homeTile homeTile-${kind}${tile ? "" : " isEmpty"}`}
            aria-hidden={tile ? undefined : true}
          >
            {tile ? <MediaTile tile={tile} kind={kind} /> : <span className="homeTileMedia" />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MediaTile({ tile, kind }: { tile: HomeTile; kind: string }) {
  const body = (
    <>
      <span className="homeTileMedia">
        {tile.image && (
          <PublicImage
            src={tile.image}
            srcSet={`${tile.image} 1x`}
            width={kind === "film" ? 1920 : 1080}
            height={kind === "film" ? 1080 : kind === "story" ? 1920 : 1350}
            alt=""
            loading="lazy"
            decoding="async"
          />
        )}
      </span>
      <span className="homeTileTitle">{tile.title}</span>
      {tile.brand && <span className="homeTileMeta">{tile.brand}</span>}
    </>
  );
  return tile.href ? (
    <a href={tile.href} data-kind={kind}>
      {body}
    </a>
  ) : (
    <div data-kind={kind}>{body}</div>
  );
}
