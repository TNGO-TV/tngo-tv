"use client";
import { useEffect, useState } from "react";
import {
  SPONSOR_READ_LABEL,
  sponsorReadAt,
  type SponsorRead,
} from "../../lib/domain/sponsor-reads";

/** Moves playback to the end of a read. */
function skipTo(media: HTMLVideoElement, timeMs: number) {
  media.currentTime = timeMs / 1000;
}

/**
 * A creator's marked sponsor reads, drawn over the player: each read is a "Sponsored" band on the
 * timeline, and while one plays it is labelled. Paid members may skip it; free viewers may not.
 */
export function TngoSponsorReads({
  media,
  reads,
  canSkip,
}: {
  media: HTMLVideoElement;
  reads: readonly SponsorRead[];
  canSkip: boolean;
}) {
  const [timeMs, setTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  useEffect(() => {
    const update = () => {
      setTimeMs(Math.round(media.currentTime * 1000));
      if (Number.isFinite(media.duration) && media.duration > 0)
        setDurationMs(Math.round(media.duration * 1000));
    };
    update();
    for (const name of ["timeupdate", "seeked", "durationchange", "loadedmetadata"])
      media.addEventListener(name, update);
    return () => {
      for (const name of ["timeupdate", "seeked", "durationchange", "loadedmetadata"])
        media.removeEventListener(name, update);
    };
  }, [media]);
  if (!reads.length) return null;
  const current = sponsorReadAt(reads, timeMs);
  return (
    <>
      {durationMs > 0 ? (
        <div className="tngoSponsorTimeline" aria-hidden="true">
          {reads.map((read) => (
            <span
              key={read.startMs}
              className="tngoSponsorBand"
              title={`${SPONSOR_READ_LABEL} · ${read.sponsor}`}
              style={{
                left: `${(read.startMs / durationMs) * 100}%`,
                width: `${((Math.min(read.endMs, durationMs) - read.startMs) / durationMs) * 100}%`,
              }}
            />
          ))}
        </div>
      ) : null}
      {current ? (
        <div className="tngoSponsorNow" role="status">
          <span>
            {SPONSOR_READ_LABEL} · {current.sponsor}
          </span>
          {canSkip ? (
            <button type="button" onClick={() => skipTo(media, current.endMs)}>
              Skip sponsor
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
