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

/** Plain wording for the Shooting sports page. The homepage keeps the version above. */
const SPORTS_PAGE_TEXT: Record<TelemetryIconKind, { title: string; body: string }> = {
  biometrics: {
    title: "Heart rate",
    body: "The shooter's heart rate and breathing, on screen through the shot.",
  },
  "split-cam": {
    title: "Shooter and target",
    body: "Both on screen at once, side by side.",
  },
  "shot-tracer": {
    title: "Shot tracer",
    body: "The bullet's path to the target, wind drift included.",
  },
  "tv-sync": {
    title: "TV and phone",
    body: "Stage times and standings on whichever screen you have.",
  },
};

function TelemetryIcon({ kind }: { kind: TelemetryIconKind }) {
  if (kind === "biometrics") {
    return (
      <svg viewBox="0 0 28 28" fill="none" className="lbt-pillarIcon" aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="24"
          height="24"
          rx="5"
          stroke="currentColor"
          strokeWidth="1.6"
          opacity="0.35"
        />
        <path
          d="M5 15h4l2.2-6 3.1 11 2.5-6.5L18.5 15H23"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <rect x="20.5" y="13.5" width="3" height="3" rx="0.8" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "split-cam") {
    return (
      <svg viewBox="0 0 28 28" fill="none" className="lbt-pillarIcon" aria-hidden="true">
        <rect x="2" y="4" width="11" height="20" rx="3" stroke="currentColor" strokeWidth="1.8" />
        <rect x="15" y="4" width="11" height="20" rx="3" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="20.5" cy="14" r="2.6" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M20.5 9v2M20.5 17v2M17 14h1.5M22.5 14H24"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect x="5.5" y="11" width="4" height="6" rx="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "shot-tracer") {
    return (
      <svg viewBox="0 0 28 28" fill="none" className="lbt-pillarIcon" aria-hidden="true">
        <path
          d="M3 20C8.5 9.5 15.5 8 22 13.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="square"
        />
        <circle cx="22.5" cy="14" r="3.2" fill="currentColor" />
        <path
          d="M22.5 7.5v2.5M22.5 18v2.5M16 14h2.5"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.65"
        />
        <rect x="2.5" y="19" width="3.5" height="3.5" rx="0.8" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" fill="none" className="lbt-pillarIcon" aria-hidden="true">
      <rect x="2" y="4" width="17" height="12" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <rect x="6" y="19" width="9" height="2" rx="0.8" fill="currentColor" opacity="0.55" />
      <rect
        x="17"
        y="11"
        width="9"
        height="14"
        rx="2.5"
        fill="#141619"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect x="20" y="21.5" width="3" height="1.4" rx="0.5" fill="currentColor" />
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
      className={mode === "home" ? "lbt-section" : "lbt-section lbt-sectionPlain"}
      aria-labelledby="live-broadcasts-heading"
    >
      <div className="tv-container">
        <div className="lbt-header">
          {mode === "home" ? (
            <p className="lbt-eyebrow">
              <span className="lbt-eyebrowDot" aria-hidden="true" />
              <span>LIVE BROADCASTS · TNGO.TV</span>
            </p>
          ) : null}
          <h2 id="live-broadcasts-heading" className="lbt-title">
            {mode === "home"
              ? "Live Sport Shooting. Broadcast Like Never Before."
              : "How we broadcast a match"}
          </h2>
        </div>

        <div className="lbt-grid">
          <div className="lbt-stageWrap">
            <div className="lbt-stage">
              {record?.playbackEndpoint ? (
                <FilmPlayer
                  title={record.title || "TNGO Live Broadcasts Trailer"}
                  endpoint={record.playbackEndpoint}
                  poster={resolvedPoster}
                />
              ) : resolvedVideoSrc ? (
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

            {resolvedVideoSrc && !record?.playbackEndpoint ? (
              <div className="lbt-controlBar">
                <span className="lbt-barMeta">
                  <span className="lbt-barDot" aria-hidden="true" />
                  <span>{mode === "home" ? "BROADCAST TELEMETRY FEED · 16:9 HD" : "Trailer"}</span>
                </span>
                <button
                  type="button"
                  onClick={toggleSound}
                  className="lbt-soundBtn"
                  aria-pressed={!muted}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    {muted ? (
                      <>
                        <line x1="22" y1="9" x2="16" y2="15" />
                        <line x1="16" y1="9" x2="22" y2="15" />
                      </>
                    ) : (
                      <>
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                      </>
                    )}
                  </svg>
                  <span>{muted ? "Sound Off · Tap to Unmute" : "Sound On · Mute"}</span>
                </button>
              </div>
            ) : null}
          </div>

          <div className="lbt-pillarsGrid">
            {BROADCAST_TELEMETRY_PILLARS.map((pillar) => (
              <article key={pillar.code} className="lbt-pillarCard">
                <div className="lbt-pillarTop">
                  {mode === "home" ? <p className="lbt-pillarCode">{pillar.code}</p> : null}
                  <TelemetryIcon kind={pillar.icon} />
                </div>
                <h3 className="lbt-pillarName">
                  {mode === "home" ? pillar.title : SPORTS_PAGE_TEXT[pillar.icon].title}
                </h3>
                <p className="lbt-pillarBody">
                  {mode === "home" ? pillar.body : SPORTS_PAGE_TEXT[pillar.icon].body}
                </p>
              </article>
            ))}
          </div>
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
