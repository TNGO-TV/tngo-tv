"use client";

import React, { useId, useRef, useState } from "react";
import Link from "next/link";
import "./order-journey.css";

/** Customer fulfilment journey: one clean US route map taking half the page width on the left,
 * paired with accessible step tabs on the right explaining FFL firearm transfers and direct gear
 * delivery. No oversized photos, auto-playing slideshows, or floating overlays covering the map. */

type JourneyStep = {
  id: string;
  shortLabel: string;
  title: string;
  summary: string;
  mapCaption: string;
  checks?: readonly string[];
};

type JourneyRoute = {
  id: "firearm" | "gear";
  label: string;
  stateName: string;
  /** State polygon path from public/shop-journey/us-map.svg (975x610 viewBox). */
  statePath: string;
  origin: { x: number; y: number; label: string };
  dest: { x: number; y: number; label: string };
  curveControl: { x: number; y: number };
  steps: readonly JourneyStep[];
};

const TENNESSEE_PATH =
  "M611.9 363.1L614.2 360.1L612.2 357.3L614.2 357.5L615.1 356.7L613.6 355.9L615.4 354.2L614.7 351.5L615.6 351.5L616.3 352.2L616.9 351.3L641.4 349.5L640.8 345.4L644.8 345.4L644.8 346.1L668.9 343.4L704.2 340.8L719.8 338.7L750.9 334.5L751 334L756 333.4L755.5 334L755.7 339.8L754.2 339.5L752.4 341.1L750.7 345.5L749 346.1L748.6 345.2L747.2 345.2L746.1 345.9L741.8 350.7L740.8 350.5L740.1 348.3L737.8 350.2L737.2 352.1L735.7 351.7L734.6 355.9L731.6 356.5L726.3 361.7L721.1 362.5L719.2 363.8L717 366.7L717.3 369.2L716.1 370.4L713.9 370.3L712.6 371.4L712.7 376.8L689.2 379.7L641.6 384L602.8 386.7L603.1 385.7L604.6 385.9L605.2 383.8L607.1 383.2L605.1 379.7L606.6 377.6L605.8 377L604.7 377.7L604.8 376.8L606.6 375.7L606.9 377.1L607 373.8L607.9 373.5L609.2 374.5L608.4 372.9L610.1 370.8L609 371.2L608.4 369.4L612.7 367.3L611.5 365.7L613.7 365.2Z";

const COLORADO_PATH =
  "M277.1 237.2L324.8 243.1L361.4 246.5L395.3 249L393.9 271.9L389.7 340.7L372.5 339.4L315.3 334.3L264.6 328Z";

const ROUTES: readonly JourneyRoute[] = [
  {
    id: "firearm",
    label: "Firearms (FFL)",
    stateName: "Your state",
    statePath: TENNESSEE_PATH,
    origin: { x: 184, y: 270, label: "TNGO fulfillment" },
    dest: { x: 676, y: 361, label: "Local FFL dealer" },
    curveControl: { x: 432, y: 158 },
    steps: [
      {
        id: "order",
        shortLabel: "1. Order",
        title: "Build and order online",
        summary:
          "Place your order online and choose a licensed local FFL dealer near your zip code at checkout.",
        mapCaption: "Order confirmed · Licensed FFL dealer selected",
      },
      {
        id: "ship",
        shortLabel: "2. Ship to FFL",
        title: "Ships to your local FFL",
        summary:
          "Firearms never ship to a home address. We pack, insure, and ship your firearm straight to your chosen dealer with full tracking.",
        mapCaption: "In transit · Insured delivery directly to your FFL",
      },
      {
        id: "transfer",
        shortLabel: "3. ID & 4473",
        title: "Verify ID & Form 4473 at pickup",
        summary:
          "Your dealer contacts you when your firearm arrives. Bring a valid government photo ID to complete ATF Form 4473 and the NICS background check.",
        mapCaption: "At your dealer · Complete Form 4473 and background check",
        checks: ["Valid government photo ID", "ATF Form 4473", "NICS background check"],
      },
      {
        id: "pickup",
        shortLabel: "4. Pickup",
        title: "Take it home",
        summary:
          "Once your transfer clears, your dealer hands over your firearm and you are ready for the range or field.",
        mapCaption: "Transfer complete · Ready for the range",
      },
    ],
  },
  {
    id: "gear",
    label: "Optics & gear",
    stateName: "Your state",
    statePath: COLORADO_PATH,
    origin: { x: 758, y: 278, label: "TNGO fulfillment" },
    dest: { x: 332, y: 292, label: "Your door" },
    curveControl: { x: 545, y: 162 },
    steps: [
      {
        id: "order",
        shortLabel: "1. Order",
        title: "Order online",
        summary:
          "Check out with your home or range address. Optics, mounts, packs, and apparel require no FFL dealer.",
        mapCaption: "Order confirmed · No FFL required",
      },
      {
        id: "ship",
        shortLabel: "2. Direct ship",
        title: "Ships straight to your door",
        summary:
          "Tracked delivery directly to your address. Ordering gear alongside a firearm? Only the firearm goes to the FFL.",
        mapCaption: "In transit · Direct carrier delivery to your address",
      },
      {
        id: "ready",
        shortLabel: "3. Deliver",
        title: "Unbox and mount up",
        summary: "Arrives directly at your door so you can mount up and head out.",
        mapCaption: "Delivered · Ready for the field",
      },
    ],
  },
];

export function OrderJourney() {
  const baseId = useId();
  const [routeIndex, setRouteIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const route = ROUTES[routeIndex];
  const current = route.steps[stepIndex] ?? route.steps[0];
  const isInTransit = stepIndex >= 1;
  const isArrived = stepIndex >= 2;
  const isComplete = stepIndex === route.steps.length - 1;

  const arcPath = `M ${route.origin.x} ${route.origin.y} Q ${route.curveControl.x} ${route.curveControl.y} ${route.dest.x} ${route.dest.y}`;

  function selectStep(nextIndex: number, moveFocus = false) {
    const clamped = (nextIndex + route.steps.length) % route.steps.length;
    setStepIndex(clamped);
    if (moveFocus) {
      const target = tabRefs.current[clamped];
      target?.focus();
      target?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectStep(stepIndex + 1, true);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectStep(stepIndex - 1, true);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectStep(0, true);
    } else if (event.key === "End") {
      event.preventDefault();
      selectStep(route.steps.length - 1, true);
    }
  }

  return (
    <section className="ojSection" aria-labelledby="order-journey-heading">
      <div className="tv-container">
        <div className="ojGrid">
          {/* Left 50%: single clean US route map showing the journey without oversized overlays */}
          <div className="ojMapCol">
            <div className="ojMapStage">
              <div className="ojMapCanvas">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/shop-journey/us-map.svg"
                  alt="United States delivery map"
                  width={975}
                  height={610}
                  loading="lazy"
                />
                <svg
                  className="ojMapOverlay"
                  viewBox="0 0 975 610"
                  aria-hidden="true"
                  focusable="false"
                >
                  {/* Destination state cleanly lit with nothing covering it */}
                  <path
                    d={route.statePath}
                    className="ojStateHighlight"
                    data-lit={isInTransit ? "true" : "false"}
                  />

                  {/* Clean vector route curve from fulfillment origin to destination */}
                  <path
                    d={arcPath}
                    className="ojRoutePath"
                    data-state={isArrived ? "arrived" : isInTransit ? "transit" : "order"}
                  />

                  {/* Origin fulfillment marker */}
                  <g transform={`translate(${route.origin.x}, ${route.origin.y})`}>
                    {stepIndex === 0 ? <circle r="13" className="ojPinRing" /> : null}
                    <circle r="6" className="ojOriginDot" />
                  </g>

                  {/* Destination waypoint marker (compact pin, never covers the state) */}
                  <g transform={`translate(${route.dest.x}, ${route.dest.y})`}>
                    {isArrived ? <circle r="14" className="ojPinRingDest" /> : null}
                    <circle r="7" className={isComplete ? "ojDestDotComplete" : "ojDestDot"} />
                    <circle r="2.5" className="ojDestCore" />
                  </g>
                </svg>
              </div>

              <div className="ojMapBar">
                <span className="ojMapStepBadge">
                  Step {stepIndex + 1} of {route.steps.length}
                </span>
                <span className="ojMapCaption">{current.mapCaption}</span>
              </div>
            </div>
          </div>

          {/* Right 50%: route switcher, accessible step tabs, explanation, and FFL links */}
          <div className="ojContentCol">
            <div className="ojHeader">
              <div>
                <p className="ojEyebrow">Fulfilment &amp; FFL transfer</p>
                <h2 id="order-journey-heading">How your order gets to you</h2>
              </div>
              <div className="ojRouteSwitch" role="group" aria-label="Order type">
                {ROUTES.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className="ojRouteBtn"
                    aria-pressed={idx === routeIndex}
                    onClick={() => {
                      setRouteIndex(idx);
                      setStepIndex(0);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="ojTabList"
              role="tablist"
              aria-label="Order journey steps"
              onKeyDown={handleTabKeyDown}
            >
              {route.steps.map((step, idx) => {
                const selected = idx === stepIndex;
                return (
                  <button
                    key={`${route.id}-${step.id}`}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    id={`${baseId}-tab-${route.id}-${step.id}`}
                    type="button"
                    role="tab"
                    className="ojTab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectStep(idx)}
                  >
                    {step.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="ojPanelStack">
              {route.steps.map((step, idx) => {
                const selected = idx === stepIndex;
                return (
                  <div
                    key={`${route.id}-panel-${step.id}`}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-${route.id}-${step.id}`}
                    hidden={!selected}
                    tabIndex={selected ? 0 : undefined}
                    className="ojPanel"
                  >
                    <div className="ojPanelInner">
                      <h3>{step.title}</h3>
                      <p>{step.summary}</p>
                      {step.checks ? (
                        <ul className="ojChecks">
                          {step.checks.map((check) => (
                            <li key={check}>{check}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="ojActions">
              <Link href="/shop/dealers" className="tv-btn-lime">
                Find a local FFL
              </Link>
              <Link href="/shop/ffl-guide" className="tv-btn-ghost">
                How FFL transfer works
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
