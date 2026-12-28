"use client";
import { useEffect } from "react";
import { HEARTBEAT_SECONDS } from "../../lib/domain/tngo-player";

function sessionId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Watch-time heartbeats to TNGO's own authenticated backend. While media plays, the hook adds up
 * real time spent playing (not seeking or buffering) and sends it with the position every
 * HEARTBEAT_SECONDS, on pause, at the end and when the page is hidden. The server credits no more
 * than its own clock allows, so these reports are verified there. With `resume`, the saved
 * position is restored before playback starts. Mux Data is never used for watch time.
 */
export function useWatchHeartbeat(
  endpoint: string | undefined,
  media: HTMLVideoElement | null,
  { resume, live }: { resume: boolean; live: boolean },
) {
  useEffect(() => {
    if (!endpoint || !media) return;
    const abort = new AbortController();
    const session = sessionId();
    let watchedMs = 0;
    let lastTick = 0;
    let lastSent = 0;
    let opened = false;

    if (resume && !live)
      void fetch(endpoint, { cache: "no-store", credentials: "same-origin", signal: abort.signal })
        .then(async (response) => {
          if (!response.ok) return;
          const saved = (await response.json()) as { positionMs?: unknown };
          const position = Number(saved.positionMs);
          if (abort.signal.aborted || !Number.isFinite(position) || position <= 0) return;
          const seek = () => {
            if (media.currentTime < 1 && Number.isFinite(media.duration))
              media.currentTime = Math.min(position / 1000, media.duration);
          };
          if (media.readyState >= 1) seek();
          else media.addEventListener("loadedmetadata", seek, { once: true });
        })
        .catch(() => {});

    const send = () => {
      const duration = media.duration;
      const finite = Number.isFinite(duration) && duration > 0;
      if (!live && !finite) return;
      // The server opens the session on its first heartbeat and credits nothing for it.
      const report = opened ? watchedMs : 0;
      opened = true;
      watchedMs = 0;
      lastSent = Math.max(Date.now(), lastSent + 1);
      const durationMs = finite ? Math.round(duration * 1000) : 1;
      const positionMs = finite ? Math.min(Math.round(media.currentTime * 1000), durationMs) : 0;
      void fetch(endpoint, {
        method: "PUT",
        keepalive: true,
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          positionMs,
          durationMs,
          occurredAt: new Date(lastSent).toISOString(),
          eventId: `${session}:${lastSent}`,
          session,
          watchedMs: report,
        }),
      }).catch(() => {});
    };
    const tick = () => {
      const now = performance.now();
      // Count only steady playback: at most one second between time updates, nothing while
      // paused, seeking or stalled.
      if (!media.paused && !media.seeking && lastTick && now - lastTick <= 1000)
        watchedMs += Math.round(now - lastTick);
      lastTick = media.paused ? 0 : now;
      if (!media.paused && Date.now() - lastSent >= HEARTBEAT_SECONDS * 1000) send();
    };
    const stop = () => {
      lastTick = 0;
      if (opened) send();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") stop();
    };
    const stalled = () => {
      lastTick = 0;
    };
    // Opens the session on the server when playback first starts, so the first credited report
    // is measured from that moment.
    const playing = () => {
      if (!opened) send();
    };
    media.addEventListener("playing", playing);
    media.addEventListener("timeupdate", tick);
    media.addEventListener("waiting", stalled);
    media.addEventListener("pause", stop);
    media.addEventListener("ended", stop);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      abort.abort();
      media.removeEventListener("playing", playing);
      media.removeEventListener("timeupdate", tick);
      media.removeEventListener("waiting", stalled);
      media.removeEventListener("pause", stop);
      media.removeEventListener("ended", stop);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", stop);
    };
  }, [endpoint, media, resume, live]);
}
