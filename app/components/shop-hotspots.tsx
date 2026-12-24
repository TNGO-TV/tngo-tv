"use client";

import React, { useEffect, useId, useState } from "react";
import type { PublicHotspotPin, PublicHotspotScene } from "../../lib/domain/shop-hotspots";
import { shopMoney } from "../../lib/domain/shop-money";
import { addToBag } from "../shop/add-to-bag";
import Link from "../visitor-navigation";
import "./shop-hotspots.css";

type BagState = "idle" | "adding" | "added" | "error";

type ShopHotspotsProps = {
  scenes: PublicHotspotScene[];
  heading?: string;
};

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M7 2V12M2 7H12" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="square"
      />
    </svg>
  );
}

function ChevronIcon({ direction }: { direction: "prev" | "next" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d={direction === "prev" ? "M10 3.5L5.5 8L10 12.5" : "M6 3.5L10.5 8L6 12.5"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="square"
      />
    </svg>
  );
}

function HotspotProductCard({
  pin,
  bagState,
  bagError,
  onAdd,
  onClose,
}: {
  pin: PublicHotspotPin;
  bagState: BagState;
  bagError?: string;
  onAdd: (pin: PublicHotspotPin) => void;
  onClose: (pinId: string) => void;
}) {
  const { product } = pin;
  const inStock = product.stock > 0;
  const metaParts: string[] = [];
  if (inStock) {
    metaParts.push(product.stock <= 5 ? `Only ${product.stock} left` : "In stock");
  } else {
    metaParts.push("Out of stock");
  }
  if (product.requiresFfl) metaParts.push("Ships to FFL");

  return (
    <div className="tngoHotspotCardBody">
      <div className="tngoHotspotCardTop">
        <Link prefetch={false} href={product.href} className="tngoHotspotThumbLink">
          {product.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.image}
              alt={product.title}
              width={64}
              height={64}
              className="tngoHotspotThumb"
              loading="lazy"
            />
          ) : (
            <span className="tngoHotspotThumbEmpty" aria-hidden="true" />
          )}
        </Link>
        <div className="tngoHotspotInfo">
          {product.brand || pin.label ? (
            <p className="tngoHotspotBrand">{product.brand || pin.label}</p>
          ) : null}
          <Link prefetch={false} href={product.href} className="tngoHotspotProductLink">
            {product.title}
          </Link>
          <div className="tngoHotspotPrices">
            <strong className="tngoHotspotPrice">
              {shopMoney(product.priceMinor, product.currency)}
            </strong>
            {product.compareAtMinor && product.compareAtMinor > product.priceMinor ? (
              <s className="tngoHotspotCompare">
                {shopMoney(product.compareAtMinor, product.currency)}
              </s>
            ) : null}
          </div>
          <p className="tngoHotspotMeta">{metaParts.join(" · ")}</p>
        </div>
        <button
          type="button"
          className="tngoHotspotCardClose"
          aria-label={`Close ${product.title}`}
          onClick={() => onClose(pin.id)}
        >
          <CloseIcon />
        </button>
      </div>

      {bagError ? (
        <p className="tngoHotspotError" role="alert">
          {bagError}
        </p>
      ) : null}

      <div className="tngoHotspotCardActions">
        {!inStock ? (
          <Link prefetch={false} href={product.href} className="tngoHotspotGhostBtn">
            View product
          </Link>
        ) : bagState === "added" ? (
          <Link prefetch={false} href="/shop/cart" className="tngoHotspotAddedBtn">
            Added · View bag
          </Link>
        ) : (
          <button
            type="button"
            className="tngoHotspotCtaBtn"
            disabled={bagState === "adding"}
            onClick={() => onAdd(pin)}
          >
            {bagState === "adding" ? "Adding…" : "Add to cart"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Interactive Shop-the-Build hotspot stage with floating product cards and direct Add to cart. */
export function ShopHotspots({ scenes, heading }: ShopHotspotsProps) {
  const headingId = useId();
  const [sceneIndex, setSceneIndex] = useState(0);
  const [productsVisible, setProductsVisible] = useState(true);
  const [openPinIds, setOpenPinIds] = useState<Record<string, boolean>>({});
  const [bagStates, setBagStates] = useState<Record<string, BagState>>({});
  const [bagErrors, setBagErrors] = useState<Record<string, string>>({});

  const safeIndex = scenes.length > 0 ? Math.min(sceneIndex, scenes.length - 1) : 0;
  const activeScene = scenes[safeIndex] ?? null;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenPinIds({});
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!activeScene) return null;

  function selectScene(nextIndex: number) {
    const wrapped = (nextIndex + scenes.length) % scenes.length;
    setSceneIndex(wrapped);
    setOpenPinIds({});
    setProductsVisible(true);
  }

  function togglePin(pinId: string) {
    setOpenPinIds((prev) => ({
      ...prev,
      [pinId]: !prev[pinId],
    }));
  }

  function closePin(pinId: string) {
    setOpenPinIds((prev) => {
      if (!prev[pinId]) return prev;
      const next = { ...prev };
      delete next[pinId];
      return next;
    });
  }

  function toggleProductsLayer() {
    setProductsVisible((prev) => {
      if (prev) setOpenPinIds({});
      return !prev;
    });
  }

  async function handleAdd(pin: PublicHotspotPin) {
    const { id, href } = pin.product;
    setBagStates((prev) => ({ ...prev, [id]: "adding" }));
    setBagErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const outcome = await addToBag(id);
      if (outcome === "sign_in") {
        window.location.assign(href);
        return;
      }
      setBagStates((prev) => ({ ...prev, [id]: "added" }));
    } catch (error) {
      setBagStates((prev) => ({ ...prev, [id]: "error" }));
      setBagErrors((prev) => ({
        ...prev,
        [id]: error instanceof Error ? error.message : "Could not add item to bag.",
      }));
    }
  }

  const openPins = productsVisible
    ? activeScene.pins.filter((pin) => Boolean(openPinIds[pin.id]))
    : [];

  return (
    <section className="tngoHotspotSection" aria-labelledby={headingId}>
      <div className="tv-container">
        <div className="tngoHotspotHeader">
          <div className="tngoHotspotHeadingGroup">
            <h2 id={headingId} className="tngoHotspotTitle">
              {heading || activeScene.title}
            </h2>
            {heading && activeScene.title !== heading ? (
              <p className="tngoHotspotSceneLabel">{activeScene.title}</p>
            ) : null}
            {activeScene.subtitle ? (
              <p className="tngoHotspotSubtitle">{activeScene.subtitle}</p>
            ) : null}
          </div>

          {scenes.length > 1 ? (
            <div className="tngoHotspotSwitcher" role="group" aria-label="Build scenes">
              <div className="tngoHotspotPills">
                {scenes.map((scene, index) => (
                  <button
                    key={scene.id}
                    type="button"
                    className={`tngoHotspotPill${index === safeIndex ? " tngoHotspotPill--active" : ""}`}
                    aria-pressed={index === safeIndex}
                    onClick={() => selectScene(index)}
                  >
                    {scene.title}
                  </button>
                ))}
              </div>
              <div className="tngoHotspotArrows">
                <button
                  type="button"
                  className="tngoHotspotArrowBtn"
                  aria-label="Previous build"
                  onClick={() => selectScene(safeIndex - 1)}
                >
                  <ChevronIcon direction="prev" />
                </button>
                <button
                  type="button"
                  className="tngoHotspotArrowBtn"
                  aria-label="Next build"
                  onClick={() => selectScene(safeIndex + 1)}
                >
                  <ChevronIcon direction="next" />
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="tngoHotspotStage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeScene.image}
            alt={activeScene.imageAlt || activeScene.title}
            className="tngoHotspotImage"
            width={1920}
            height={1080}
          />

          {productsVisible ? (
            <div className="tngoHotspotPinsLayer">
              {activeScene.pins.map((pin) => {
                const isOpen = Boolean(openPinIds[pin.id]);
                const verticalClass =
                  pin.yPct > 55 ? "tngoHotspotPopover--above" : "tngoHotspotPopover--below";
                const horizontalClass =
                  pin.xPct < 22
                    ? "tngoHotspotPopover--left"
                    : pin.xPct > 78
                      ? "tngoHotspotPopover--right"
                      : "tngoHotspotPopover--center";

                return (
                  <div
                    key={pin.id}
                    className={`tngoHotspotPinAnchor${isOpen ? " tngoHotspotPinAnchor--open" : ""}`}
                    style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                  >
                    <button
                      type="button"
                      className={`tngoHotspotPinBtn${isOpen ? " tngoHotspotPinBtn--active" : ""}`}
                      aria-expanded={isOpen}
                      aria-label={
                        isOpen
                          ? `Hide ${pin.label || pin.product.title}`
                          : `Show ${pin.label || pin.product.title}`
                      }
                      onClick={() => togglePin(pin.id)}
                    >
                      <span className="tngoHotspotPinDot">
                        {isOpen ? <CloseIcon /> : <PlusIcon />}
                      </span>
                    </button>

                    {isOpen ? (
                      <div
                        className={`tngoHotspotPopover ${verticalClass} ${horizontalClass}`}
                        role="region"
                        aria-label={pin.product.title}
                      >
                        <HotspotProductCard
                          pin={pin}
                          bagState={bagStates[pin.product.id] ?? "idle"}
                          bagError={bagErrors[pin.product.id]}
                          onAdd={handleAdd}
                          onClose={closePin}
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          <button
            type="button"
            className="tngoHotspotToggleBtn"
            aria-pressed={productsVisible}
            onClick={toggleProductsLayer}
          >
            <span className="tngoHotspotToggleIcon">
              {productsVisible ? <CloseIcon /> : <PlusIcon />}
            </span>
            <span>{productsVisible ? "Hide products" : "Show products"}</span>
          </button>
        </div>

        {openPins.length > 0 ? (
          <div className="tngoHotspotMobileStrip" aria-label="Selected build products">
            {openPins.map((pin) => (
              <div key={pin.id} className="tngoHotspotMobileCard">
                <HotspotProductCard
                  pin={pin}
                  bagState={bagStates[pin.product.id] ?? "idle"}
                  bagError={bagErrors[pin.product.id]}
                  onAdd={handleAdd}
                  onClose={closePin}
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
