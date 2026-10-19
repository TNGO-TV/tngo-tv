"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

type ShortFormItem = {
  id: string;
  title: string;
  description: string;
  channelSlug: string;
  channelName: string;
  watchPagePath: string;
  artworkPath: string | null;
  durationMs: number;
};
type DiscoveryPage = { items: ShortFormItem[]; nextCursor: string | null };

export function ShortFormDiscovery({ channel }: { channel?: string }) {
  const [items, setItems] = useState<ShortFormItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const active = useRef<AbortController | null>(null);

  const fetchPage = useCallback(async (cursor: string | null, controller: AbortController) => {
    const query = new URLSearchParams();
    if (channel) query.set("channel", channel);
    if (cursor) query.set("cursor", cursor);
    const response = await fetch(`/api/v1/short-form-videos${query.size ? `?${query}` : ""}`, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error("Videos could not load.");
    const result = await response.json() as DiscoveryPage;
    if (!Array.isArray(result.items) || !(result.nextCursor === null || typeof result.nextCursor === "string")) throw new Error("Videos could not load.");
    return result;
  }, [channel]);

  function applyPage(result: DiscoveryPage, cursor: string | null) {
    setItems(previous => {
      const merged = new Map((cursor ? previous : []).map(item => [item.id, item]));
      result.items.forEach(item => merged.set(item.id, item));
      return [...merged.values()];
    });
    setNextCursor(result.nextCursor);
    setLoaded(true);
    setError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void fetchPage(null, controller).then(result => {
      if (!controller.signal.aborted) applyPage(result, null);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Videos could not load.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [fetchPage, attempt]);

  async function loadMore() {
    if (!nextCursor || loading) return;
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    setLoading(true);
    setError("");
    try { const result = await fetchPage(nextCursor, controller); if (!controller.signal.aborted) applyPage(result, nextCursor); }
    catch { if (!controller.signal.aborted) setError("Videos could not load."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  useEffect(() => () => active.current?.abort(), []);

  return <section className="shortDiscovery" aria-label="Flares" aria-busy={loading}>
    {items.length > 0 && <><ul className="shortDiscoveryGrid">{items.map(item => <li key={item.id}>
      <Link className="shortDiscoveryCard" href={item.watchPagePath} aria-label={`Watch ${item.title} by ${item.channelName}`}>
        <div className="shortDiscoveryArtwork">{item.artworkPath ? <img src={item.artworkPath} alt="" loading="lazy" /> : <span className="shortDiscoveryTitleFallback">{item.title}</span>}</div>
        <h2>{item.title}</h2>
      </Link>
      <Link className="shortDiscoveryBrand" href={`/watch/short-form?channel=${encodeURIComponent(item.channelSlug)}`}>{item.channelName}</Link>
    </li>)}</ul></>}
    {loading && <p role="status">{items.length ? "Loading more videos…" : "Loading videos…"}</p>}
    {error && <div className="shortDiscoveryState" role="alert"><p>{error}</p><button type="button" disabled={loading} onClick={() => { if (loaded) void loadMore(); else { setLoading(true); setError(""); setAttempt(value => value + 1); } }}>Try again</button></div>}
    {!loading && !error && loaded && items.length === 0 && !nextCursor && <p className="shortDiscoveryState" role="status">No Flares yet.</p>}
    {!loading && !error && nextCursor && <button className="shortDiscoveryMore" type="button" onClick={() => void loadMore()}>Load more</button>}
  </section>;
}
