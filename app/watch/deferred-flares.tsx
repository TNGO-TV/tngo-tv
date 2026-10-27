"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Rail, Section, type WatchTile } from "./watch-ui";

/** No later-row records, tiles or images are included in the initial render. */
export function DeferredFlares({ channel, page }: { channel: string | null; page: number }) {
  const anchor = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [row, setRow] = useState<{ items: WatchTile[]; more: string | null } | null>(null);
  const endpoint = `/api/v1/watch/flares?${new URLSearchParams({ ...(channel ? { channel } : {}), page: String(page) })}`;
  const load = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController(); request.current = controller;
    setPhase("loading");
    try {
      const response = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw Error("UNAVAILABLE");
      const data = await response.json() as { items: WatchTile[]; more: string | null };
      if (!Array.isArray(data.items)) throw Error("INVALID_ROW");
      if (!controller.signal.aborted) { setRow(data); setPhase("ready"); }
    } catch { if (!controller.signal.aborted) setPhase("error"); }
    finally { if (request.current === controller) request.current = null; }
  }, [endpoint]);
  useEffect(() => {
    const element = anchor.current;
    if (!element) return;
    let stop: () => void;
    const start = () => { stop(); void load(); };
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) start(); }, { rootMargin: "300px 0px" });
      stop = () => observer.disconnect(); observer.observe(element);
    } else {
      // Older TV browsers retain near-view loading without IntersectionObserver.
      const nearView = () => { const box = element.getBoundingClientRect(); if (box.top <= window.innerHeight + 300 && box.bottom >= -300) start(); };
      stop = () => { window.removeEventListener("scroll", nearView); window.removeEventListener("resize", nearView); };
      window.addEventListener("scroll", nearView, { passive: true }); window.addEventListener("resize", nearView); nearView();
    }
    return () => { stop(); request.current?.abort(); request.current = null; };
  }, [load]);
  // Empty Flares still keep the Figma 82:* row (placecards), never hide-empty stubs.
  // Idle/loading stay a zero-content anchor (SSR defer contract). Error shows placecards, not lime Retry.
  const more = row?.more ?? (channel ? `/watch?channel=${encodeURIComponent(channel)}&tab=flares#watch-flares` : "/watch?tab=flares#watch-flares");
  if (phase === "ready") {
    return <Section heading="Flares" more={more}><Rail items={row?.items ?? []} kind="flare" /></Section>;
  }
  if (phase === "error") {
    return <Section heading="Flares" more={more}><Rail items={[]} kind="flare" /></Section>;
  }
  return <div ref={anchor} id="watch-flares" className="wxDeferredRow" aria-busy={phase === "loading" || undefined} />;
}
