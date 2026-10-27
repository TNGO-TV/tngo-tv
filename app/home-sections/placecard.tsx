import type { HomeMediaRecord } from "../../lib/domain/home-editorial";
import { FilmPlayer } from "../watch/film-player";
import { mediaPlaceholder, type MediaPlaceholderKind } from "../../lib/domain/media-placeholders";

/** Empty media slot at its Figma shape with its Figma label, shown to everyone (owner, 27 Oct). */
export function Placecard({
  kind = "image",
  className = "",
}: {
  kind?: MediaPlaceholderKind;
  className?: string;
}) {
  const { aspect, label } = mediaPlaceholder(kind);
  return (
    <div
      className={`edMedia edPlacecard ${className}`.trim()}
      style={{ aspectRatio: aspect }}
      data-placecard="true"
      data-placeholder-kind={kind}
      aria-label={label}
      role="img"
    >
    </div>
  );
}

function PublishedMedia({
  item,
  className = "",
}: {
  item: HomeMediaRecord;
  className?: string;
}) {
  return (
    <div className={`edMedia ${className}`.trim()}>
      {item.muxPlaybackId ? (
        <FilmPlayer
          title={item.title || "TNGO"}
          src={`https://stream.mux.com/${item.muxPlaybackId}.m3u8`}
          poster={item.image || undefined}
        />
      ) : (
        item.image && (
          <img
            src={item.image}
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
}: {
  item?: HomeMediaRecord;
  kind?: MediaPlaceholderKind;
  className?: string;
}) {
  if (item) return <PublishedMedia item={item} className={className} />;
  return <Placecard kind={kind} className={className} />;
}

/** Empty text block: shows its Figma placeholder word ("Headline", "Label", "Title"). */
export function TextPlaceholder({ as: Tag = "p", text, className = "" }: { as?: "h1" | "h2" | "h3" | "p" | "span"; text: string; className?: string }) {
  return <Tag className={`edTextPlaceholder ${className}`.trim()} data-placeholder="text">{text}</Tag>;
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
