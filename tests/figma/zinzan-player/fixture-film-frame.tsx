"use client";
import { useEffect, useState, type ComponentProps } from "react";
import { FilmFrame as PlayerFrame } from "../../../app/watch/films/[itemId]/film-frame";
import { shopFrames, type CheckoutPreview } from "../../../app/watch/films/[itemId]/shop-frames";
import type { ZinzanExperience } from "../../../app/watch/zinzan-overlay";

const moments = [
  { sku: "checker-float", name: "Fishing float", x: 0.3, y: 0.35 },
  { sku: "checker-fragrance", name: "Fragrance", x: 0.46, y: 0.58 },
].map(({ sku, name, x, y }) => ({
  id: sku,
  start_ms: 0,
  end_ms: 10000,
  track: [0, 10000].map((t_ms) => ({ t_ms, x, y, w: 0.02, h: 0.02, visible: true })),
  product: { sku, name, image_url: null, price: { amount: "1.00", currency: "USD" } },
}));

const experience: ZinzanExperience = {
  moments,
  async addProduct(sku) {
    const response = await fetch("/__checker/cart", {
      method: "POST",
      body: JSON.stringify({ sku }),
    });
    if (!response.ok) throw Error("Cart unavailable");
    return response.json();
  },
};

// Only the disposable visual build resolves the film page's import to this component.
export function FilmFrame(props: ComponentProps<typeof PlayerFrame>) {
  const [view, setView] = useState<CheckoutPreview>();
  useEffect(() => {
    function preview(event: Event) {
      setView((event as CustomEvent<CheckoutPreview>).detail);
    }
    window.addEventListener("checker:checkout-preview", preview);
    return () => window.removeEventListener("checker:checkout-preview", preview);
  }, []);
  return (
    <PlayerFrame
      shoppingLayouts={shopFrames}
      checkoutPreview={view}
      {...props}
      zinzan={props.film.id === "zinzan-isolated-fixture" ? experience : undefined}
    />
  );
}
