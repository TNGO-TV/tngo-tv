"use client";

import Hls from "hls.js";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import "./content-tools.css";

type Props = {
  channelSlug: string;
  mediaId: string;
  title: string;
  artwork: string | null;
  disclosure: string;
};

export function safeManifestUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname === "stream.mux.com" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      !parsed.hash &&
      /^\/[A-Za-z0-9]{10,80}\.m3u8$/.test(parsed.pathname) &&
      [...parsed.searchParams.keys()].length === 1 &&
      /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(
        parsed.searchParams.get("token") ?? "",
      )
    )
      return parsed.toString();
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      !/^customer-[a-z0-9]{6,64}\.cloudflarestream\.com$/.test(parsed.hostname) ||
      parts.length !== 3 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(parts[0]) ||
      parts[1] !== "manifest" ||
      parts[2] !== "video.m3u8"
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export default function BrandMediaPrivatePreview({
  channelSlug,
  mediaId,
  title,
  artwork,
  disclosure,
}: Props) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"loading" | "ready" | "buffering" | "error">("loading");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const teardown = useCallback(() => {
    hlsRef.current?.destroy();
    hlsRef.current = null;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }, []);

  const close = useCallback(() => {
    teardown();
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, [teardown]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close, open]);

  useEffect(() => {
    const video = videoRef.current;
    if (!open || !video) return;
    const controller = new AbortController();
    let disposed = false;
    setPhase("loading");

    const load = async () => {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/official-media/${encodeURIComponent(mediaId)}/playback`,
        {
          method: "POST",
          cache: "no-store",
          headers: { accept: "application/json" },
          signal: controller.signal,
        },
      );
      if (!response.ok) throw new Error("private playback unavailable");
      const descriptor = (await response.json()) as { kind?: unknown; manifestUrl?: unknown };
      const source =
        descriptor.kind === "stream_hls" ? safeManifestUrl(descriptor.manifestUrl) : null;
      if (!source) throw new Error("invalid private playback descriptor");
      if (disposed) return;

      if (!video.canPlayType("application/vnd.apple.mpegurl")) {
        if (!Hls.isSupported()) throw new Error("hls unsupported");
        const hls = new Hls({ enableWorker: true });
        hlsRef.current = hls;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal && !disposed) setPhase("error");
        });
        hls.on(Hls.Events.MEDIA_ATTACHED, () => hls.loadSource(source));
        hls.attachMedia(video);
      } else {
        video.src = source;
        video.load();
      }
    };

    void load().catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      if (!disposed) setPhase("error");
    });
    return () => {
      disposed = true;
      controller.abort();
      teardown();
    };
  }, [channelSlug, mediaId, open, teardown]);

  async function togglePlayback() {
    const video = videoRef.current;
    if (!video || phase === "error" || phase === "loading") return;
    if (video.paused) {
      try {
        await video.play();
      } catch {
        if (video.error) setPhase("error");
      }
    } else {
      video.pause();
    }
  }

  function openPlayer(event: React.MouseEvent<HTMLButtonElement>) {
    triggerRef.current = event.currentTarget;
    setPlaying(false);
    setMuted(false);
    setCurrentTime(0);
    setDuration(0);
    setPhase("loading");
    setOpen(true);
  }

  const modal =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className="bsPreviewScrim"
            onMouseDown={(event) => event.target === event.currentTarget && close()}
          >
            <section
              className="bsPreview"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${mediaId}-preview-title`}
            >
              <header>
                <div>
                  <b>PRIVATE TNGO PLAYER</b>
                  <span>Channel review · not published</span>
                </div>
                <button type="button" onClick={close} aria-label="Close private player" autoFocus>
                  Close <i>×</i>
                </button>
              </header>
              <div className={`bsPreviewStage ${phase}`} ref={stageRef}>
                {phase !== "error" ? (
                  <>
                    <video
                      ref={videoRef}
                      poster={artwork ?? undefined}
                      muted={muted}
                      crossOrigin="anonymous"
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(event) =>
                        setDuration(
                          Number.isFinite(event.currentTarget.duration)
                            ? event.currentTarget.duration
                            : 0,
                        )
                      }
                      onCanPlay={() => setPhase("ready")}
                      onPlaying={() => {
                        setPlaying(true);
                        setPhase("ready");
                      }}
                      onPause={() => setPlaying(false)}
                      onWaiting={() => setPhase("buffering")}
                      onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                      onEnded={() => setPlaying(false)}
                      onError={() => setPhase("error")}
                    >
                      Your browser does not support TNGO video playback.
                    </video>
                    {(phase === "loading" || phase === "buffering") && (
                      <div className="bsPreviewPhase" role="status">
                        {phase === "loading"
                          ? "Loading private playback…"
                          : "Buffering private playback…"}
                      </div>
                    )}
                    <div
                      className="bsPreviewControls"
                      role="group"
                      aria-label="Private TNGO player controls"
                    >
                      <button type="button" onClick={togglePlayback} disabled={phase === "loading"}>
                        <i>{playing ? "Ⅱ" : "▶"}</i>
                      </button>
                      <time>
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </time>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(duration, 0)}
                        step={0.1}
                        value={Math.min(currentTime, duration || 0)}
                        onChange={(event) => {
                          const next = Number(event.target.value);
                          if (videoRef.current && Number.isFinite(next))
                            videoRef.current.currentTime = next;
                        }}
                        aria-label="Seek through private film"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const video = videoRef.current;
                          if (!video) return;
                          video.muted = !video.muted;
                          setMuted(video.muted);
                        }}
                      >
                        {muted ? "Muted" : "Sound"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void stageRef.current?.requestFullscreen?.()}
                      >
                        Full
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="bsPreviewError" role="status">
                    <b>Playback unavailable</b>
                    <span>Close the player and refresh the film status before trying again.</span>
                  </div>
                )}
              </div>
              <footer>
                <div>
                  <span>Private official-channel film</span>
                  <h2 id={`${mediaId}-preview-title`}>{title}</h2>
                </div>
                <p>{disclosure}</p>
              </footer>
            </section>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        className="bsPrivatePlay"
        type="button"
        onClick={openPlayer}
        aria-label={`Play ${title} privately in TNGO`}
      >
        <i aria-hidden="true">▶</i>
      </button>
      {modal}
    </>
  );
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${seconds}`;
}
