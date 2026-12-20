"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { shopMoney } from "../../lib/domain/shop-money";
import type { ShopCmsUpsell } from "../../lib/domain/shop-cms";
import type { StorefrontProduct } from "./store-catalogue";
import "./store-luxury.css";

export function UpsellRail({
  upsell,
  products,
  excludeSlug,
  cartSubtotalMinor = 0,
  onAdded,
}: {
  upsell: ShopCmsUpsell;
  products: StorefrontProduct[];
  excludeSlug?: string;
  cartSubtotalMinor?: number;
  onAdded?: () => void;
}) {
  const router = useRouter();
  const [addingId, setAddingId] = useState("");
  const [notice, setNotice] = useState("");

  const recommended = useMemo(() => {
    const pool = products.filter((p) => p.slug !== excludeSlug && (p.stock ?? 1) > 0);
    if (upsell.productSlugs.length > 0) {
      const pinned = upsell.productSlugs
        .map((slug) => pool.find((p) => p.slug === slug))
        .filter((p): p is StorefrontProduct => Boolean(p));
      if (pinned.length > 0) return pinned.slice(0, 3);
    }
    return pool.slice(0, 3);
  }, [excludeSlug, products, upsell.productSlugs]);

  if (!upsell.enabled || recommended.length === 0) return null;

  const threshold = upsell.freeShippingThresholdMinor;
  const remaining = Math.max(0, threshold - cartSubtotalMinor);
  const progressPct =
    threshold > 0 ? Math.min(100, Math.round((cartSubtotalMinor / threshold) * 100)) : 100;
  const unlocked = threshold > 0 && remaining === 0;

  async function quickAdd(product: StorefrontProduct) {
    setAddingId(product.id);
    setNotice("");
    try {
      const res = await fetch("/api/shop/cart/items", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ productId: product.id, quantity: 1 }),
      });
      if (res.status === 401) {
        router.push(`/shop/${encodeURIComponent(product.slug)}`);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message || "Could not add item to bag.");
      }
      setNotice(`Added ${product.title} to your bag.`);
      onAdded?.();
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      setAddingId("");
    }
  }

  return (
    <section className="sfLux-upsell" aria-label={upsell.headline}>
      {threshold > 0 ? (
        <div className="sfLux-shipBar">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#111315]">
            <span>
              {unlocked
                ? "✓ Free Express Gear Shipping unlocked on your order."
                : cartSubtotalMinor > 0
                  ? `Add ${shopMoney(remaining, "USD")} more to unlock Free Express Gear Shipping.`
                  : `Free Express Gear Shipping on orders ${shopMoney(threshold, "USD")}+ · TNGO Members save 10%.`}
            </span>
            <span className="text-[11px] text-[#4A4F55]">{progressPct}%</span>
          </div>
          <div className="sfLux-shipTrack">
            <div
              className="sfLux-shipFill"
              data-unlocked={unlocked ? "true" : "false"}
              style={{ width: `${Math.max(progressPct, cartSubtotalMinor > 0 ? 8 : 0)}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="sfLux-eyebrow">COMPLETE YOUR RIG</p>
          <h3 className="mt-1 text-xl font-extrabold tracking-tight text-[#111315]">
            {upsell.headline}
          </h3>
          {upsell.subheadline ? (
            <p className="mt-1 text-xs text-[#4A4F55]">{upsell.subheadline}</p>
          ) : null}
        </div>
        {notice ? (
          <span role="status" className="text-xs font-bold text-[#111315]">
            {notice}
          </span>
        ) : null}
      </div>

      <div className="sfLux-upsellGrid">
        {recommended.map((product) => (
          <article key={product.id} className="sfLux-upsellCard">
            {product.image ? (
              <Link
                href={`/shop/${encodeURIComponent(product.slug)}`}
                className="sfLux-upsellThumb"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={product.image} alt={product.image_alt || product.title} loading="lazy" />
              </Link>
            ) : null}
            <div className="min-w-0">
              {product.brand ? <span className="sfLux-cardBrand">{product.brand}</span> : null}
              <Link
                href={`/shop/${encodeURIComponent(product.slug)}`}
                className="mt-0.5 block truncate text-sm font-bold text-[#111315] hover:underline"
              >
                {product.title}
              </Link>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-[#111315]">
                  {shopMoney(product.price_minor, product.currency)}
                </span>
                <button
                  type="button"
                  disabled={addingId === product.id}
                  onClick={() => void quickAdd(product)}
                  className="sfLux-quickAdd !min-h-[30px] !px-2.5 !text-[10px]"
                >
                  {addingId === product.id ? "Adding…" : "+ Add"}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
