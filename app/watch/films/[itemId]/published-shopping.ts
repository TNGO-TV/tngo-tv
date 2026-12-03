"use client";
import { useEffect, useState } from "react";
import type { ZinzanExperience } from "../../zinzan-overlay";

type Layouts = typeof import("./shop-frames").shopFrames;
type Confirmation = {
  lines: { product_id: string; quantity: number }[];
  confirmed_line: { product_id: string; quantity: number };
};

export function usePublishedShopping(id: string, enabled: boolean) {
  const [loaded, setLoaded] = useState<{
    id: string;
    layouts: Layouts;
    experience: ZinzanExperience;
  }>();
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    const url = "/api/v1/official-channel-media/" + encodeURIComponent(id) + "/shopping";
    async function call<T>(body: Record<string, unknown>, key?: string) {
      const res = await fetch(url, {
        method: "POST",
        signal: abort.signal,
        headers: {
          "Content-Type": "application/json",
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error("Shopping unavailable");
      return res.json() as Promise<T>;
    }
    const pending = new Map<string, string>();
    void call<{ video_id: string; moments: ZinzanExperience["moments"] }>({
      operation: "timeline.read",
    })
      .then(async (timeline) => {
        if (
          abort.signal.aborted ||
          timeline.video_id !== id ||
          !Array.isArray(timeline.moments) ||
          !timeline.moments.length
        )
          return;
        const { shopFrames } = await import("./shop-frames");
        if (abort.signal.aborted) return;
        setLoaded({
          layouts: shopFrames,
          id,
          experience: {
            moments: timeline.moments,
            async addProduct(sku) {
              const key = pending.get(sku) ?? crypto.randomUUID();
              pending.set(sku, key);
              const receipt = await call<Confirmation>(
                { operation: "cart.add", product_id: sku },
                key,
              );
              if (
                receipt.confirmed_line?.product_id !== sku ||
                !(receipt.confirmed_line.quantity > 0)
              )
                throw Error("Unconfirmed");
              pending.delete(sku);
              return receipt;
            },
          },
        });
      })
      .catch(() => {});
    return () => abort.abort();
  }, [id, enabled]);
  return enabled && loaded?.id === id ? loaded : undefined;
}
