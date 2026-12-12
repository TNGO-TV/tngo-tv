"use client";

import React, { useRef, useState } from "react";
import Link from "../visitor-navigation";
import type { HomeMediaRecord } from "../../lib/domain/home-editorial";
import { FilmPlayer } from "./film-player";
import "./live-broadcast-trailer.css";

type TelemetryIconKind = "biometrics" | "split-cam" | "shot-tracer" | "tv-sync";

export const BROADCAST_TELEMETRY_PILLARS: ReadonlyArray<{
  code: string;
  icon: TelemetryIconKind;
  title: string;
  body: string;
}> = [
  {
    code: "01",
    icon: "biometrics",
    title: "Shooter Biometrics",
    body: "Live heart rate (BPM) and breathing cadence right through the trigger break.",
  },
  {
    code: "02",
    icon: "split-cam",
    title: "Split-Screen Target Cam",
    body: "Shooter stance and downrange impact side by side in real time.",
  },
  {
    code: "03",
    icon: "shot-tracer",
    title: "Ballistic Shot Tracer",
    body: "Live flight-path tracking showing trajectory, wind drift, and impact — like PGA ball tracking for shooting sports.",
  },
  {
    code: "04",
    icon: "tv-sync",
    title: "TV + Mobile Sync",
    body: "Live stage splits, standings, and viewer reactions across every screen.",
  },
];

function TelemetryIcon({ kind }: { kind: TelemetryIconKind }) {
  if (kind === "biometrics") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="lbt-pillarIcon"
        aria-hidden="true"
      >
        <path d="M2 12h4l2.5-6 4 12 2.5-6H22" />
      </svg>
    );
  }
  if (kind === "split-cam") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="lbt-pillarIcon"
        aria-hidden="true"
      >
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <line x1="12" y1="5" x2="12" y2="19" />
        <circle cx="16.5" cy="12" r="2" />
      </svg>
    );
  }
  if (kind === "shot-tracer") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="lbt-pillarIcon"
        aria-hidden="true"
      >
        <path d="M3 17c4.5-9.5 10.5-10 15.5-3.5" strokeDasharray="3 2.5" />
        <circle cx="19.5" cy="14.5" r="2.2" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="lbt-pillarIcon"
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="14" height="10" rx="1.5" />
      <line x1="7" y1="18" x2="12" y2="18" />
      <rect x="16.5" y="10" width="5" height="9.5" rx="1" />
    </svg>
  );
}

export function isDirectVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.(?:mp4|webm|m4v)(?:\?.*)?$/i.test(url.trim());
}

export function LiveBroadcastTrailer({
  record,
  videoSrc,
  mode = "home",
}: {
  record?: HomeMediaRecord;
  videoSrc?: string;
  mode?: "home" | "shooting-sports";
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(true);

  const resolvedVideoSrc =
    videoSrc || (record?.image && isDirectVideoUrl(record.image) ? record.image : undefined);
  const resolvedPoster =
    record?.image && !isDirectVideoUrl(record.image) ? record.image : undefined;

  function toggleSound() {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.paused) {
        void videoRef.current.play().catch(() => {});
      }
    }
  }

  return (
    <section
      id="live-broadcasts-trailer"
      className="lbt-section"
      aria-labelledby="live-broadcasts-heading"
    >
      <div className="tv-container">
        <div className="lbt-header">
          <p className="lbt-eyebrow">
            <span className="lbt-eyebrowDot" aria-hidden="true" />
            TNGO.TV // LIVE BROADCASTS
          </p>
          <h2 id="live-broadcasts-heading" className="lbt-title">
            Live Sport Shooting.{" "}
            <span className="lbt-titleAccent">Broadcast Like Never Before.</span>
          </h2>
        </div>

        <div className="lbt-stageWrap">
          <span className="lbt-bracket lbt-bracketTL" aria-hidden="true" />
          <span className="lbt-bracket lbt-bracketTR" aria-hidden="true" />
          <span className="lbt-bracket lbt-bracketBL" aria-hidden="true" />
          <span className="lbt-bracket lbt-bracketBR" aria-hidden="true" />
          <div className="lbt-stage">
            {record?.playbackEndpoint ? (
              <FilmPlayer
                title={record.title || "TNGO Live Broadcasts Trailer"}
                endpoint={record.playbackEndpoint}
                poster={resolvedPoster}
              />
            ) : resolvedVideoSrc ? (
              <>
                <video
                  ref={videoRef}
                  key={resolvedVideoSrc}
                  src={resolvedVideoSrc}
                  poster={resolvedPoster}
                  autoPlay
                  muted={muted}
                  loop
                  playsInline
                  preload="metadata"
                  aria-label={record?.alt || record?.title || "TNGO Live Broadcasts Trailer"}
                  className="lbt-media"
                />
                <button
                  type="button"
                  onClick={toggleSound}
                  className="lbt-soundBtn"
                  aria-pressed={!muted}
                >
                  {muted ? "Sound Off · Tap to Unmute" : "Sound On · Mute"}
                </button>
              </>
            ) : resolvedPoster ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resolvedPoster}
                alt={record?.alt || record?.title || "TNGO Live Broadcasts"}
                loading="lazy"
                className="lbt-media"
              />
            ) : (
              <div className="lbt-stageEmpty" aria-hidden="true" />
            )}
          </div>
        </div>

        <div className="lbt-pillarsGrid">
          {BROADCAST_TELEMETRY_PILLARS.map((pillar) => (
            <article key={pillar.code} className="lbt-pillarCard">
              <div className="lbt-pillarTop">
                <p className="lbt-pillarCode">{pillar.code}</p>
                <TelemetryIcon kind={pillar.icon} />
              </div>
              <h3 className="lbt-pillarName">{pillar.title}</h3>
              <p className="lbt-pillarBody">{pillar.body}</p>
            </article>
          ))}
        </div>

        <div className="lbt-actions">
          {mode === "home" ? (
            <Link prefetch={false} href="/shooting-sports" className="tv-btn-lime">
              Explore Shooting Sports
            </Link>
          ) : (
            <Link prefetch={false} href="/watch" className="tv-btn-lime">
              Watch on TNGO
            </Link>
          )}
          <Link prefetch={false} href="/calendar" className="tv-btn-ghost">
            2027 Event Calendar
          </Link>
        </div>
      </div>
    </section>
  );
}
