"use client";
import { useEffect, useState } from "react";
import type { ZinzanExperience } from "../../zinzan-overlay";

type Layouts = typeof import("./shop-frames").shopFrames;
type Confirmation = {
  lines: { product_id: string; quantity: number }[];
  cart_revision: number;
  next_action?: { type: string; cart_revision: number };
  confirmed_line: { product_id: string; quantity: number };
};

export function filmCart(call: <T>(body: Record<string, unknown>, key: string) => Promise<T>) {
  const pending = new Map<string, string>();
  return async (sku: string) => {
    const key = pending.get(sku) ?? crypto.randomUUID();
    pending.set(sku, key);
    const receipt = await call<Confirmation>({ operation: "cart.add", product_id: sku }, key);
    if (receipt.confirmed_line?.product_id !== sku || !(receipt.confirmed_line.quantity > 0))
      throw Error("Unconfirmed");
    pending.delete(sku);
    const action = receipt.next_action;
    const revision = receipt.cart_revision;
    if (
      action?.type !== "start_store_checkout" ||
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      action.cart_revision !== revision
    )
      return { lines: receipt.lines };
    // This callback belongs to this add, even after a later add gets a new key.
    return {
      lines: receipt.lines,
      async startCheckout() {
        const checkout = await call<{ id: string; checkout_url: string }>(
          { operation: "checkout.submit", action },
          key,
        );
        const url = URL.parse(checkout.checkout_url);
        if (!checkout.id || url?.protocol !== "https:" || url.username || url.password)
          throw Error("Unconfirmed checkout");
        return url.href;
      },
    };
  };
}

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
            addProduct: filmCart(call),
          },
        });
      })
      .catch(() => {});
    return () => abort.abort();
  }, [id, enabled]);
  return enabled && loaded?.id === id ? loaded : undefined;
}
