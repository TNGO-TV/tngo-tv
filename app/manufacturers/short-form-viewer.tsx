"use client";

import { useEffect, useRef, useState } from "react";
import { TngoPlayer } from "../player/tngo-player";
import "./short-form.css";

type QueueItem = {
  id: string;
  title: string;
  shortForm?: boolean;
  playbackStatus: string;
  watchPagePath?: string | null;
};
type Props = {
  id: string;
  title: string;
  channelSlug: string;
  channelName: string;
  poster?: string;
  playbackEndpoint?: string;
  captionsEndpoint?: string;
  catalogueEndpoint?: string;
  channelPath?: string;
};

export function ShortFormViewer({
  id,
  title,
  channelSlug,
  channelName,
  poster,
  playbackEndpoint,
  captionsEndpoint,
  catalogueEndpoint,
  channelPath,
}: Props) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      catalogueEndpoint ?? `/api/v1/channels/${encodeURIComponent(channelSlug)}/official-media`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as { items?: QueueItem[] };
        if (!controller.signal.aborted && Array.isArray(data.items)) {
          setQueue([
            ...new Map(
              data.items
                .filter(
                  (item) => item.shortForm && item.playbackStatus === "ready" && item.watchPagePath,
                )
                .map((item) => [item.id, item]),
            ).values(),
          ]);
        }
      })
      .catch(() => {
        /* The current video remains usable when discovery is unavailable. */
      });
    return () => controller.abort();
  }, [channelSlug, catalogueEndpoint]);
  const index = queue.findIndex((item) => item.id === id);
  const previous = index > 0 ? queue[index - 1] : undefined;
  const next = index >= 0 ? queue[index + 1] : undefined;
  function navigate(item?: QueueItem) {
    // A document navigation rechecks publication and disposes the previous player.
    if (item?.watchPagePath) window.location.assign(item.watchPagePath);
  }
  return (
    <section
      className="shortFormViewer"
      aria-label={`Watch ${title}`}
      onKeyDown={(event) => {
        // Arrow keys inside the player's controls retain their seek/volume behaviour.
        if ((event.target as HTMLElement).closest(".tngoPlayer, input, select, textarea")) return;
        if (event.key === "ArrowDown" && next) {
          event.preventDefault();
          navigate(next);
        }
        if (event.key === "ArrowUp" && previous) {
          event.preventDefault();
          navigate(previous);
        }
      }}
    >
      <div
        className="shortFormStage"
        onTouchStart={(event) => {
          const point = event.touches[0];
          const bounds = event.currentTarget.getBoundingClientRect();
          // Leave the bottom native control strip to playback and seeking gestures.
          touch.current =
            event.touches.length === 1 && point.clientY < bounds.bottom - 64
              ? { x: point.clientX, y: point.clientY }
              : null;
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start || event.changedTouches.length !== 1) return;
          const end = event.changedTouches[0],
            dy = end.clientY - start.y,
            dx = end.clientX - start.x;
          if (Math.abs(dy) >= 70 && Math.abs(dy) > Math.abs(dx) * 1.5)
            navigate(dy < 0 ? next : previous);
        }}
        onTouchCancel={() => {
          touch.current = null;
        }}
      >
        <TngoPlayer
          key={id}
          mode="film"
          title={title}
          poster={poster}
          className="shortFormPlayer"
          endpoint={
            playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(id)}/playback`
          }
          captionsEndpoint={captionsEndpoint}
        />
      </div>
      <nav className="shortFormNavigation" aria-label="Short-form video navigation">
        <p>{index >= 0 ? `${index + 1} of ${queue.length}` : channelName}</p>
        <div>
          {previous ? (
            <a href={previous.watchPagePath!} aria-label={`Previous video: ${previous.title}`}>
              ↑ Previous
            </a>
          ) : (
            <span aria-disabled="true">↑ Previous</span>
          )}
          {next ? (
            <a href={next.watchPagePath!} aria-label={`Next video: ${next.title}`}>
              Next ↓
            </a>
          ) : (
            <span aria-disabled="true">Next ↓</span>
          )}
        </div>
        {queue.length > 1 && (
          <p>
            Swipe up or down on the video, or use these links. When a link is focused, ↑ and ↓ also
            move between videos.
          </p>
        )}
        <a href="/watch/short-form">Explore short-form videos across brands →</a>
        <a href={channelPath ?? `/brands/${encodeURIComponent(channelSlug)}/library`}>
          All videos from {channelName} →
        </a>
      </nav>
    </section>
  );
}
