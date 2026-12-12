"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { US_STATE_JOURNEYS, getStateJourney } from "../../lib/domain/shop-state-journey";
import "./buyer-journey.css";

type JourneyMode = "firearm" | "gear";

type JourneyStop = {
  id: string;
  x: number;
  y: number;
  mapLabel: string;
  stageTitle: string;
  shortLabel: string;
  update: string;
};

const LEGS: readonly string[] = [
  "M 110 175 Q 210 105 320 135",
  "M 320 135 Q 430 165 540 120",
  "M 540 120 Q 650 80 760 155",
  "M 760 155 Q 845 190 930 145",
];

function buildStops(
  mode: JourneyMode,
  stateCode: string,
  stateName: string,
  pickupNote: string,
): JourneyStop[] {
  if (mode === "gear") {
    return [
      {
        id: "placed",
        x: 110,
        y: 175,
        mapLabel: "ORDER PLACED",
        stageTitle: "Order Confirmed",
        shortLabel: "Order Placed",
        update:
          "Instant confirmation sent — TNGO Member savings applied and Loyalty Points credited to your account.",
      },
      {
        id: "packed",
        x: 320,
        y: 135,
        mapLabel: "QUALITY CHECK",
        stageTitle: "Inspected & Packed",
        shortLabel: "Inspected",
        update:
          "Your optics, range kit, or TNGO Collab drop is inspected, serialized where applicable, and sealed for transit.",
      },
      {
        id: "transit",
        x: 540,
        y: 120,
        mapLabel: "INSURED TRANSIT",
        stageTitle: "On the Way to You",
        shortLabel: "In Transit",
        update: `Direct insured shipping heading straight to your ${stateName} address with live carrier updates.`,
      },
      {
        id: "local",
        x: 760,
        y: 155,
        mapLabel: `${stateCode} HUB`,
        stageTitle: `Out for Delivery in ${stateName}`,
        shortLabel: `${stateCode} Delivery`,
        update: `Arrived at your local ${stateName} courier hub — out for direct-to-door drop-off today.`,
      },
      {
        id: "ready",
        x: 930,
        y: 145,
        mapLabel: "AT YOUR DOOR",
        stageTitle: "Delivered & Range Ready",
        shortLabel: "Range Ready",
        update:
          "Delivered straight to your door — no dealer visit needed for optics, accessories, apparel, or gear.",
      },
    ];
  }

  return [
    {
      id: "placed",
      x: 110,
      y: 175,
      mapLabel: "ORDER PLACED",
      stageTitle: "Order Confirmed",
      shortLabel: "Order Placed",
      update:
        "Instant order confirmation sent and TNGO Loyalty Points credited — welcome to the smooth way to buy.",
    },
    {
      id: "ffl",
      x: 320,
      y: 135,
      mapLabel: "FFL MATCHED",
      stageTitle: `Local ${stateCode} FFL Verified`,
      shortLabel: "FFL Matched",
      update: `You pick your favorite local ${stateName} dealer at checkout — we verify their FFL on file for you automatically.`,
    },
    {
      id: "shipped",
      x: 540,
      y: 120,
      mapLabel: "INSURED SHIP",
      stageTitle: "Dispatched to Your FFL",
      shortLabel: "Insured Ship",
      update: `Shipped fully insured from our partner warehouse straight to your chosen ${stateName} FFL with live tracking.`,
    },
    {
      id: "pickup",
      x: 760,
      y: 155,
      mapLabel: `YOUR ${stateCode} FFL`,
      stageTitle: `Ready at Your ${stateName} FFL`,
      shortLabel: `${stateCode} FFL Pickup`,
      update: pickupNote,
    },
    {
      id: "range",
      x: 930,
      y: 145,
      mapLabel: "RANGE READY",
      stageTitle: "Collect & Hit the Range",
      shortLabel: "Range Ready",
      update: `Paperwork complete in minutes — welcome to your new build, backed by TNGO support and Loyalty rewards.`,
    },
  ];
}

export function BuyerJourney({
  defaultState = "TX",
  showGuideLink = true,
}: {
  defaultState?: string;
  showGuideLink?: boolean;
}) {
  const [stateCode, setStateCode] = useState(defaultState);
  const [mode, setMode] = useState<JourneyMode>("firearm");
  const [activeStage, setActiveStage] = useState(0);
  const [playing, setPlaying] = useState(true);

  const stateInfo = getStateJourney(stateCode);
  const stops = buildStops(mode, stateInfo.code, stateInfo.name, stateInfo.pickupDetail);
  const current = stops[activeStage] ?? stops[0];

  useEffect(() => {
    if (!playing) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveStage((prev) => (prev + 1) % stops.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [playing, stops.length]);

  function selectStage(index: number) {
    setActiveStage(index);
    setPlaying(false);
  }

  return (
    <section id="buyer-journey" className="bj-section" aria-labelledby="buyer-journey-heading">
      <div className="tv-container">
        <div className="bj-headRow">
          <div>
            <p className="bj-eyebrow">THE TNGO BUYER JOURNEY · BUILT TO WELCOME YOU</p>
            <h2 id="buyer-journey-heading" className="bj-title">
              Every Order Tracked — From Checkout to the Range.
            </h2>
          </div>
          <p className="bj-lede">
            Select your state to preview your exact delivery journey. No confusing legal walls —
            just clear milestones, live tracking, and friendly local FFL coordination.
          </p>
        </div>

        <div className="bj-card">
          <div className="bj-toolbar">
            <div className="bj-orderMeta">
              <p className="bj-orderCode">ORDER TNGO-2027-{stateInfo.code}01</p>
              <span className="bj-orderTag">Interactive {stateInfo.name} preview</span>
            </div>

            <div className="bj-controls">
              <div className="bj-modeGroup" role="group" aria-label="Order delivery type">
                <button
                  type="button"
                  className="bj-modeBtn"
                  data-active={mode === "firearm" ? "true" : "false"}
                  onClick={() => {
                    setMode("firearm");
                    setActiveStage(0);
                  }}
                >
                  Firearms (Local FFL)
                </button>
                <button
                  type="button"
                  className="bj-modeBtn"
                  data-active={mode === "gear" ? "true" : "false"}
                  onClick={() => {
                    setMode("gear");
                    setActiveStage(0);
                  }}
                >
                  Optics &amp; Gear (Direct)
                </button>
              </div>

              <label className="bj-stateSelectWrap">
                <span className="bj-stateLabel">State</span>
                <select
                  aria-label="Select your US state"
                  className="bj-stateSelect"
                  value={stateCode}
                  onChange={(e) => {
                    setStateCode(e.target.value);
                    setActiveStage(3);
                    setPlaying(false);
                  }}
                >
                  {US_STATE_JOURNEYS.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                className="bj-liveBadge"
                onClick={() => setPlaying((p) => !p)}
                aria-pressed={playing}
              >
                <span
                  className="bj-liveDot"
                  data-playing={playing ? "true" : "false"}
                  aria-hidden="true"
                />
                {playing ? "LIVE PREVIEW" : "PAUSED · PLAY"}
              </button>
            </div>
          </div>

          <div className="bj-mapWrap">
            <svg
              viewBox="0 0 1040 270"
              className="bj-mapSvg"
              role="img"
              aria-label={`Order journey map for ${stateInfo.name}: stage ${activeStage + 1} of 5, ${current.stageTitle}`}
            >
              <defs>
                <radialGradient id="bj-lime-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#c8e600" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#c8e600" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Subtle coordinate grid */}
              {[68, 135, 202].map((y) => (
                <line
                  key={`h-${y}`}
                  x1="0"
                  y1={y}
                  x2="1040"
                  y2={y}
                  stroke="rgba(255,255,255,0.05)"
                  strokeWidth="1"
                />
              ))}
              {[208, 416, 624, 832].map((x) => (
                <line
                  key={`v-${x}`}
                  x1={x}
                  y1="0"
                  x2={x}
                  y2="270"
                  stroke="rgba(255,255,255,0.05)"
                  strokeWidth="1"
                />
              ))}

              {/* Base dashed route legs */}
              {LEGS.map((d, idx) => (
                <path
                  key={`base-${idx}`}
                  d={d}
                  fill="none"
                  stroke="rgba(248,248,245,0.2)"
                  strokeWidth="2"
                  strokeDasharray="5 7"
                />
              ))}

              {/* Active solid TNGO lime route trails */}
              {LEGS.map((d, idx) =>
                idx < activeStage ? (
                  <path
                    key={`trail-${idx}`}
                    d={d}
                    fill="none"
                    stroke="#c8e600"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                ) : null,
              )}

              {/* Route milestone stops */}
              {stops.map((stop, idx) => {
                const isDone = idx < activeStage;
                const isNow = idx === activeStage;
                const labelY = idx % 2 === 0 ? stop.y + 32 : stop.y - 22;
                return (
                  <g key={stop.id} className="bj-nodeGroup" onClick={() => selectStage(idx)}>
                    {isNow ? (
                      <circle cx={stop.x} cy={stop.y} r="28" fill="url(#bj-lime-glow)" />
                    ) : null}
                    <circle
                      cx={stop.x}
                      cy={stop.y}
                      r={isNow ? 10 : 8}
                      fill={isNow || isDone ? "#c8e600" : "#141715"}
                      stroke={isNow || isDone ? "#c8e600" : "rgba(248,248,245,0.55)"}
                      strokeWidth="2.5"
                    />
                    {isNow ? <circle cx={stop.x} cy={stop.y} r="4" fill="#0e110f" /> : null}
                    <text
                      x={stop.x}
                      y={labelY}
                      textAnchor="middle"
                      className={`bj-nodeLabel ${isNow || isDone ? "bj-nodeLabelActive" : ""}`}
                    >
                      {stop.mapLabel}
                    </text>
                  </g>
                );
              })}

              {/* Bottom region captions */}
              <text x="110" y="250" textAnchor="middle" className="bj-regionLabel">
                CHECKOUT
              </text>
              <text x="540" y="250" textAnchor="middle" className="bj-regionLabel">
                INSURED NATIONWIDE DISPATCH
              </text>
              <text x="930" y="250" textAnchor="middle" className="bj-regionLabel">
                {stateInfo.name.toUpperCase()}
              </text>
            </svg>
          </div>

          <div className="bj-feed" aria-live="polite">
            <div>
              <p className="bj-stageCount">
                STAGE {activeStage + 1} OF {stops.length}
              </p>
              <h3 className="bj-stageHeading">{current.stageTitle}</h3>
            </div>
            <div className="bj-feedRight">
              <span className="bj-statusCircle" aria-hidden="true">
                ✓
              </span>
              <p className="bj-feedUpdate">{current.update}</p>
            </div>
          </div>

          <div className="bj-steps" role="tablist" aria-label="Order journey stages">
            {stops.map((stop, idx) => {
              const state = idx < activeStage ? "done" : idx === activeStage ? "now" : "pending";
              return (
                <button
                  key={stop.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeStage}
                  data-state={state}
                  onClick={() => selectStage(idx)}
                  className="bj-stepBtn"
                >
                  {stop.shortLabel}
                </button>
              );
            })}
          </div>

          {mode === "firearm" ? (
            <div className="bj-stateInsight">
              <div>
                <span className="bj-statePill">
                  {stateInfo.name} · {stateInfo.pickupBadge}
                </span>
                <h4 className="bj-stateHeadline">{stateInfo.pickupHeadline}</h4>
                <p className="bj-stateDetail">{stateInfo.pickupDetail}</p>
              </div>
              <ul className="bj-checklist">
                {stateInfo.fflChecklist.map((item) => (
                  <li key={item} className="bj-checklistItem">
                    <span className="bj-checkMark" aria-hidden="true">
                      ✓
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="bj-stateInsight">
              <div>
                <span className="bj-statePill">{stateInfo.name} · Direct to Your Door</span>
                <h4 className="bj-stateHeadline">
                  No FFL visit needed for optics, range gear &amp; TNGO Collabs
                </h4>
                <p className="bj-stateDetail">
                  Non-firearm items ship directly to your {stateInfo.name} home or range address
                  with full tracking and TNGO Loyalty Points credited automatically.
                </p>
              </div>
              <ul className="bj-checklist">
                <li className="bj-checklistItem">
                  <span className="bj-checkMark" aria-hidden="true">
                    ✓
                  </span>
                  <span>Direct insured doorstep delivery to {stateInfo.name}</span>
                </li>
                <li className="bj-checklistItem">
                  <span className="bj-checkMark" aria-hidden="true">
                    ✓
                  </span>
                  <span>Automatic TNGO Member discount &amp; Loyalty Points</span>
                </li>
                <li className="bj-checklistItem">
                  <span className="bj-checkMark" aria-hidden="true">
                    ✓
                  </span>
                  <span>Mixed orders split cleanly so gear ships right away</span>
                </li>
              </ul>
            </div>
          )}

          <div className="bj-footerRow">
            <span>
              Click any milestone above to inspect that step, or switch states to compare delivery
              timelines.
            </span>
            {showGuideLink ? (
              <Link href="/shop/ffl-guide" className="bj-guideLink">
                Full Buying &amp; FFL Guide →
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
