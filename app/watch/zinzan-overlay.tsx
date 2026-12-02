"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { dotAt, type ZinzanMoment } from "./zinzan-moment";
import "./zinzan-overlay.css";

export type ZinzanExperience = {
  moments: ZinzanMoment[];
  addProduct: (sku: string) => Promise<{ lines: { product_id: string; quantity: number }[] }>;
};

export function ZinzanOverlay({
  mediaRef,
  experience,
}: {
  mediaRef: RefObject<HTMLVideoElement | null>;
  experience: ZinzanExperience;
}) {
  const [selected, select] = useState<ZinzanMoment | null>(null);
  const [cart, setCart] = useState<"idle" | "pending" | "added" | "error">("idle");
  const layer = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const resume = useRef(false);
  const generation = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media || !layer.current) return;
    const dots = Array.from(layer.current.querySelectorAll("button"));
    const place = () => {
      const scale = Math.max(
        media.clientWidth / media.videoWidth,
        media.clientHeight / media.videoHeight,
      );
      const w = media.videoWidth * scale,
        h = media.videoHeight * scale;
      experience.moments.forEach((moment, index) => {
        const dot = dots[index],
          point = dotAt(moment, media.currentTime * 1000);
        const x = point && (media.clientWidth - w) / 2 + point.x * w;
        const y = point && (media.clientHeight - h) / 2 + point.y * h;
        dot.hidden =
          x === null ||
          y === null ||
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          x < 0 ||
          x > media.clientWidth ||
          y < 0 ||
          y > media.clientHeight;
        if (!dot.hidden) {
          dot.style.left = x + "px";
          dot.style.top = y + "px";
        }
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
    const resize = new ResizeObserver(update);
    resize.observe(media);
    update();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      events.forEach((name) => media.removeEventListener(name, update));
    };
  }, [mediaRef, experience]);

  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);

  useEffect(() => {
    if (cart === "added") back.current?.focus();
  }, [cart]);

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
      if (request === generation.current) setCart(added ? "added" : "error");
    } catch {
      if (request === generation.current) setCart("error");
    } finally {
      if (request === generation.current) busy.current = false;
    }
  }

  return (
    <>
      <div ref={layer} className="zinzanDots">
        {experience.moments.map((moment) => (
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
            }}
          />
        ))}
      </div>
      {selected && (
        <dialog
          ref={dialog}
          className="zinzanDetail"
          aria-label={selected.product.name}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              const controls = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
              );
              const index = controls.indexOf(document.activeElement as HTMLButtonElement);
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
          <button
            type="button"
            ref={back}
            aria-label="Back to video"
            data-tv-focus=""
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
          {cart !== "error" && (
            <div className="zinzanMedia">
              {selected.product.image_url ? (
                <img src={selected.product.image_url} alt="" />
              ) : (
                <>
                  <span className="zinzanImageBadge">IMAGE</span>
                  <span>Image 4:5 · 1080×1350</span>
                </>
              )}
            </div>
          )}
          <strong>{selected.product.name}</strong>
          <span className="zinzanPrice">
            {selected.product.price.amount} {selected.product.price.currency}
          </span>
          <div role="status">
            {cart === "error"
              ? "The store’s cart could not be updated."
              : cart === "added"
                ? "Added to cart."
                : ""}
          </div>
          {cart !== "added" && (
            <button
              type="button"
              data-tv-focus=""
              disabled={cart === "pending"}
              onClick={() => void add()}
            >
              {cart === "error" ? "Try again" : "Add to cart"}
            </button>
          )}
        </dialog>
      )}
    </>
  );
}
