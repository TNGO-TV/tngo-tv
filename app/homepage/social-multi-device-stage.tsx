"use client";

import React, { useState } from "react";
import { TngoActionIcon, type TngoActionKind } from "../ui/tngo-action-icons";
import "./social-multi-device-stage.css";

const REACTIONS: ReadonlyArray<{ kind: TngoActionKind; label: string; baseCount: number }> = [
  { kind: "hit", label: "Hit", baseCount: 412 },
  { kind: "miss", label: "Miss", baseCount: 14 },
  { kind: "flip", label: "Flip", baseCount: 96 },
  { kind: "bunker", label: "Bunker", baseCount: 184 },
];

export function SocialMultiDeviceStage() {
  const [activeReaction, setActiveReaction] = useState<TngoActionKind>("hit");
  const [counts, setCounts] = useState<Record<TngoActionKind, number>>({
    hit: 412,
    miss: 14,
    flip: 96,
    bunker: 184,
  });

  function triggerReaction(kind: TngoActionKind) {
    setActiveReaction(kind);
    setCounts((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));
  }

  const activeLabel = REACTIONS.find((r) => r.kind === activeReaction)?.label ?? "Hit";

  return (
    <div
      className="smd-stage"
      role="region"
      aria-label="TNGO TV, Laptop Flares, and Mobile Stories synchronized experience"
    >
      <div className="smd-topBar">
        <span className="smd-pill">
          <span className="smd-dot" aria-hidden="true" />
          TV · LAPTOP · MOBILE SYNCED
        </span>
        <p className="smd-hint">Tap Hit, Flip, or Bunker to sync live to TV</p>
      </div>

      <div className="smd-devices">
        {/* 1. TV SCREEN — WIDESCREEN VIDEO + LIVE REACTION SYNC */}
        <div className="smd-tv">
          <div className="smd-tvBezel">
            <span className="smd-tvBadge">TV · WIDESCREEN FILM</span>
            <span className="smd-tvToast" aria-live="polite">
              <TngoActionIcon kind={activeReaction} className="h-3 w-3" />
              {activeLabel} · {counts[activeReaction]}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/homepage/tv-stage-film.webp"
              alt="TNGO widescreen sport shooting film playing on TV"
              loading="lazy"
              className="smd-mediaImg"
            />
          </div>
          <div className="smd-tvStand" aria-hidden="true" />
        </div>

        {/* 2. LAPTOP — SOCIAL FLARES FEED */}
        <div className="smd-laptop">
          <div className="smd-laptopScreen">
            <div className="smd-deviceHead">
              <span>LAPTOP · FLARES</span>
              <span>4:5 PHOTO</span>
            </div>
            <div className="smd-mediaBox">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/homepage/tab-flare.webp"
                alt="TNGO Social Flares photo post on laptop"
                loading="lazy"
                className="smd-mediaImg"
              />
            </div>
            <div className="smd-actionRow">
              {REACTIONS.map((item) => (
                <button
                  key={`lap-${item.kind}`}
                  type="button"
                  className="smd-actionBtn"
                  data-active={activeReaction === item.kind ? "true" : "false"}
                  onClick={() => triggerReaction(item.kind)}
                  aria-label={`${item.label} on Laptop Flare`}
                >
                  <TngoActionIcon kind={item.kind} className="h-3 w-3" />
                  <span>{counts[item.kind]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="smd-laptopBase" aria-hidden="true" />
        </div>

        {/* 3. SMARTPHONE — VERTICAL STORIES + COMPANION ACTIONS */}
        <div className="smd-phone">
          <div className="smd-storyBars" aria-hidden="true">
            <span className="smd-storyBar smd-storyBarActive" />
            <span className="smd-storyBar" />
            <span className="smd-storyBar" />
          </div>
          <div className="smd-deviceHead">
            <span>STORIES</span>
            <span>9:16</span>
          </div>
          <div className="smd-mediaBox">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/homepage/stories-mobile-poster.webp"
              alt="TNGO vertical Story on mobile phone"
              loading="lazy"
              className="smd-mediaImg"
            />
          </div>
          <div className="smd-actionRow">
            {REACTIONS.slice(0, 3).map((item) => (
              <button
                key={`ph-${item.kind}`}
                type="button"
                className="smd-actionBtn"
                data-active={activeReaction === item.kind ? "true" : "false"}
                onClick={() => triggerReaction(item.kind)}
                aria-label={`${item.label} on Mobile Story`}
              >
                <TngoActionIcon kind={item.kind} className="h-3 w-3" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
