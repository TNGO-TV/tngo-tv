"use client";
import { useState } from "react";

/**
 * Flip shares the film page. Hit, Miss and Bunker are shown for films but stay inactive until
 * film reactions have a server endpoint (Flare reactions are stored per Flare, not per film).
 */
export function FilmActions({ title, path }: { title: string; path: string }) {
  const [flipped, setFlipped] = useState(false);
  const flip = async () => {
    const url = new URL(path, window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else await navigator.clipboard.writeText(url);
      setFlipped(true);
    } catch { /* The viewer closed the share sheet. */ }
  };
  return <div className="filmActions">
    <button type="button" onClick={() => void flip()} aria-pressed={flipped} data-tv-focus="">Flip</button>
    <button type="button" disabled aria-disabled="true">Hit</button>
    <button type="button" disabled aria-disabled="true">Miss</button>
    <button type="button" disabled aria-disabled="true">Bunker</button>
  </div>;
}
