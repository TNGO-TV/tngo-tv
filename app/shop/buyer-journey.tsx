"use client";

import React, { useState } from "react";
import Link from "next/link";
import { US_STATE_JOURNEYS, getStateJourney } from "../../lib/domain/shop-state-journey";
import "./buyer-journey.css";
import { Glyph } from "../ui/glyph";

type JourneyMode = "firearm" | "gear";

type JourneyStop = { id: string; title: string; text: string };

/** Stop centres, matching the five equal columns of the step row beneath the line. */
const STOP_X = [104, 312, 520, 728, 936] as const;

function buildStops(mode: JourneyMode, stateName: string, pickupNote: string): JourneyStop[] {
  if (mode === "gear") {
    return [
      { id: "placed", title: "Order", text: "You check out and get an order confirmation." },
      { id: "packed", title: "Packed", text: "Your order is packed for shipping." },
      { id: "transit", title: "Shipped", text: "It ships to the address on your order." },
      { id: "local", title: "In your state", text: `It reaches ${stateName} for delivery.` },
      { id: "ready", title: "Delivered", text: "No dealer visit is needed for gear." },
    ];
  }
  return [
    { id: "placed", title: "Order", text: "You check out and get an order confirmation." },
    {
      id: "ffl",
      title: "Dealer",
      text: `You choose a licensed dealer (FFL) in ${stateName} to receive the firearm.`,
    },
    {
      id: "shipped",
      title: "Shipped",
      text: "The firearm ships to that dealer, not to your home.",
    },
    { id: "pickup", title: "Pickup", text: pickupNote },
    { id: "range", title: "Yours", text: "Once the transfer is approved, you take it home." },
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

  const stateInfo = getStateJourney(stateCode);
  const stops = buildStops(mode, stateInfo.name, stateInfo.pickupDetail);
  const current = stops[activeStage] ?? stops[0];

  return (
    <section id="buyer-journey" className="bj-section" aria-labelledby="buyer-journey-heading">
      <div className="tv-container">
        <div className="bj-headRow">
          <div>
            <h2 id="buyer-journey-heading" className="bj-title">
              How an order reaches you
            </h2>
          </div>
          <p className="bj-lede">
            Firearms go to a licensed dealer near you. Everything else ships to your address. Choose
            your state to see how pickup works there.
          </p>
        </div>

        <div className="bj-card">
          <div className="bj-toolbar">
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
                  Firearms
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
                  Optics and gear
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
                  }}
                >
                  {US_STATE_JOURNEYS.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="bj-mapWrap">
            <svg
              viewBox="0 0 1040 40"
              className="bj-mapSvg"
              role="img"
              aria-label={`Step ${activeStage + 1} of 5: ${current.title}`}
            >
              <line x1="104" y1="20" x2="936" y2="20" stroke="#4A4F55" strokeWidth="2" />
              <line
                x1="104"
                y1="20"
                x2={STOP_X[activeStage]}
                y2="20"
                stroke="#C6D92C"
                strokeWidth="3"
              />
              {stops.map((stop, idx) => (
                <circle
                  key={stop.id}
                  className="bj-nodeGroup"
                  onClick={() => setActiveStage(idx)}
                  cx={STOP_X[idx]}
                  cy="20"
                  r={idx === activeStage ? 11 : 8}
                  fill={idx <= activeStage ? "#C6D92C" : "#111315"}
                  stroke={idx <= activeStage ? "#C6D92C" : "#FFFFFF"}
                  strokeWidth="2.5"
                />
              ))}
            </svg>
          </div>

          <div className="bj-steps" role="tablist" aria-label="Order steps">
            {stops.map((stop, idx) => {
              const state = idx < activeStage ? "done" : idx === activeStage ? "now" : "pending";
              return (
                <button
                  key={stop.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeStage}
                  data-state={state}
                  onClick={() => setActiveStage(idx)}
                  className="bj-stepBtn"
                >
                  {stop.title}
                </button>
              );
            })}
          </div>

          <div className="bj-feed" aria-live="polite">
            <h3 className="bj-stageHeading">{current.title}</h3>
            <p className="bj-feedUpdate">{current.text}</p>
          </div>

          {mode === "firearm" ? (
            <div className="bj-stateInsight">
              <div>
                <span className="bj-statePill">{stateInfo.pickupBadge}</span>
                <h4 className="bj-stateHeadline">{stateInfo.pickupHeadline}</h4>
                <p className="bj-stateDetail">{stateInfo.pickupDetail}</p>
              </div>
              <ul className="bj-checklist">
                {stateInfo.fflChecklist.map((item) => (
                  <li key={item} className="bj-checklistItem">
                    <span className="bj-checkMark" aria-hidden="true">
                      <Glyph name="check" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="bj-stateInsight">
              <div>
                <span className="bj-statePill">Ships to you</span>
                <h4 className="bj-stateHeadline">No dealer visit in {stateInfo.name}</h4>
                <p className="bj-stateDetail">
                  Optics, accessories and apparel ship to the address on your order. If you also buy
                  a firearm, only the firearm goes to the dealer.
                </p>
              </div>
            </div>
          )}

          <div className="bj-footerRow">
            <span>
              State rules change. Your dealer has the final word on what you need to bring.
            </span>
            {showGuideLink ? (
              <Link href="/shop/ffl-guide" className="bj-guideLink">
                How buying works
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
