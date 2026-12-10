"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { shopMoney } from "../../lib/domain/shop-money";

export type StorefrontProduct = {
  id: string;
  slug: string;
  title: string;
  price_minor: number;
  currency: string;
  stock?: number;
  image: string | null;
};

export function StoreCatalogue({ products }: { products: StorefrontProduct[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"featured" | "price-asc" | "price-desc">("featured");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? products.filter(
          (p) => p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q),
        )
      : [...products];
    if (sort === "price-asc") list.sort((a, b) => a.price_minor - b.price_minor);
    if (sort === "price-desc") list.sort((a, b) => b.price_minor - a.price_minor);
    return list;
  }, [products, query, sort]);

  if (products.length === 0) {
    return (
      <div className="storeEmpty">
        <h2>Gear drops are loading in</h2>
        <p>
          Official TNGO gear, range equipment, and partner releases will publish here as inventory
          goes live. In the meantime, explore the latest films and verified brand channels.
        </p>
        <div className="storeEmptyActions">
          <Link href="/watch" className="tv-btn-lime">
            Watch TNGO TV
          </Link>
          <Link href="/brands" className="tv-btn-ghost">
            Explore Brands
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="storeControls">
        <div className="storeSearchWrap">
          <label htmlFor="store-search" className="sr-only">
            Search TNGO Store
          </label>
          <input
            id="store-search"
            type="search"
            className="storeSearchInput"
            placeholder="Search gear, apparel, accessories…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Sort products"
          className="storeSortSelect"
          value={sort}
          onChange={(e) => setSort(e.target.value as "featured" | "price-asc" | "price-desc")}
        >
          <option value="featured">Featured</option>
          <option value="price-asc">Price: Low to High</option>
          <option value="price-desc">Price: High to Low</option>
        </select>
      </div>

      {filtered.length > 0 ? (
        <div className="storeGrid">
          {filtered.map((product) => (
            <Link
              key={product.id}
              href={`/shop/${encodeURIComponent(product.slug)}`}
              className="storeCard"
            >
              <div className="storeCardMedia">
                {product.image ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={product.image} alt={product.title} loading="lazy" />
                ) : null}
                {(product.stock ?? 1) > 0 && <span className="storeStockBadge">In Stock</span>}
              </div>
              <div className="storeCardBody">
                <h2 className="storeCardTitle">{product.title}</h2>
                <div className="storeCardFoot">
                  <p className="storeCardPrice">
                    {shopMoney(product.price_minor, product.currency)}
                  </p>
                  <span className="storeCardCta">View →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="storeEmpty">
          <h2>No matching items</h2>
          <p>Try a different search term or clear your filter to browse the full catalogue.</p>
          <div className="storeEmptyActions">
            <button type="button" className="tv-btn-ghost" onClick={() => setQuery("")}>
              Clear search
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
