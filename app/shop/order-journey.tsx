"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Photo, type PagePhoto } from "../ui/photo-page";
import "./order-journey.css";

/** Where an order goes after checkout, played as one continuous move: the scenes slide past like a
 * camera following the order, while the order itself rides along and changes status. It starts when
 * it comes into view and can be paused. With reduced motion it stands still and each step opens on
 * a click or tap. */

type Scene =
  | { kind: "photo"; photo: PagePhoto }
  /** The order crosses the map to the lit state. Shapes: public/shop-journey/us-map.svg. */
  | { kind: "map"; place: string; state: string; from: number; x: number; y: number };

type Step = {
  title: string;
  body: string;
  status: string;
  detail: string;
  checks?: readonly string[];
  /** Where the order sits, so it never covers the subject of the photo. */
  side: "left" | "low" | "high";
  scene: Scene;
};

type Route = { id: string; label: string; item: string; image: string; steps: readonly Step[] };

const DEALER_STATE =
  "M611.9 363.1L614.2 360.1L612.2 357.3L614.2 357.5L615.1 356.7L613.6 355.9L615.4 354.2L614.7 351.5L615.6 351.5L616.3 352.2L616.9 351.3L641.4 349.5L640.8 345.4L644.8 345.4L644.8 346.1L668.9 343.4L704.2 340.8L719.8 338.7L750.9 334.5L751 334L756 333.4L755.5 334L755.7 339.8L754.2 339.5L752.4 341.1L750.7 345.5L749 346.1L748.6 345.2L747.2 345.2L746.1 345.9L741.8 350.7L740.8 350.5L740.1 348.3L737.8 350.2L737.2 352.1L735.7 351.7L734.6 355.9L731.6 356.5L726.3 361.7L721.1 362.5L719.2 363.8L717 366.7L717.3 369.2L716.1 370.4L713.9 370.3L712.6 371.4L712.7 376.8L689.2 379.7L641.6 384L602.8 386.7L603.1 385.7L604.6 385.9L605.2 383.8L607.1 383.2L605.1 379.7L606.6 377.6L605.8 377L604.7 377.7L604.8 376.8L606.6 375.7L606.9 377.1L607 373.8L607.9 373.5L609.2 374.5L608.4 372.9L610.1 370.8L609 371.2L608.4 369.4L612.7 367.3L611.5 365.7L613.7 365.2Z";
const HOME_STATE =
  "M277.1 237.2L324.8 243.1L361.4 246.5L395.3 249L393.9 271.9L389.7 340.7L372.5 339.4L315.3 334.3L264.6 328Z";

const ROUTES: readonly Route[] = [
  {
    id: "firearm",
    label: "Firearms",
    item: "Bolt-action rifle",
    image: "/shop-journey/rifle.webp",
    steps: [
      {
        title: "Order online",
        body: "Check out and pick a licensed dealer near you.",
        status: "Order placed",
        detail: "Ships to the dealer you picked",
        side: "left",
        scene: {
          kind: "photo",
          photo: {
            name: "journey-order",
            alt: "A bolt-action rifle with a camouflage stock and a scope, on its bipod",
          },
        },
      },
      {
        title: "We ship it to your dealer",
        body: "A firearm never ships to a home address.",
        status: "On its way",
        detail: "Going to your dealer",
        side: "left",
        scene: { kind: "map", place: "Your dealer", state: DEALER_STATE, from: 14, x: 68.6, y: 57 },
      },
      {
        title: "Meet your dealer",
        body: "Bring your photo ID and complete the background check.",
        status: "With your dealer",
        detail: "Ready for you to collect",
        checks: ["Photo ID", "Form 4473", "Background check"],
        side: "left",
        scene: {
          kind: "photo",
          photo: {
            name: "journey-dealer",
            alt: "A smiling, bearded man stands in a gun room with rifles racked on both walls",
          },
        },
      },
      {
        title: "Take it home",
        body: "The dealer hands it over and it is yours.",
        status: "Picked up",
        detail: "Enjoy the range",
        side: "low",
        scene: {
          kind: "photo",
          photo: {
            name: "journey-range",
            alt: "Two shooters in ear and eye protection with their rifles on an outdoor range",
          },
        },
      },
    ],
  },
  {
    id: "gear",
    label: "Optics and gear",
    item: "Rifle scope",
    image: "/shop-journey/scope.webp",
    steps: [
      {
        title: "Order online",
        body: "Check out with your own address. No dealer needed.",
        status: "Order placed",
        detail: "Ships to your address",
        side: "left",
        scene: {
          kind: "photo",
          photo: { name: "journey-optic", alt: "A black rifle scope with target turrets" },
        },
      },
      {
        title: "We ship it to your door",
        body: "Bought with a firearm? Only the firearm goes to the dealer.",
        status: "On its way",
        detail: "Going to your door",
        side: "left",
        scene: { kind: "map", place: "Your door", state: HOME_STATE, from: 84, x: 35.3, y: 41 },
      },
      {
        title: "Put it to work",
        body: "Open the box, mount it up and get out there.",
        status: "Delivered",
        detail: "At your door",
        side: "high",
        scene: {
          kind: "photo",
          photo: {
            name: "journey-door",
            alt: "A hunter with a loaded pack looks through binoculars over green hills",
          },
        },
      },
    ],
  },
];

const STEP_MS = 5000;

function MapScene({ scene, thumb, on }: { scene: Scene; thumb: string; on: boolean }) {
  if (scene.kind !== "map") return null;
  return (
    <div className="ojMap" data-on={on}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/shop-journey/us-map.svg" alt="" width={975} height={610} loading="lazy" />
      <svg viewBox="0 0 975 610" aria-hidden="true">
        <path d={scene.state} />
      </svg>
      <div
        className="ojParcel"
        style={
          {
            "--from-x": `${scene.from}%`,
            "--to-x": `${scene.x}%`,
            "--to-y": `${scene.y}%`,
          } as CSSProperties
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumb} alt="" width={640} height={360} loading="lazy" />
        <span>{scene.place}</span>
      </div>
    </div>
  );
}

export function OrderJourney() {
  const [routeIndex, setRouteIndex] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  /** The visitor has pressed pause or picked a step, so scrolling back does not restart it. */
  const held = useRef(false);

  const route = ROUTES[routeIndex];
  const current = route.steps[step];

  useEffect(() => {
    if (!stage.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) setPlaying(false);
        else if (!held.current) setPlaying(true);
      },
      { threshold: 0.45 },
    );
    seen.observe(stage.current);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setStep((step + 1) % route.steps.length), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, step, route]);

  return (
    <section className="ojSection" aria-labelledby="order-journey-heading">
      <div className="tv-container">
        <div className="ojHead">
          <h2 id="order-journey-heading">How your order gets to you</h2>
          <div className="ojRoutes" role="group" aria-label="What you are buying">
            {ROUTES.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={index === routeIndex}
                onClick={() => {
                  setRouteIndex(index);
                  setStep(0);
                }}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="ojPlay"
              onClick={() => {
                held.current = playing;
                setPlaying(!playing);
              }}
            >
              {playing ? "Pause" : "Play"}
            </button>
          </div>
        </div>

        <div ref={stage} className="ojStage" data-side={current.side}>
          <div className="ojView">
            <div
              key={route.id}
              className="ojTrack"
              style={{ transform: `translateX(-${step * 100}%)` }}
            >
              {route.steps.map((item, index) => (
                <div key={item.title} className="ojScene" aria-hidden={index !== step}>
                  {item.scene.kind === "photo" ? (
                    <Photo photo={item.scene.photo} sizes="(min-width: 1500px) 1440px, 96vw" />
                  ) : (
                    <MapScene scene={item.scene} thumb={route.image} on={index === step} />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="ojOrder">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={route.image} alt="" width={640} height={360} loading="lazy" />
            <div>
              <span>{route.item}</span>
              <strong key={current.status}>{current.status}</strong>
              {current.checks ? (
                <ul>
                  {current.checks.map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
              ) : (
                <span key={current.detail}>{current.detail}</span>
              )}
            </div>
          </div>
        </div>

        <ol className="ojSteps" data-count={route.steps.length}>
          {route.steps.map((item, index) => (
            <li key={item.title}>
              <button
                type="button"
                aria-current={index === step ? "step" : undefined}
                onClick={() => {
                  held.current = true;
                  setPlaying(false);
                  setStep(index);
                }}
              >
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="ojLinks">
          <Link href="/shop/dealers" className="tv-btn-lime">
            Find a dealer
          </Link>
          <Link href="/shop/ffl-guide" className="tv-btn-ghost">
            How buying works
          </Link>
        </div>
      </div>
    </section>
  );
}
