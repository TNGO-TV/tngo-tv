"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import Link from "next/link";

const FEATURES = [
  {
    id: "pof",
    brand: "POF USA",
    format: "Flare",
    image: "/homepage/tab-flare.webp",
    alt: "POF USA Phoenix Flare artwork",
    href: "/brands/pof-usa",
    aspect: "4 / 5",
  },
  {
    id: "archon",
    brand: "Archon Firearms",
    format: "Story",
    image: "/homepage/stories-mobile-poster.webp",
    alt: "Archon Firearms Story artwork",
    href: "/brands/archon-firearms",
    aspect: "9 / 16",
  },
  {
    id: "berger",
    brand: "Berger Bullets",
    format: "Flare",
    image: "/branding/channels/berger-bullets/flare-3.webp",
    alt: "Berger Bullets sport shooting Flare: a competitor and spotter on the range",
    href: "/brands/berger-bullets",
    aspect: "4 / 5",
  },
] as const;

/** Editorial artwork and channel navigation; no simulated social counts or shopping actions. */
export function BroadcastPhoneStage() {
  const [index, setIndex] = useState(0);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const feature = FEATURES[index];
  const move = (step: number) =>
    setIndex((current) => (current + step + FEATURES.length) % FEATURES.length);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.target instanceof Element && event.target.closest("a, button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    dragged.current = false;
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    const start = pointer.current;
    pointer.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
      dragged.current = true;
      move(dx < 0 ? 1 : -1);
    }
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowRight" ? 1 : -1);
  }

  return (
    <div
      className="homePhoneStage"
      role="region"
      aria-roledescription="carousel"
      aria-label="Brand Flares and Stories"
    >
      <div className="homePhoneIntro">
        <h3>{feature.brand}</h3>
        <p>
          Explore POF USA and Berger Bullets Flares, and Archon Firearms Stories. Swipe through the
          artwork, then visit the channel.
        </p>
        <div className="homePhoneTabs" role="tablist" aria-label="Choose a Flare or Story">
          {FEATURES.map((item, position) => (
            <button
              key={item.id}
              id={`home-phone-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={position === index}
              aria-controls="home-phone-panel"
              tabIndex={position === index ? 0 : -1}
              onClick={() => setIndex(position)}
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                  event.preventDefault();
                  const next =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? FEATURES.length - 1
                        : (position + (event.key === "ArrowRight" ? 1 : -1) + FEATURES.length) %
                          FEATURES.length;
                  setIndex(next);
                  document.getElementById(`home-phone-tab-${FEATURES[next].id}`)?.focus();
                }
              }}
            >
              {item.brand} <span>{item.format}</span>
            </button>
          ))}
        </div>
        <div className="homePhoneControls">
          <button type="button" aria-label="Previous featured artwork" onClick={() => move(-1)}>
            ← Prev
          </button>
          <span aria-live="polite" aria-atomic="true">
            {index + 1} / {FEATURES.length} · {feature.format}
          </span>
          <button type="button" aria-label="Next featured artwork" onClick={() => move(1)}>
            Next →
          </button>
        </div>
      </div>
      <div
        className="homePhoneDevice"
        id="home-phone-panel"
        role="tabpanel"
        aria-labelledby={`home-phone-tab-${feature.id}`}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pointer.current = null;
        }}
        onKeyDown={onKeyDown}
        onClickCapture={(event) => {
          if (dragged.current && event.detail > 0) {
            event.preventDefault();
            dragged.current = false;
          }
        }}
      >
        <div
          className="homePhoneProgress"
          aria-label={`Featured artwork ${index + 1} of ${FEATURES.length}`}
        >
          {FEATURES.map((item, position) => (
            <span key={item.id} data-current={position === index} />
          ))}
        </div>
        <div className="homePhoneChannelBadge">
          <strong>{feature.brand}</strong>
          <span>{feature.format}</span>
        </div>
        <div className="homePhoneArtwork" key={feature.id} style={{ aspectRatio: feature.aspect }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={feature.image}
            alt={feature.alt}
            width={1080}
            height={feature.format === "Flare" ? 1350 : 1920}
            draggable={false}
          />
        </div>
        <Link href={feature.href} prefetch={false} className="homePhoneChannelLink">
          Visit {feature.brand} channel
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            preserveAspectRatio="xMidYMid meet"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 17 17 7M7 7h10v10" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
