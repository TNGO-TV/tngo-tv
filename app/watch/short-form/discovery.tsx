"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Rail } from "../watch-ui";

type ShortFormItem = {
  id: string;
  title: string;
  description: string;
  channelSlug: string;
  channelName: string;
  watchPagePath: string;
  artworkPath: string | null;
  thumbnailPath?: string;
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

  const visible = items.filter(item => item.thumbnailPath);
  return <section className="wxSection" aria-label="Stories" aria-busy={loading}>
    <Rail items={visible.slice(0,12).map(item => ({id:item.id,title:item.title,channelName:item.channelName,kind:"story",image:item.thumbnailPath!,responsive:true,href:`/watch/films/${encodeURIComponent(item.id)}`}))} />
    {visible.length > 12 ? <Rail items={visible.slice(12).map(item => ({id:item.id,title:item.title,channelName:item.channelName,kind:"story",image:item.thumbnailPath!,responsive:true,href:`/watch/films/${encodeURIComponent(item.id)}`}))} /> : null}
    {loading ? <span role="status" aria-label="Loading" className="filmPlayerSpinner" /> : null}
    {error ? <button className="wxRetry" disabled={loading} onClick={() => { if (loaded && nextCursor) void loadMore(); else { setLoading(true); setError(""); setAttempt(value => value + 1); } }}>Retry</button> : null}
    {!loading && !error && nextCursor ? <button className="wxRetry" onClick={() => { setItems([]); void loadMore(); }}>More</button> : null}
  </section>;
}
