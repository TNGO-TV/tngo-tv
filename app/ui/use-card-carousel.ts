"use client";

import React from "react";

// The CSS grid uses the same breakpoints before hydration.
function capacity() {
  return window.matchMedia("(min-width: 1024px)").matches
    ? 4
    : window.matchMedia("(min-width: 600px)").matches
      ? 2
      : 1;
}
function subscribe(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}

export function useCardCarousel(count: number) {
  const size = React.useSyncExternalStore(subscribe, capacity, () => 4);
  const [position, setPosition] = React.useState(0);
  const last = Math.max(0, count - size);
  const first = Math.min(position, last);
  const start = React.useRef<{ x: number; y: number } | null>(null);

  function move(step: number) {
    setPosition((current) => Math.max(0, Math.min(last, Math.min(current, last) + step)));
  }

  return {
    first,
    last,
    move,
    outside: (index: number) => index < first || index >= first + size,
    rail: {
      style: { "--first-card": first } as React.CSSProperties,
      onTouchStart(event: React.TouchEvent) {
        const { clientX: x, clientY: y } = event.touches[0];
        start.current = event.touches.length === 1 ? { x, y } : null;
      },
      onTouchEnd(event: React.TouchEvent) {
        if (!start.current) return;
        const dx = event.changedTouches[0].clientX - start.current.x;
        const dy = event.changedTouches[0].clientY - start.current.y;
        start.current = null;
        if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
      },
      onTouchCancel() {
        start.current = null;
      },
      onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const cards = Array.from(event.currentTarget.children);
        const at = cards.indexOf(event.target as HTMLElement);
        if (at < 0) return;
        event.preventDefault();
        const next = at + (event.key === "ArrowRight" ? 1 : -1);
        const target = cards[next] as HTMLElement | undefined;
        if (!target) return;
        if (next < first) move(-1);
        if (next >= first + size) move(1);
        requestAnimationFrame(() => target.focus({ preventScroll: true }));
      },
    },
  };
}
