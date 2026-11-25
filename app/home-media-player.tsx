"use client";

import Image from "next/image";
import type Hls from "hls.js";
import type { ProductMoment } from "../lib/domain/product-moment";
import { ProductMoments } from "./embed/product-moments";
import { Suspense, useEffect, useRef, useState } from "react";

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
  poster = "/tngo-logo.png",
  artwork,
  sourceDisclosure,
  pendingLabel = "Trailers coming soon",
}: HomeMediaPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [canPlayHls, setCanPlayHls] = useState(false);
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
    let disposed = false;
    let stream: Hls | undefined;
    const fail = () => {
      if (disposed) return;
      setFailed(true);
      setStarted(false);
      setPlaying(false);
    };
    void import("hls.js").then(({ default: Hls }) => {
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
    }).catch(fail);
    return () => {
      disposed = true;
      stream?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [source, hls]);

  async function togglePlayback() {
    const video = videoRef.current;
    if (!source || !video || failed) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    try {
      focusOnStart.current = document.activeElement?.classList.contains("homePlayerPlayCue") === true;
      await video.play();
      setStarted(true);
      setPlaying(true);
    } catch {
      setFailed(true);
      setPlaying(false);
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
    if (stageRef.current?.requestFullscreen) await stageRef.current.requestFullscreen();
  }

  const stateLabel = failed
    ? "Playback is temporarily unavailable"
    : source
      ? "Ready when you are"
      : pendingLabel;

  return (
    <div className="homePlayer" data-player-state={failed ? "failed" : source ? "ready" : "pending"}>
      <div className="playerChrome">
        <span><i /> TNGO PLAYER</span>
        <b>{source ? "FIRST-PARTY PLAYBACK" : "ORIGIN TRAILER BAY"}</b>
      </div>
      <div className={`homePlayerStage ${started ? "started" : "waiting"}`} ref={stageRef}>
        {source && (
          <video
            ref={videoRef}
            src={hls ? undefined : source}
            poster={poster}
            muted={muted}
            playsInline
            preload="metadata"
            onLoadedMetadata={(event) => {
              const nextDuration = event.currentTarget.duration;
              setDuration(Number.isFinite(nextDuration) ? nextDuration : 0);
            }}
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
            {captions && <track default kind="captions" src={captions} srcLang="en" label="English" />}
            Your browser does not support TNGO video playback.
          </video>
        )}

        {!started && (
          <div className="homePlayerPoster">
            {source && artwork && (
              <Image unoptimized fill className="homePlayerPosterArtwork" src={artwork} alt="" />
            )}
            <span className="homePlayerGrid" aria-hidden="true" />
            <div className="homePlayerPosterIdentity">
              <Image unoptimized width={2047} height={628} src="/tngo-logo.png" alt="" />
              <span>INDEPENDENT SIGNAL</span>
            </div>
            <div className="homePlayerPosterCopy">
              <small>{eyebrow}</small>
              <strong>{title}</strong>
              <p>{stateLabel}</p>
            </div>
            <button
              className="homePlayerPlayCue"
              type="button"
              onClick={togglePlayback}
              disabled={!source || failed || (hls && !canPlayHls)}
              aria-label={source ? `Play ${title}` : `${title}: ${pendingLabel}`}
            >
              <i aria-hidden="true">▶</i><span>{source ? "Play" : "Soon"}</span>
            </button>
          </div>
        )}

        {started && moments && (
          <Suspense fallback={null}>
            <ProductMoments timeline={moments} seconds={currentTime} pause={() => videoRef.current?.pause()} />
          </Suspense>
        )}

        {source && started && (
          <div className="homePlayerControls" role="group" aria-label="TNGO player controls">
            <button ref={playControl} type="button" onClick={togglePlayback} aria-label={playing ? "Pause video" : "Play video"}>
              <i>{playing ? "Ⅱ" : "▶"}</i>
            </button>
            <time>{formatTime(currentTime)} / {formatTime(duration)}</time>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 0)}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label="Seek through video"
            />
            <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute video" : "Mute video"}>
              {muted ? "Muted" : "Sound"}
            </button>
            <button type="button" onClick={enterFullscreen} aria-label="Enter fullscreen">Full</button>
          </div>
        )}
      </div>
      <div className="playerMeta">
        <div><small>{eyebrow}</small><strong>{title}</strong></div>
        <span>{source ? sourceDisclosure ?? "First-party TNGO playback" : pendingLabel}</span>
      </div>
    </div>
  );
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}
