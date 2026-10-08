"use client";

import { useEffect, useRef, useState } from "react";
import "./home-media-player.css";

type HomeMediaPlayerProps = {
  eyebrow: string;
  title: string;
  source?: string;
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
  captions,
  poster = "/branding/tngo-white.png",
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
  const [fullscreen, setFullscreen] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const syncTimeline = () => {
      const hasMetadata = video.readyState >= 1 && (!video.currentSrc || video.currentSrc === video.src);
      setDuration(hasMetadata && Number.isFinite(video.duration) ? Math.max(video.duration, 0) : 0);
      setCurrentTime(hasMetadata && Number.isFinite(video.currentTime) ? Math.max(video.currentTime, 0) : 0);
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
  }, [source]);

  useEffect(() => {
    const tracks = videoRef.current?.textTracks;
    if (!tracks || !captions) return;
    const sync = () => setCaptionsEnabled(Array.from(tracks).some(track => track.kind === "captions" && track.mode === "showing"));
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
    const syncFullscreen = () => setFullscreen(Boolean(stageRef.current) && document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  async function togglePlayback() {
    const video = videoRef.current;
    if (!source || !video) return;
    if (failed) { video.load(); setFailed(false); }
    if (!video.paused) {
      video.pause();
      return;
    }
    try {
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
        const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
        if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
        else if (video) video.controls = true;
      }
    } catch { if (videoRef.current) videoRef.current.controls = true; }
  }

  const stateLabel = failed
    ? "Playback could not start. Retry, or choose another film below."
    : source
      ? "Ready when you are"
      : pendingLabel;

  return (
    <div className="homePlayer" data-player-state={failed ? "failed" : source ? "ready" : "pending"}>
      <div className="playerChrome">
        <span><i /> TNGO PLAYER</span>
        <b>{source ? "READY TO WATCH" : "IN PREPARATION"}</b>
      </div>
      <div className={`homePlayerStage ${started ? "started" : "waiting"}`} ref={stageRef}>
        {source && (
          <video
            ref={videoRef}
            src={source}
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
            {captions && <track default={captionsEnabled} kind="captions" src={captions} srcLang="en" label="English" />}
            Your browser does not support TNGO video playback.
          </video>
        )}

        {!started && (
          <div className="homePlayerPoster">
            {source && artwork && (
              <>
                {/* Keep the authentic programme still visible before playback. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="homePlayerPosterArtwork" src={artwork} alt="" />
              </>
            )}
            <span className="homePlayerGrid" aria-hidden="true" />
            <div className="homePlayerPosterIdentity">
              <img src="/branding/tngo-white.png" alt="" />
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
              disabled={!source}
              aria-label={source ? `${failed ? "Retry" : "Play"} ${title}` : `${title}: ${pendingLabel}`}
            >
              <i aria-hidden="true">▶</i><span>{source ? failed ? "Retry" : "Play" : "Soon"}</span>
            </button>
          </div>
        )}

        {source && started && (
          <div className={`homePlayerControls${captions ? " homePlayerControlsWithCaptions" : ""}`} role="group" aria-label="TNGO player controls">
            <button type="button" onClick={togglePlayback} aria-label={playing ? "Pause video" : "Play video"}>
              <i>{playing ? "Ⅱ" : "▶"}</i>
            </button>
            <time>{formatTime(currentTime)} / {formatTime(duration)}</time>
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
            <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute video" : "Mute video"}>
              {muted ? "Muted" : "Sound"}
            </button>
            {captions && <button className="homeCaptionToggle" type="button" onClick={toggleCaptions} aria-pressed={captionsEnabled} aria-label={captionsEnabled ? "Hide English captions" : "Show English captions"}>CC</button>}
            <button type="button" onClick={enterFullscreen} aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}>{fullscreen ? "Exit full" : "Full"}</button>
          </div>
        )}
      </div>
      <div className="playerMeta">
        <div><small>{eyebrow}</small><strong>{title}</strong></div>
        <span>{source ? sourceDisclosure ?? "Watch on TNGO TV" : pendingLabel}</span>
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
