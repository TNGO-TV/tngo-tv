"use client";

import type Hls from "hls.js";
import type { ProductMoment } from "../lib/domain/product-moment";
import { ProductMoments } from "./embed/product-moments";
import { Suspense, useEffect, useRef, useState } from "react";
import "./home-media-player.css";

type HomeMediaPlayerProps = {
  eyebrow: string;
  title: string;
  source?: string;
  hls?: boolean;
  moments?: Promise<ProductMoment[]>;
  captions?: string;
  poster?: string;
  artwork?: string;
  sourceDisclosure?: string;
  pendingLabel?: string;
};

export function HomeMediaPlayer({
  eyebrow,
  title,
  source,
  hls = false,
  moments,
  captions,
  poster = "/branding/tngo-white.png",
  artwork,
  pendingLabel = "",
}: HomeMediaPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const syncTimeline = () => {
      const hasMetadata =
        video.readyState >= 1 && (hls || !video.currentSrc || video.currentSrc === video.src);
      setDuration(hasMetadata && Number.isFinite(video.duration) ? Math.max(video.duration, 0) : 0);
      setCurrentTime(
        hasMetadata && Number.isFinite(video.currentTime) ? Math.max(video.currentTime, 0) : 0,
      );
    };
    video.addEventListener("loadedmetadata", syncTimeline);
    video.addEventListener("durationchange", syncTimeline);
    video.addEventListener("emptied", syncTimeline);
    // Metadata can arrive before hydration attaches React's event handlers.
    syncTimeline();
    return () => {
      video.removeEventListener("loadedmetadata", syncTimeline);
      video.removeEventListener("durationchange", syncTimeline);
      video.removeEventListener("emptied", syncTimeline);
    };
  }, [source, hls]);

  useEffect(() => {
    const tracks = videoRef.current?.textTracks;
    if (!tracks || !captions) return;
    const sync = () =>
      setCaptionsEnabled(
        Array.from(tracks).some((track) => track.kind === "captions" && track.mode === "showing"),
      );
    tracks.addEventListener("change", sync);
    return () => tracks.removeEventListener("change", sync);
  }, [captions, source]);

  function toggleCaptions() {
    const tracks = videoRef.current?.textTracks;
    if (!tracks) return;
    const enabled = !captionsEnabled;
    for (const track of Array.from(tracks)) {
      if (track.kind === "captions") track.mode = enabled ? "showing" : "disabled";
    }
    setCaptionsEnabled(enabled);
  }

  useEffect(() => {
    const syncFullscreen = () =>
      setFullscreen(Boolean(stageRef.current) && document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const [canPlayHls, setCanPlayHls] = useState(false);
  const [hlsAttempt, setHlsAttempt] = useState(0);
  const playControl = useRef<HTMLButtonElement>(null);
  const focusOnStart = useRef(false);

  useEffect(() => {
    if (started && focusOnStart.current) {
      playControl.current?.focus();
      focusOnStart.current = false;
    }
  }, [started]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !source || !hls) return;
    setCanPlayHls(false);
    let disposed = false;
    let stream: Hls | undefined;
    const fail = () => {
      if (disposed) return;
      setFailed(true);
      setStarted(false);
      setPlaying(false);
    };
    void import("hls.js")
      .then(({ default: Hls }) => {
        if (disposed) return;
        if (!Hls.isSupported()) {
          if (!video.canPlayType("application/vnd.apple.mpegurl")) return fail();
          video.src = source;
          setCanPlayHls(true);
          return;
        }
        stream = new Hls();
        stream.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) fail();
        });
        stream.on(Hls.Events.MANIFEST_PARSED, () => setCanPlayHls(true));
        stream.on(Hls.Events.MEDIA_ATTACHED, () => stream?.loadSource(source));
        stream.attachMedia(video);
      })
      .catch(fail);
    return () => {
      disposed = true;
      stream?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [source, hls, hlsAttempt]);

  async function togglePlayback() {
    const video = videoRef.current;
    if (!source || !video) return;
    if (failed) {
      setFailed(false);
      if (hls) {
        setHlsAttempt((attempt) => attempt + 1);
        return;
      }
      video.load();
    }
    if (!video.paused) {
      video.pause();
      return;
    }
    try {
      focusOnStart.current =
        document.activeElement?.classList.contains("homePlayerPlayCue") === true;
      await video.play();
      setStarted(true);
      setPlaying(true);
    } catch {
      setFailed(true);
      setPlaying(false);
      setStarted(false);
    }
  }

  function seek(value: number) {
    const video = videoRef.current;
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = value;
    setCurrentTime(value);
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }

  async function enterFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (stageRef.current?.requestFullscreen) await stageRef.current.requestFullscreen();
      else {
        const video = videoRef.current as
          (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
        if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
        else if (video) video.controls = true;
      }
    } catch {
      if (videoRef.current) videoRef.current.controls = true;
    }
  }

  const stateLabel = failed ? "Playback failed." : source ? "" : pendingLabel;

  return (
    <div
      className="homePlayer"
      data-player-state={failed ? "failed" : source ? "ready" : "pending"}
    >
      <div className={`homePlayerStage ${started ? "started" : "waiting"}`} ref={stageRef}>
        {source && (
          <video
            ref={videoRef}
            src={hls ? undefined : source}
            poster={poster}
            muted={muted}
            playsInline
            preload="metadata"
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onPlay={() => {
              setStarted(true);
              setPlaying(true);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={() => {
              setFailed(true);
              setPlaying(false);
              setStarted(false);
            }}
          >
            {captions && (
              <track
                default={captionsEnabled}
                kind="captions"
                src={captions}
                srcLang="en"
                label="English"
              />
            )}
            Your browser does not support TNGO video playback.
          </video>
        )}

        {!started && (
          <div className="homePlayerPoster">
            {source && artwork && (
              <>
                {/* Keep the authentic programme still visible before playback. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="homePlayerPosterArtwork"
                  src={artwork}
                  srcSet={`${artwork} 1x`}
                  width={1920}
                  height={1080}
                  loading="lazy"
                  alt=""
                />
              </>
            )}
            <span className="homePlayerGrid" aria-hidden="true" />
            <div className="homePlayerPosterIdentity">
              <img
                src="/branding/tngo-white.png"
                srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
                sizes="160px"
                width={380}
                height={149}
                loading="lazy"
                alt=""
              />
            </div>
            <div className="homePlayerPosterCopy">
              <small>{eyebrow}</small>
              <strong>{title}</strong>
              {stateLabel && <p>{stateLabel}</p>}
            </div>
            {source && (
              <button
                className="homePlayerPlayCue"
                type="button"
                onClick={togglePlayback}
                disabled={hls && !canPlayHls && !failed}
                aria-label={`${failed ? "Retry" : "Play"} ${title}`}
              >
                <i aria-hidden="true">▶</i>
                <span>{failed ? "Retry" : "Play"}</span>
              </button>
            )}
          </div>
        )}

        {started && moments && (
          <Suspense fallback={null}>
            <ProductMoments
              timeline={moments}
              seconds={currentTime}
              pause={() => videoRef.current?.pause()}
            />
          </Suspense>
        )}

        {source && started && (
          <div
            className={`homePlayerControls${captions ? " homePlayerControlsWithCaptions" : ""}`}
            role="group"
            aria-label="TNGO player controls"
          >
            <button
              ref={playControl}
              type="button"
              onClick={togglePlayback}
              aria-label={playing ? "Pause video" : "Play video"}
            >
              <i>{playing ? "Ⅱ" : "▶"}</i>
            </button>
            <time>
              {formatTime(currentTime)} / {formatTime(duration)}
            </time>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 0)}
              disabled={duration <= 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label="Seek through video"
            />
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Unmute video" : "Mute video"}
            >
              {muted ? "Muted" : "Sound"}
            </button>
            {captions && (
              <button
                className="homeCaptionToggle"
                type="button"
                onClick={toggleCaptions}
                aria-pressed={captionsEnabled}
                aria-label={captionsEnabled ? "Hide English captions" : "Show English captions"}
              >
                CC
              </button>
            )}
            <button
              type="button"
              onClick={enterFullscreen}
              aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {fullscreen ? "Exit full" : "Full"}
            </button>
          </div>
        )}
      </div>
      <div className="playerMeta">
        <div>
          <small>{eyebrow}</small>
          <strong>{title}</strong>
        </div>
      </div>
    </div>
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
