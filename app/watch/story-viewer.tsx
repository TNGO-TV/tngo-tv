"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { PublicWatchFilm } from "../../lib/server/public-watch-film";
import { FilmPlayer } from "./film-player";
import { Glyph } from "../ui/glyph";

export function StoryViewer({ film }: { film: PublicWatchFilm }) {
  const [queue, setQueue] = useState<{ id: string; watchPagePath: string }[]>([]);
  const returnToHistory = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    try {
      const referrer = document.referrer ? new URL(document.referrer) : null;
      returnToHistory.current =
        referrer?.origin === window.location.origin
          ? referrer.pathname.startsWith("/watch/films/")
            ? sessionStorage.getItem("tngo-story-return") === "history"
            : true
          : false;
      sessionStorage.setItem("tngo-story-return", returnToHistory.current ? "history" : "watch");
    } catch {
      returnToHistory.current = false;
    }
    const controller = new AbortController();
    void fetch(`/api/v1/short-form-videos?channel=${encodeURIComponent(film.channelSlug)}`, {
      signal: controller.signal,
    })
      .then((response) =>
        response.ok
          ? (response.json() as Promise<{ items?: { id: string; watchPagePath: string }[] }>)
          : null,
      )
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data?.items)) setQueue(data!.items!);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [film.channelSlug]);
  const index = queue.findIndex((item) => item.id === film.id);
  const previous = index > 0 ? queue[index - 1] : undefined;
  const next = index >= 0 ? queue[index + 1] : undefined;
  const go = (item?: { id: string }) => {
    if (item) window.location.replace(`/watch/films/${encodeURIComponent(item.id)}`);
  };
  const close = () => {
    if (returnToHistory.current && window.history.length > 1) window.history.back();
    else window.location.assign("/social/stories");
  };
  return (
    <section
      className="wxStory"
      aria-label={film.title}
      onKeyDown={(event) => {
        if (event.defaultPrevented || (event.target as HTMLElement).closest("input,video")) return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          go(next);
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          go(previous);
        }
        if (["Escape", "GoBack", "BrowserBack"].includes(event.key)) {
          event.preventDefault();
          close();
        }
      }}
      onTouchStart={(event) => {
        const point = event.touches[0];
        touch.current =
          event.touches.length === 1 && !(event.target as HTMLElement).closest("button,input,a")
            ? { x: point.clientX, y: point.clientY }
            : null;
      }}
      onTouchEnd={(event) => {
        const start = touch.current;
        touch.current = null;
        if (!start || event.changedTouches.length !== 1) return;
        const end = event.changedTouches[0],
          dy = end.clientY - start.y;
        if (Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(end.clientX - start.x) * 1.5)
          go(dy < 0 ? next : previous);
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
    >
      <div className="wxStoryTapZones" aria-hidden="true">
        <button
          tabIndex={-1}
          aria-label="Previous Story"
          disabled={!previous}
          onClick={() => go(previous)}
        />
        <button tabIndex={-1} aria-label="Next Story" disabled={!next} onClick={() => go(next)} />
      </div>
      <FilmPlayer
        key={film.id}
        title={film.title}
        className="wxPlayer-story"
        poster={film.thumbnailPath}
        captionsEndpoint={film.captionsEndpoint}
        endpoint={
          film.playbackEndpoint ??
          `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`
        }
      />
      <Link
        prefetch={false}
        className="wxStoryClose"
        href="/social/stories"
        aria-label="Close Story"
        onClick={(event) => {
          event.preventDefault();
          close();
        }}
        data-tv-focus=""
      >
        ×
      </Link>
      {previous ? (
        <button
          className="wxStoryPrevious"
          onClick={() => go(previous)}
          aria-label="Previous Story"
          data-tv-focus=""
        >
          <Glyph name="up" />
        </button>
      ) : null}
      {next ? (
        <button
          className="wxStoryNext"
          onClick={() => go(next)}
          aria-label="Next Story"
          data-tv-focus=""
        >
          <Glyph name="down" />
        </button>
      ) : null}
    </section>
  );
}
