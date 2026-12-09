import { videoDuration } from "../../lib/domain/brand-presentation";

/** The play mark and running time on a film or Story card, so a video never reads as a photo. */
export function VideoBadge({ durationMs }: { durationMs?: number }) {
  const time = videoDuration(durationMs);
  return (
    <span className="channelVideoBadge">
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
        <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
      </svg>
      <span className="channelVideoBadgeText">{time ? `Video, ${time}` : "Video"}</span>
      {time ? <span aria-hidden="true">{time}</span> : null}
    </span>
  );
}
