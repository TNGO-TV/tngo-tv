import Image from "next/image";
import { FilmPlayer } from "../watch/film-player";
import type { HomeMediaRecord } from "../../lib/domain/home-editorial";
import { mediaPlaceholder, type MediaPlaceholderKind } from "../../lib/domain/media-placeholders";
import type { FigmaNodeIds } from "./figma-node";

type PlaceholderNodes = {
  media?: FigmaNodeIds;
  caption: FigmaNodeIds;
  chip?: FigmaNodeIds;
  chipText?: FigmaNodeIds;
};

/** Empty media slot at its Figma shape with its Figma label, shown to everyone (owner, 27 Oct). */
export function Placecard({
  kind = "image",
  className = "",
  figma,
}: {
  kind?: MediaPlaceholderKind;
  className?: string;
  figma?: PlaceholderNodes;
}) {
  const { aspect, label } = mediaPlaceholder(kind);
  return (
    <div
      className={`edMedia edPlacecard ${figma ? "hasFigmaNodes " : ""}${className}`.trim()}
      style={{ aspectRatio: aspect }}
      data-placecard="true"
      data-placeholder-kind={kind}
      aria-label={label}
      role="img"
      data-figma-phone={figma?.media?.[0]}
      data-figma-desktop={figma?.media?.[1]}
      data-figma-tv={figma?.media?.[2]}
    >
      {figma && (
        <>
          <span
            className="edPlacecardCaption"
            aria-hidden="true"
            data-figma-phone={figma.caption[0]}
            data-figma-desktop={figma.caption[1]}
            data-figma-tv={figma.caption[2]}
          >
            {label}
          </span>
          {figma.chip && (
            <span
              className="edPlacecardChip"
              aria-hidden="true"
              data-figma-phone={figma.chip[0]}
              data-figma-desktop={figma.chip[1]}
              data-figma-tv={figma.chip[2]}
            >
              <span
                className="edPlacecardChipLabel"
                data-placeholder-kind={kind}
                data-figma-phone={figma.chipText?.[0]}
                data-figma-desktop={figma.chipText?.[1]}
                data-figma-tv={figma.chipText?.[2]}
              />
            </span>
          )}
        </>
      )}
    </div>
  );
}

function PublishedMedia({ item, className = "" }: { item: HomeMediaRecord; className?: string }) {
  return (
    <div className={`edMedia ${className}`.trim()}>
      {item.playbackEndpoint ? (
        <FilmPlayer
          title={item.title || "Film"}
          endpoint={item.playbackEndpoint}
          poster={item.image || undefined}
          priorityPoster={item.slot === "hero"}
        />
      ) : (
        item.image && (
          <Image
            unoptimized
            priority={item.slot === "hero"}
            src={item.image}
            {...{ srcSet: `${item.image} 1x` }}
            alt={item.alt}
            width={item.width}
            height={item.height}
            loading={item.slot === "hero" ? "eager" : "lazy"}
            fetchPriority={item.slot === "hero" ? "high" : undefined}
          />
        )
      )}
    </div>
  );
}

/** Published media when present; otherwise a neutral placecard at the slot aspect. */
export function SlotMedia({
  item,
  kind = "image",
  className = "",
  figma,
}: {
  item?: HomeMediaRecord;
  kind?: MediaPlaceholderKind;
  className?: string;
  figma?: PlaceholderNodes;
}) {
  if (item && !item.muxPlaybackId) return <PublishedMedia item={item} className={className} />;
  return <Placecard kind={kind} className={className} figma={figma} />;
}

/** Empty text block: shows its Figma placeholder word ("Headline", "Label", "Title"). */
export function TextPlaceholder({
  as: Tag = "p",
  text,
  className = "",
  figma,
}: {
  as?: "h1" | "h2" | "h3" | "p" | "span";
  text: string;
  className?: string;
  figma?: FigmaNodeIds;
}) {
  return (
    <Tag
      className={`edTextPlaceholder ${className}`.trim()}
      data-placeholder="text"
      data-figma-phone={figma?.[0]}
      data-figma-desktop={figma?.[1]}
      data-figma-tv={figma?.[2]}
    >
      {text}
    </Tag>
  );
}

export const PLACECARD_COUNTS = {
  channels: 4,
  formats: 3,
  appBadges: 3,
  newsSide: 4,
  newsCategory: 3,
  newsCategories: 3,
  calendarEvents: 5,
  opportunities: 3,
  academy: 5,
} as const;
