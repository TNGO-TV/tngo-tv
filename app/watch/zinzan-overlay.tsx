"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { dotAt, type ZinzanMoment } from "./zinzan-moment";
import "../figma-layouts/figma-layout.css";
import "./zinzan-overlay.css";

export type ZinzanExperience = {
  moments: ZinzanMoment[];
  addProduct: (sku: string) => Promise<{
    lines: { product_id: string; quantity: number }[];
    startCheckout?: () => Promise<string>;
  }>;
};

// Fractional raster origins supplied by the approved marker artwork. The track
// supplies the center independently on every frame, for every product.
const markerOrigins = [
  [0, 0],
  [0.828125, 0.734375],
  [0.8828125, 0.125],
  [0.25, 0.75],
  [0.125, 0],
];
function paintMarker(button: HTMLButtonElement, x: number, y: number) {
  let nearest = 0;
  let distance = Infinity;
  for (const [index, [px, py]] of markerOrigins.entries()) {
    const dx = x - px - Math.round(x - px);
    const dy = y - py - Math.round(y - py);
    const squared = dx * dx + dy * dy;
    if (squared < distance) {
      nearest = index;
      distance = squared;
    }
  }
  if (button.dataset.paint === String(nearest)) return;
  button.dataset.paint = String(nearest);
  const [px, py] = markerOrigins[nearest];
  button.style.setProperty("--marker-origin-x", -2 - px + "px");
  button.style.setProperty("--marker-origin-y", -2 - py + "px");
  button.style.setProperty("--marker-sprite-x", -32 * nearest + "px");
}

export function ZinzanOverlay({
  mediaRef,
  experience,
  onView,
  panelNodes = {},
  dotNodes,
}: {
  mediaRef: RefObject<HTMLVideoElement | null>;
  experience: ZinzanExperience;
  panelNodes?: Record<string, string>;
  dotNodes?: string[][];
  onView?: (view: "dots" | "detail" | "added" | "cart-error") => void;
}) {
  const [selected, select] = useState<ZinzanMoment | null>(null);
  const [cart, setCart] = useState<"idle" | "pending" | "added" | "error">("idle");
  const [startCheckout, setStartCheckout] = useState<() => Promise<string>>();
  const [checkoutState, setCheckoutState] = useState<"ready" | "pending" | "error">("ready");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const layer = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const checkoutLink = useRef<HTMLAnchorElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const resume = useRef(false);
  const generation = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media || !layer.current) return;
    const dots = Array.from(layer.current.querySelectorAll("button"));
    // Keep the content box in CSS pixels, including fractional 16:9 heights.
    let width = 0;
    let height = 0;
    const place = () => {
      // Use the same centered, fully visible source rectangle as the film element.
      const scale = Math.min(width / media.videoWidth, height / media.videoHeight);
      const w = media.videoWidth * scale,
        h = media.videoHeight * scale;
      experience.moments.forEach((moment, index) => {
        const dot = dots[index],
          point = dotAt(moment, media.currentTime * 1000);
        const x = point && (width - w) / 2 + point.x * w;
        const y = point && (height - h) / 2 + point.y * h;
        if (
          !width ||
          !height ||
          x === null ||
          y === null ||
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          x < 0 ||
          x > width ||
          y < 0 ||
          y > height
        ) {
          dot.hidden = true;
          return;
        }
        dot.hidden = false;
        paintMarker(dot, x, y);
        dot.style.left = Math.round(x * 64) / 64 + "px";
        dot.style.top = Math.round(y * 64) / 64 + "px";
      });
    };
    let frame = 0;
    const tick = () => {
      place();
      if (!media.paused && !media.ended) frame = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      tick();
    };
    const events = ["play", "pause", "seeking", "seeked", "loadedmetadata", "timeupdate", "ended"];
    events.forEach((name) => media.addEventListener(name, update));
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      update();
    });
    resize.observe(media);
    update();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      events.forEach((name) => media.removeEventListener(name, update));
    };
  }, [mediaRef, experience]);

  useEffect(() => {
    const panel = dialog.current;
    if (!selected || !panel) return;
    panel.showModal();
    const viewport = window.visualViewport;
    function fitPanel() {
      if (!panel) return;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const available = bottom - panel.getBoundingClientRect().top - 8;
      panel.style.setProperty("--zinzan-available-height", Math.max(0, available) + "px");
    }
    fitPanel();
    const observer = new ResizeObserver(fitPanel);
    observer.observe(panel);
    observer.observe(document.documentElement);
    window.addEventListener("resize", fitPanel);
    window.addEventListener("scroll", fitPanel);
    viewport?.addEventListener("resize", fitPanel);
    viewport?.addEventListener("scroll", fitPanel);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fitPanel);
      window.removeEventListener("scroll", fitPanel);
      viewport?.removeEventListener("resize", fitPanel);
      viewport?.removeEventListener("scroll", fitPanel);
    };
  }, [selected]);

  useEffect(() => {
    if (cart === "added" || cart === "error") back.current?.focus();
  }, [cart]);

  useEffect(() => {
    onView?.(
      !selected ? "dots" : cart === "added" ? "added" : cart === "error" ? "cart-error" : "detail",
    );
  }, [onView, selected, cart]);

  useEffect(() => {
    if (checkoutUrl) checkoutLink.current?.focus();
  }, [checkoutUrl]);

  async function add() {
    if (!selected || busy.current || cart === "added") return;
    const request = generation.current;
    busy.current = true;
    setCart("pending");
    try {
      const result = await experience.addProduct(selected.product.sku);
      const added = result.lines.some(
        (line) => line.product_id === selected.product.sku && line.quantity > 0,
      );
      if (request === generation.current) {
        setStartCheckout(() => (added ? result.startCheckout : undefined));
        setCart(added ? "added" : "error");
      }
    } catch {
      if (request === generation.current) setCart("error");
    } finally {
      if (request === generation.current) busy.current = false;
    }
  }

  async function checkout() {
    if (!startCheckout || busy.current || checkoutUrl) return;
    const request = generation.current;
    busy.current = true;
    setCheckoutState("pending");
    try {
      const url = await startCheckout();
      if (request === generation.current) setCheckoutUrl(url);
    } catch {
      if (request === generation.current) setCheckoutState("error");
    } finally {
      if (request === generation.current) busy.current = false;
    }
  }

  return (
    <>
      <div ref={layer} className="zinzanDots">
        {experience.moments.map((moment, index) => (
          <button
            key={moment.id}
            type="button"
            hidden
            aria-label={moment.product.name}
            data-tv-focus=""
            onClick={(event) => {
              opener.current = event.currentTarget;
              const media = mediaRef.current;
              resume.current = !!media && !media.paused;
              media?.pause();
              select(moment);
              setCart("idle");
              setStartCheckout(undefined);
              setCheckoutState("ready");
              setCheckoutUrl("");
            }}
          >
            <span className="zinzanDotVisual" data-figma-node={dotNodes?.[index]?.[0]}>
              <span className="zinzanDotRing" data-figma-node={dotNodes?.[index]?.[1]}>
                <span className="zinzanDotCenter" data-figma-node={dotNodes?.[index]?.[2]} />
              </span>
            </span>
          </button>
        ))}
      </div>
      {selected && (
        <dialog
          data-figma-node={panelNodes.panel}
          ref={dialog}
          className="zinzanDetail"
          aria-label={selected.product.name}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              const controls = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, a[href]"),
              );
              const index = controls.indexOf(document.activeElement as HTMLElement);
              event.preventDefault();
              controls[
                Math.max(
                  0,
                  Math.min(controls.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)),
                )
              ]?.focus();
            }
            if (["Backspace", "BrowserBack", "GoBack"].includes(event.key)) {
              event.preventDefault();
              dialog.current?.close();
            }
          }}
          onClose={() => {
            generation.current++;
            busy.current = false;
            select(null);
            const media = mediaRef.current;
            if (opener.current && !opener.current.hidden) opener.current.focus();
            else media?.parentElement?.focus();
            if (resume.current) void media?.play().catch(() => {});
          }}
        >
          <div className="zinzanPanelHeader">
            <span data-figma-node={panelNodes.heading} data-figma-bound-content="cms-text">
              <span className="zinzanPanelInk">{selected.product.sku}</span>
            </span>
            <button
              type="button"
              ref={back}
              data-figma-node={panelNodes.dismiss}
              aria-label="Back to video"
              data-tv-focus=""
              onClick={() => dialog.current?.close()}
            >
              <span
                aria-hidden="true"
                className="zinzanDismissGlyph"
                data-figma-node={panelNodes.dismissGlyph}
              >
                ×
              </span>
            </button>
          </div>
          {cart !== "error" && (
            <div className="zinzanMedia" data-figma-node={panelNodes.Media}>
              {selected.product.image_url ? (
                <img src={selected.product.image_url} alt="" />
              ) : (
                <>
                  <span
                    className="zinzanImageBadge"
                    data-figma-node={panelNodes["Slot type"]}
                    style={{ visibility: "hidden" }}
                  >
                    <span data-figma-node={panelNodes.badgeLabel}>
                      <span className="figmaExactText zinzanSlotInk" />
                    </span>
                  </span>
                  <span data-figma-node={panelNodes["Image 4:5 · 1080×1350"]}>
                    <span className="figmaExactText zinzanSlotInk" />
                  </span>
                </>
              )}
            </div>
          )}
          <strong data-figma-node={panelNodes.Title} data-figma-bound-content="cms-text">
            <span className="zinzanPanelInk">{selected.product.name}</span>
          </strong>
          <span
            className="zinzanPrice"
            data-figma-node={panelNodes.Price}
            data-figma-bound-content="cms-text"
          >
            <span className="zinzanPanelInk">
              {selected.product.price.amount} {selected.product.price.currency}
            </span>
          </span>
          <div
            role="status"
            data-cart={cart}
            data-figma-node={
              cart === "error"
                ? panelNodes["The store’s cart could not be updated."]
                : cart === "added"
                  ? panelNodes.Frame
                  : undefined
            }
          >
            {cart === "error" ? (
              <span className="zinzanPanelInk">The store’s cart could not be updated.</span>
            ) : cart === "added" ? (
              <>
                <span className="zinzanCheck" aria-hidden="true" data-figma-node={panelNodes.check}>
                  <span data-figma-node={panelNodes.checkBox}>
                    <svg
                      data-figma-node={panelNodes.checkPath}
                      width="14"
                      height="10"
                      viewBox="0 0 14 10"
                      overflow="visible"
                    >
                      <path
                        d="M0 5 5 10 14 0"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </svg>
                  </span>
                </span>
                <span data-figma-node={panelNodes["Added to cart."]}>
                  <span className="zinzanPanelInk">Added to cart.</span>
                </span>
              </>
            ) : (
              ""
            )}
          </div>
          {cart === "added" &&
            startCheckout &&
            (checkoutUrl ? (
              <a ref={checkoutLink} href={checkoutUrl} data-tv-focus="">
                Continue to checkout
              </a>
            ) : (
              <button
                type="button"
                data-tv-focus=""
                aria-disabled={checkoutState === "pending"}
                onClick={() => void checkout()}
              >
                <span>
                  {checkoutState === "error"
                    ? "Retry checkout"
                    : checkoutState === "pending"
                      ? "Starting checkout…"
                      : "Start checkout"}
                </span>
              </button>
            ))}
          {cart !== "added" && (
            <button
              type="button"
              data-tv-focus=""
              data-figma-node={panelNodes.Button}
              disabled={cart === "pending"}
              onClick={() => void add()}
            >
              <span data-figma-node={panelNodes.Label}>
                {cart === "error" ? "Try again" : "Add to cart"}
              </span>
            </button>
          )}
        </dialog>
      )}
    </>
  );
}
