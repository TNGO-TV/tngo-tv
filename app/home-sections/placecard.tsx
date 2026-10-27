import type { HomeMediaRecord } from "../../lib/domain/home-editorial";
import { FilmPlayer } from "../watch/film-player";

/** Neutral empty media tile matching Figma structure counts and aspects. */
export function Placecard({
  aspect = "16 / 9",
  className = "",
  label,
}: {
  aspect?: string;
  className?: string;
  label?: string;
}) {
  return (
    <div
      className={`edMedia edPlacecard ${className}`.trim()}
      style={{ aspectRatio: aspect }}
      data-placecard="true"
      aria-hidden="true"
    >
      {label ? <span className="edPlacecardLabel">{label}</span> : null}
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
  aspect = "16 / 9",
  className = "",
  label,
}: {
  item?: HomeMediaRecord;
  aspect?: string;
  className?: string;
  label?: string;
}) {
  if (item) return <PublishedMedia item={item} className={className} />;
  return <Placecard aspect={aspect} className={className} label={label} />;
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
