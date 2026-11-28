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
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
  };
  if (name === "hit")
    return (
      <svg {...common}>
        <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z" />
      </svg>
    );
  if (name === "miss")
    return (
      <svg {...common}>
        <path d="M8 10V6a2 2 0 0 1 4 0v6M12 12V5a2 2 0 0 1 4 0v8M8 10H6a2 2 0 0 0-2 2l2 7h8l2-5" />
      </svg>
    );
  if (name === "bunker")
    return (
      <svg {...common}>
        <path d="M6 4h12v16l-6-3-6 3z" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 12h10M10 7l5 5-5 5M14 12h6" />
    </svg>
  );
}

export function BrandFlares({
  slug,
  brandName,
  embedded = false,
  showPlaceholders = false,
  placeholderTiles = 0,
  selectedId,
}: {
  slug: string;
  brandName: string;
  embedded?: boolean;
  /** Brand pages pass SHOW_ROW_PLACEHOLDERS: an empty Flares row then shows neutral 4:5 tiles instead of disappearing. */
  showPlaceholders?: boolean;
  placeholderTiles?: number;
  selectedId?: string;
}) {
  const [items, setItems] = useState<Flare[] | null>(null);
  const [mine, setMine] = useState<Record<string, string[]>>({});
  const [rollout, setRollout] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    let stop = () => {};
    void import("posthog-js")
      .then(({ default: posthog }) => {
        if (!active) return;
        const read = () => {
          if (!active) return;
          try {
            setRollout(flaresRollout((key) => posthog.getFeatureFlag(key), slug));
          } catch {
            setRollout(null);
          }
        };
        read();
        try {
          const unsubscribe = posthog.onFeatureFlags(read);
          if (typeof unsubscribe === "function") stop = unsubscribe;
        } catch {
          /* Analytics can be off. Published Flares stay visible. */
        }
      })
      .catch(() => {
        if (active) setRollout(null);
      });
    return () => {
      active = false;
      stop();
    };
  }, [slug]);

  useEffect(() => {
    if (rollout === false) return;
    let active = true;
    const query = selectedId ? `?id=${encodeURIComponent(selectedId)}` : "";
    fetch(`/api/v1/channels/${encodeURIComponent(slug)}/flares${query}`, {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) =>
        response.ok ? (response.json() as Promise<{ items?: Flare[] }>) : { items: [] },
      )
      .then((payload) => {
        if (active) setItems(payload.items ?? []);
      })
      .catch(() => {
        if (active) setItems([]);
      });
    return () => {
      active = false;
    };
  }, [slug, rollout, selectedId]);

  const visible =
    rollout === false
      ? []
      : (items
          ?.filter((item) =>
            isFourByFive({ width: Number(item.width), height: Number(item.height) }),
          )
          .filter((item) => !selectedId || item.id === selectedId) ?? []);

  useEffect(() => {
    if (rollout === false || visible.length === 0) return;
    captureProductEvent("flare_viewed", { brand_slug: slug });
  }, [visible.length, rollout, slug]);

  // Nothing is hidden when empty (owner, 27 Oct): an empty Flares row shows its Figma placeholders.
  const placeholderRow = visible.length === 0;
  if (placeholderRow) {
    return (
      <section
        className="flareBoard brandRow brandRow--flares"
        id={`${slug}-flares`}
        aria-labelledby={`${slug}-flares-heading`}
        data-row-placeholders="true"
      >
        <header className="brandRowHead">
          <h2 id={`${slug}-flares-heading`}>Flares</h2>
        </header>
        <div className="brandRowTrack">
          {Array.from({ length: placeholderTiles > 0 ? placeholderTiles : 5 }, (_, index) => (
            <div className="brandRowTile brandRowTile--placeholder" key={`placeholder-${index}`}>
              <div className="brandRowMedia" data-placeholder-kind="flare"></div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  async function react(id: string, kind: "hit" | "miss" | "bunker" | "flip") {
    const response = await fetch(
      `/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(id)}/reactions`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ kind }),
      },
    );
    if (!response.ok) return;
    const payload = (await response.json()) as { counts: Flare["counts"]; mine: string[] };
    setItems(
      (current) =>
        current?.map((item) => (item.id === id ? { ...item, counts: payload.counts } : item)) ??
        current,
    );
    setMine((current) => ({ ...current, [id]: payload.mine }));
  }

  async function flip(item: Flare) {
    const url = `${window.location.origin}/brands/${encodeURIComponent(slug)}#flare-${item.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: brandName, text: item.body, url });
      } catch {
        /* The viewer closed the share sheet. */
      }
    } else {
      await navigator.clipboard.writeText(url);
    }
    await react(item.id, "flip");
  }

  return (
    <section
      className={embedded ? "flareBoard" : "flareBoard brandRow brandRow--flares"}
      id={embedded ? undefined : `${slug}-flares`}
      aria-label={`${brandName} Flares`}
    >
      {embedded ? null : (
        <header className="brandRowHead">
          <h2>Flares</h2>
        </header>
      )}
      <div className={embedded ? "flareGrid" : "brandRowTrack"}>
        {visible.map((item) => (
          <article
            className={embedded ? "flareCard" : "flareCard brandRowTile"}
            id={`flare-${item.id}`}
            key={item.id}
          >
            {embedded ? (
              <img
                src={item.imagePath}
                srcSet={`${item.imagePath} 1x`}
                width={item.width}
                height={item.height}
                alt={item.alt}
                loading="lazy"
              />
            ) : (
              <div className="brandRowMedia">
                <img
                  src={item.imagePath}
                  srcSet={`${item.imagePath} 1x`}
                  width={item.width}
                  height={item.height}
                  alt={item.alt}
                  loading="lazy"
                />
              </div>
            )}
            <p className={embedded ? undefined : "brandRowTitle"}>{item.body}</p>
            <div className="flareActions" role="group" aria-label={`Reactions for ${item.body}`}>
              <button
                type="button"
                aria-pressed={mine[item.id]?.includes("hit") || false}
                onClick={() => void react(item.id, "hit")}
              >
                <FlareIcon name="hit" />
                Hit
              </button>
              <button
                type="button"
                aria-pressed={mine[item.id]?.includes("miss") || false}
                onClick={() => void react(item.id, "miss")}
              >
                <FlareIcon name="miss" />
                Miss
              </button>
              <button
                type="button"
                aria-pressed={mine[item.id]?.includes("bunker") || false}
                onClick={() => void react(item.id, "bunker")}
              >
                <FlareIcon name="bunker" />
                Bunker
              </button>
              <button type="button" onClick={() => void flip(item)}>
                <FlareIcon name="flip" />
                Flip
              </button>
            </div>
            <small>
              {item.counts.hit} Hit · {item.counts.miss} Miss · {item.counts.bunker} Bunker ·{" "}
              {item.counts.flip} Flip
            </small>
          </article>
        ))}
      </div>
    </section>
  );
}
