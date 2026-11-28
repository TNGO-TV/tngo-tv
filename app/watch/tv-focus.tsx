"use client";
import { useEffect } from "react";

type Direction = "up" | "down" | "left" | "right";
const KEYS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

type Box = { left: number; right: number; top: number; bottom: number };

/** Score a candidate for D-pad movement: nearest in the pressed direction, aligned rows first. */
export function focusScore(from: Box, to: Box, direction: Direction) {
  const fromX = (from.left + from.right) / 2,
    fromY = (from.top + from.bottom) / 2;
  const toX = (to.left + to.right) / 2,
    toY = (to.top + to.bottom) / 2;
  const primary =
    direction === "right"
      ? to.left - from.right + 1
      : direction === "left"
        ? from.left - to.right + 1
        : direction === "down"
          ? to.top - from.bottom + 1
          : from.top - to.bottom + 1;
  const ahead =
    direction === "right"
      ? toX > fromX
      : direction === "left"
        ? toX < fromX
        : direction === "down"
          ? toY > fromY
          : toY < fromY;
  if (!ahead) return null;
  const cross =
    direction === "left" || direction === "right" ? Math.abs(toY - fromY) : Math.abs(toX - fromX);
  return Math.max(0, primary) + cross * 2;
}

export function nextFocusTarget<T>(
  current: Box,
  candidates: { box: Box; item: T }[],
  direction: Direction,
): T | null {
  let best: { score: number; item: T } | null = null;
  for (const candidate of candidates) {
    const score = focusScore(current, candidate.box, direction);
    if (score !== null && (!best || score < best.score)) best = { score, item: candidate.item };
  }
  return best?.item ?? null;
}

const zoneOf = (element: Element) =>
  element.closest("[data-tv-zone]")?.getAttribute("data-tv-zone") ?? "page";

/**
 * Remote and keyboard focus movement for Watch on TV. Arrow keys move between
 * [data-tv-focus] elements once one of them has focus; rows scroll the new item into view.
 */
export function TvFocus({ rootId }: { rootId: string }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = KEYS[event.key];
      const eventTarget = event.target as HTMLElement,
        input = eventTarget.closest("input");
      const editing =
        Boolean(eventTarget.closest("textarea,[contenteditable]")) ||
        (input instanceof HTMLInputElement && !["range", "checkbox", "radio"].includes(input.type));
      if (
        ["GoBack", "BrowserBack", "Backspace"].includes(event.key) &&
        !event.defaultPrevented &&
        !editing
      ) {
        event.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
          return;
        }
        if (window.history.length > 1) window.history.back();
        else window.location.assign("/watch");
        return;
      }
      if (!direction || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey)
        return;
      const root = document.getElementById(rootId);
      const active = document.activeElement as HTMLElement | null;
      if (!root || !active) return;
      if (active === document.body) {
        const first = Array.from(
          root.querySelectorAll<HTMLElement>("[data-tv-focus]:not(:disabled)"),
        ).find((element) => element.getClientRects().length > 0);
        if (first) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (!root.contains(active)) return;
      if (active instanceof HTMLTextAreaElement || active.isContentEditable) return;
      if (
        active instanceof HTMLInputElement &&
        (!["range", "checkbox", "radio"].includes(active.type) ||
          (active.type === "range" && (direction === "left" || direction === "right")) ||
          active.type === "radio")
      )
        return;
      const from = active.closest<HTMLElement>("[data-tv-focus]");
      if (!from) return;
      const candidates = Array.from(
        root.querySelectorAll<HTMLElement>("[data-tv-focus]:not(:disabled)"),
      )
        .filter(
          (element) =>
            element !== from && !from.contains(element) && element.getClientRects().length > 0,
        )
        // Up/down stays inside the current zone (the TV rail or the page), so rows never jump into the rail.
        .filter(
          (element) =>
            direction === "left" || direction === "right" || zoneOf(element) === zoneOf(from),
        )
        .map((element) => ({ box: element.getBoundingClientRect(), item: element }));
      const target = nextFocusTarget(from.getBoundingClientRect(), candidates, direction);
      if (!target) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [rootId]);
  return null;
}
