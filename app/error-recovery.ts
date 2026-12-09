"use client";
import { useEffect } from "react";

const KEY = "tngo:error-reload";
const WINDOW_MS = 60_000;

/** Decides whether this page should reload itself once. A tab opened before a release can
 * request code that the new release no longer serves; its next click then fails here. One
 * automatic full reload picks up the new release. A page that fails again within a minute
 * keeps the error message, so a real fault never loops. */
export function shouldReloadOnce(path: string, now: number, previous: string | null) {
  if (!previous) return true;
  try {
    const last = JSON.parse(previous) as { path?: string; at?: number };
    return last.path !== path || typeof last.at !== "number" || now - last.at > WINDOW_MS;
  } catch {
    return true;
  }
}

export function useReloadOnceAfterError(error?: unknown) {
  useEffect(() => {
    if (error) console.error("[tngo] page error", error);
    const path = window.location.pathname + window.location.search;
    let previous: string | null = null;
    try {
      previous = window.sessionStorage.getItem(KEY);
    } catch {
      return; // No storage: never auto-reload, so a fault cannot loop.
    }
    if (!shouldReloadOnce(path, Date.now(), previous)) return;
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
    } catch {
      return;
    }
    window.location.reload();
  }, [error]);
}
