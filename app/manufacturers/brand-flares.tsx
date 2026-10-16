"use client";

import { useEffect, useState } from "react";
import { captureProductEvent } from "../../lib/client/product-analytics";
import { isFourByFive } from "../../lib/domain/mobile-catalogue";
import { flaresRollout } from "../../lib/domain/product-analytics";

type Flare = {
  id: string;
  body: string;
  alt: string;
  imagePath: string;
  width?: number;
  height?: number;
  counts: { hit: number; miss: number; bunker: number; flip: number };
};

function FlareIcon({ name }: { name: "hit" | "miss" | "bunker" | "flip" }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", "aria-hidden": true as const, fill: "none", stroke: "currentColor", strokeWidth: 2 };
  if (name === "hit") return <svg {...common}><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z" /></svg>;
  if (name === "miss") return <svg {...common}><path d="M8 10V6a2 2 0 0 1 4 0v6M12 12V5a2 2 0 0 1 4 0v8M8 10H6a2 2 0 0 0-2 2l2 7h8l2-5" /></svg>;
  if (name === "bunker") return <svg {...common}><path d="M6 4h12v16l-6-3-6 3z" /></svg>;
  return <svg {...common}><path d="M4 12h10M10 7l5 5-5 5M14 12h6" /></svg>;
}

export function BrandFlares({ slug, brandName, embedded = false, showEmpty = false }: { slug: string; brandName: string; embedded?: boolean; showEmpty?: boolean }) {
  const [items, setItems] = useState<Flare[] | null>(null);
  const [mine, setMine] = useState<Record<string, string[]>>({});
  const [rollout, setRollout] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let stop = () => {};
    void import("posthog-js").then(({ default: posthog }) => {
      if (!active) return;
      const read = () => {
        if (!active) return;
        try { setRollout(flaresRollout((key) => posthog.getFeatureFlag(key), slug)); }
        catch { setRollout(null); }
      };
      read();
      try {
        const unsubscribe = posthog.onFeatureFlags(read);
        if (typeof unsubscribe === "function") stop = unsubscribe;
      } catch { /* Analytics can be off. Published Flares stay visible. */ }
    }).catch(() => { if (active) setRollout(null); });
    return () => { active = false; stop(); };
  }, [slug]);

  useEffect(() => {
    if (rollout === false) return;
    let active = true;
    fetch(`/api/v1/channels/${encodeURIComponent(slug)}/flares`, { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => { if (!response.ok) throw new Error("Flares unavailable"); return response.json() as Promise<{ items?: Flare[] }>; })
      .then((payload) => { if (active) setItems(payload.items ?? []); })
      .catch(() => { if (active) { setItems([]); setFailed(true); } });
    return () => { active = false; };
  }, [slug, rollout, attempt]);

  const visible = rollout === false ? [] : (items?.filter((item) => !embedded || isFourByFive({ width: Number(item.width), height: Number(item.height) })) ?? []);

  useEffect(() => {
    if (rollout === false || visible.length === 0) return;
    captureProductEvent("flare_viewed", { brand_slug: slug });
  }, [visible.length, rollout, slug]);

  if (rollout === false || visible.length === 0) return showEmpty ? <div className="brandPostsState" role="status">{failed ? <><strong>Flares unavailable</strong><p>Published posts could not load.</p><button type="button" onClick={() => { setFailed(false); setItems(null); setAttempt(value => value + 1); }}>Retry Flares</button></> : rollout === false ? <><strong>Flares unavailable</strong><p>Posts are unavailable for this channel.</p></> : items === null ? <p>Loading Flares…</p> : <><strong>No Flares published</strong><p>No published posts are available.</p></>}</div> : null;

  async function react(id: string, kind: "hit" | "miss" | "bunker" | "flip") {
    const response = await fetch(`/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(id)}/reactions`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ kind }),
    });
    if (!response.ok) return;
    const payload = await response.json() as { counts: Flare["counts"]; mine: string[] };
    setItems((current) => current?.map((item) => item.id === id ? { ...item, counts: payload.counts } : item) ?? current);
    setMine((current) => ({ ...current, [id]: payload.mine }));
  }

  async function flip(item: Flare) {
    const url = `${window.location.origin}/brands/${encodeURIComponent(slug)}#flare-${item.id}`;
    if (navigator.share) {
      try { await navigator.share({ title: brandName, text: item.body, url }); } catch { /* The viewer closed the share sheet. */ }
    } else {
      await navigator.clipboard.writeText(url);
    }
    await react(item.id, "flip");
  }

  return (
    <section className="flareBoard" aria-label={`${brandName} Flares`}>
      {embedded ? null : <header className="officialFilmSectionHead"><div><h2>Flares</h2></div><p>Posts from {brandName}.</p></header>}
      <div className="flareGrid">
        {visible.map((item) => (
          <article className="flareCard" id={`flare-${item.id}`} key={item.id}>
            <img src={item.imagePath} alt={item.alt} />
            <p>{item.body}</p>
            <div className="flareActions" role="group" aria-label={`Reactions for ${item.body}`}>
              <button type="button" aria-pressed={mine[item.id]?.includes("hit") || false} onClick={() => void react(item.id, "hit")}><FlareIcon name="hit" />Hit</button>
              <button type="button" aria-pressed={mine[item.id]?.includes("miss") || false} onClick={() => void react(item.id, "miss")}><FlareIcon name="miss" />Miss</button>
              <button type="button" aria-pressed={mine[item.id]?.includes("bunker") || false} onClick={() => void react(item.id, "bunker")}><FlareIcon name="bunker" />Bunker</button>
              <button type="button" onClick={() => void flip(item)}><FlareIcon name="flip" />Flip</button>
            </div>
            <small>{item.counts.hit} Hit · {item.counts.miss} Miss · {item.counts.bunker} Bunker · {item.counts.flip} Flip</small>
          </article>
        ))}
      </div>
    </section>
  );
}
