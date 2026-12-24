"use client";

import React, { useState } from "react";
import type { ShowProduct } from "../../lib/domain/live-shopping";
import { shopMoney } from "../../lib/domain/shop-money";
import { addToBag } from "../shop/add-to-bag";
import Link from "../visitor-navigation";

/** The product the host is showing, beside the picture. */
export function ShowingNow({ product }: { product: ShowProduct }) {
  return (
    <article className="showNow">
      <ShowPhoto product={product} />
      <div aria-live="polite">
        <h2>{product.name}</h2>
        <ShowPrice product={product} />
        <p>
          {stockLine(product)}{" "}
          {product.requiresFfl ? "Ships to your FFL dealer." : "Ships to your door."}
        </p>
      </div>
      <BuyButton key={product.id} product={product} />
    </article>
  );
}

export function ShowProductCard({ product }: { product: ShowProduct }) {
  return (
    <article className="channelProduct">
      <Link prefetch={false} href={product.href}>
        <ShowPhoto product={product} />
        <h3>{product.name}</h3>
      </Link>
      <p>{product.summary || stockLine(product)}</p>
      <div className="channelOffer">
        <ShowPrice product={product} />
        <BuyButton product={product} />
      </div>
    </article>
  );
}

const stockLine = (product: ShowProduct) =>
  product.stock > 0 ? `${product.stock} in stock.` : "Sold out.";

function ShowPhoto({ product }: { product: ShowProduct }) {
  return (
    <span className="showPhoto">
      {product.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.image} alt={product.imageAlt} loading="lazy" />
      ) : null}
    </span>
  );
}

function ShowPrice({ product }: { product: ShowProduct }) {
  return (
    <span className="showPrice">
      <strong>{shopMoney(product.priceMinor, product.currency)}</strong>
      {product.regularPriceMinor ? (
        <s>
          <span className="sr-only">Regular price </span>
          {shopMoney(product.regularPriceMinor, product.currency)}
        </s>
      ) : null}
    </span>
  );
}

function BuyButton({ product }: { product: ShowProduct }) {
  const [state, setState] = useState<"ready" | "adding" | "added" | "failed">("ready");
  if (product.stock < 1)
    return (
      <Link prefetch={false} href={product.href} className="tv-btn-ghost">
        See product
      </Link>
    );
  if (state === "added")
    return (
      <Link prefetch={false} href="/shop/cart" className="tv-btn-ghost">
        View your bag
      </Link>
    );
  async function add() {
    setState("adding");
    try {
      // Without an account the product's own page takes the order. It opens beside the show.
      if ((await addToBag(product.id)) === "sign_in") {
        setState("ready");
        window.open(product.href, "_blank", "noopener");
        return;
      }
      setState("added");
    } catch {
      setState("failed");
    }
  }
  return (
    <button
      type="button"
      className="tv-btn-lime"
      disabled={state === "adding"}
      onClick={() => void add()}
    >
      {state === "adding" ? "Adding" : state === "failed" ? "Try again" : "Add to bag"}
    </button>
  );
}
