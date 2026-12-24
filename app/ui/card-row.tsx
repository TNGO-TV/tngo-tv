"use client";

import React, { useEffect, useRef, useState, type ReactNode } from "react";

/** One row of cards that moves by swiping, by dragging with the mouse, with the trackpad, with the
 * arrow buttons or by tabbing through the cards. It has no scroll bar. The arrows show only while
 * there are more cards than fit. */
export function CardRow({
  label,
  columns,
  children,
}: {
  label: string;
  /** Cards side by side on a wide screen. A fraction leaves the next card partly in view. */
  columns: number;
  children: ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const update = () =>
      setEnds({
        start: el.scrollLeft <= 1,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
      });
    let from: { x: number; left: number } | null = null;
    let dragged = false;
    const down = (event: PointerEvent) => {
      dragged = false;
      if (event.pointerType === "mouse" && event.button === 0)
        from = { x: event.clientX, left: el.scrollLeft };
    };
    const move = (event: PointerEvent) => {
      if (!from) return;
      const distance = event.clientX - from.x;
      if (!dragged && Math.abs(distance) < 6) return;
      dragged = true;
      el.dataset.dragging = "true";
      el.scrollLeft = from.left - distance;
    };
    const up = () => {
      from = null;
      delete el.dataset.dragging;
    };
    // Letting go after a drag must not open the card under the pointer.
    const click = (event: MouseEvent) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      dragged = false;
    };
    // Tabbing to a card brings all of it into view; snapping alone can leave its edge cut off.
    const focus = (event: FocusEvent) => {
      const link = event.target as HTMLElement;
      if (link.matches(":focus-visible"))
        link.closest("li")?.scrollIntoView({ block: "nearest", inline: "start" });
    };
    const noGhost = (event: DragEvent) => event.preventDefault();
    const size = new ResizeObserver(update);
    size.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    el.addEventListener("focusin", focus);
    el.addEventListener("dragstart", noGhost);
    return () => {
      size.disconnect();
      el.removeEventListener("scroll", update);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("focusin", focus);
      el.removeEventListener("dragstart", noGhost);
    };
  }, []);

  const step = (direction: 1 | -1) => {
    const el = row.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (!el || !card) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({
      left: direction * (card.offsetWidth + 24),
      behavior: reduced ? "auto" : "smooth",
    });
  };

  return (
    <div className="cardRow" data-more={columns % 1 > 0 || undefined}>
      {ends.start && ends.end ? null : (
        <div className="cardRowArrows">
          {([-1, 1] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              aria-label={`${direction < 0 ? "Previous" : "Next"}: ${label}`}
              disabled={direction < 0 ? ends.start : ends.end}
              onClick={() => step(direction)}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path
                  d={direction < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />
              </svg>
            </button>
          ))}
        </div>
      )}
      <ul
        ref={row}
        aria-label={label}
        className="cardRowList"
        style={{ "--card-columns": columns } as React.CSSProperties}
      >
        {children}
      </ul>
    </div>
  );
}
