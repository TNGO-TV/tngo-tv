"use client";

import { useEffect, useState } from "react";
import { flareShareFields } from "../../lib/domain/flare-share";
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
  saved?: boolean;
};

export function BrandFlares({
  slug,
  brandName,
  embedded = false,
  surface = "brand",
  sharePath,
  markSrc,
  markAlt = "",
}: {
  slug: string;
  brandName: string;
  embedded?: boolean;
  surface?: "brand" | "creator";
  sharePath?: string;
  markSrc?: string | null;
  markAlt?: string;
}) {
  const [items, setItems] = useState<Flare[] | null>(null);
  const [mine, setMine] = useState<Record<string, string[]>>({});
  const [rollout, setRollout] = useState<boolean | null>(null);
  const [notice, setNotice] = useState("");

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
      .then(async (response) => response.ok ? response.json() as Promise<{ items?: Flare[] }> : { items: [] })
      .then((payload) => { if (active) setItems(payload.items ?? []); })
      .catch(() => { if (active) setItems([]); });
    return () => { active = false; };
  }, [slug, rollout]);

  const visible = rollout === false ? [] : (items?.filter((item) => isFourByFive({ width: Number(item.width), height: Number(item.height) })) ?? []);

  useEffect(() => {
    if (rollout === false || visible.length === 0) return;
    captureProductEvent("flare_viewed", { brand_slug: slug });
  }, [visible.length, rollout, slug]);

  if (rollout === false || visible.length === 0) return null;

  async function react(id: string, kind: "hit" | "miss" | "flip") {
    if (kind !== "flip") setNotice("");
    const response = await fetch(`/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(id)}/reactions`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ kind }),
    });
    if (response.status === 401) {
      if (kind !== "flip") setNotice("Sign in to react to a Flare.");
      return;
    }
    if (!response.ok) return;
    const payload = await response.json() as { mine: string[] };
    setMine((current) => ({ ...current, [id]: payload.mine }));
  }

  async function bunker(item: Flare) {
    setNotice("");
    const response = await fetch(`/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(item.id)}/bunker`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ saved: !item.saved }),
    });
    if (response.status === 401) {
      setNotice("Sign in to save a Flare.");
      return;
    }
    if (!response.ok) return;
    const payload = await response.json() as { saved: boolean };
    setItems((current) => current?.map((row) => row.id === item.id ? { ...row, saved: payload.saved } : row) ?? current);
  }

  async function flip(item: Flare) {
    const fields = flareShareFields({
      origin: window.location.origin,
      path: sharePath || `/brands/${encodeURIComponent(slug)}`,
      id: item.id,
      channelName: brandName,
      body: item.body,
    });
    if (navigator.share) {
      try { await navigator.share(fields); } catch { /* The viewer closed the share sheet. */ }
    } else {
      await navigator.clipboard.writeText(fields.url);
    }
    await react(item.id, "flip");
  }

  const brandActions = ["hit", "miss", "reply", "flip", "bunker"] as const;
  const creatorActions = ["flip", "hit", "miss", "bunker"] as const;
  const actions = surface === "brand" ? brandActions : creatorActions;

  return (
    <section className={`flareShelf flareShelf--${surface}`} aria-label={`${brandName} Flares`}>
      {embedded ? null : (
        <header className="flareShelfHead">
          <div>
            <p>From {brandName}</p>
            <h2>Flares</h2>
          </div>
          <span className="flareRule" aria-hidden="true" />
          <a href={`/watch/short-form?channel=${encodeURIComponent(slug)}`}>All Flares →</a>
        </header>
      )}
      <div className={surface === "creator" ? "flareGrid" : "flareStack"}>
        {visible.map((item) => (
          <article className={`flareCard flareCard--${surface}`} id={`flare-${item.id}`} key={item.id}>
            {surface === "brand" && (
              <>
                <div className="flareIdentity">
                  {markSrc ? <img className="flareMark" src={markSrc} alt={markAlt} /> : <span className="flareMark" aria-hidden="true" />}
                  <p className="flareName">{brandName} <span className="flareVerified" aria-label="Verified channel">✓</span></p>
                </div>
                <p className="flareBody">{item.body}</p>
              </>
            )}
            <img className="flarePhoto" src={item.imagePath} alt={item.alt} />
            <div className="flareActions" role="group" aria-label={`Reactions for ${item.body}`}>
              {actions.map((kind) => {
                const pressed = kind === "bunker" ? Boolean(item.saved) : kind !== "reply" && (mine[item.id]?.includes(kind) || false);
                const label = kind[0].toUpperCase() + kind.slice(1);
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={kind === "reply" ? undefined : pressed}
                    onClick={() => {
                      if (kind === "reply") return;
                      if (kind === "bunker") void bunker(item);
                      else if (kind === "flip") void flip(item);
                      else void react(item.id, kind);
                    }}
                  >
                    {surface === "creator" ? <i aria-hidden="true" /> : null}
                    {label}
                  </button>
                );
              })}
            </div>
          </article>
        ))}
      </div>
      {notice && <p role="status">{notice} <a href="/sign-in">Sign in</a></p>}
    </section>
  );
}
