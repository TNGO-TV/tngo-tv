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
  image_alt?: string | null;
  brand?: string | null;
  collection?: string | null;
  compare_at_minor?: number | null;
  member_discount_pct?: number | null;
  loyalty_points_multiplier?: number | null;
  badge?: string | null;
  requires_ffl?: boolean;
};

function memberPriceMinor(priceMinor: number, discountPct = 10) {
  const pct = Math.max(0, Math.min(50, discountPct));
  return Math.max(1, Math.round((priceMinor * (100 - pct)) / 100));
}

function pointsEarned(priceMinor: number, multiplier = 10) {
  return Math.floor((priceMinor / 100) * Math.max(0, multiplier));
}

export function StoreCatalogue({ products }: { products: StorefrontProduct[] }) {
  const [query, setQuery] = useState("");
  const [collection, setCollection] = useState<"all" | "tngo-collabs">("all");
  const [sort, setSort] = useState<"featured" | "price-asc" | "price-desc">("featured");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = [...products];
    if (collection === "tngo-collabs") {
      list = list.filter(
        (p) =>
          p.collection === "tngo-collabs" ||
          p.collection === "kit-boxes" ||
          /collab|cerakote|kit|box|limited|edition/i.test(`${p.title} ${p.slug} ${p.badge ?? ""}`),
      );
    }
    if (q) {
      list = list.filter((p) =>
        `${p.title} ${p.slug} ${p.brand ?? ""} ${p.badge ?? ""}`.toLowerCase().includes(q),
      );
    }
    if (sort === "price-asc") list.sort((a, b) => a.price_minor - b.price_minor);
    if (sort === "price-desc") list.sort((a, b) => b.price_minor - a.price_minor);
    return list;
  }, [products, query, collection, sort]);

  if (products.length === 0) {
    return (
      <div className="storeEmpty">
        <h2>Store catalogue is preparing for launch</h2>
        <p>
          Official TNGO gear, TNGO Collabs (custom Cerakote releases and monthly kit boxes), and
          range equipment will appear here as inventory publishes.
        </p>
        <div className="storeEmptyActions">
          <Link href="/watch" className="storeBtnPrimary">
            Watch TNGO TV
          </Link>
          <Link href="/brands" className="storeBtnGhost">
            Explore Brands
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="storeControls">
        <div className="storeFilterTabs" role="tablist" aria-label="Store collections">
          <button
            type="button"
            role="tab"
            aria-selected={collection === "all"}
            className="storeFilterTab"
            onClick={() => setCollection("all")}
          >
            All Gear
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={collection === "tngo-collabs"}
            className="storeFilterTab"
            onClick={() => setCollection("tngo-collabs")}
          >
            TNGO Collabs
          </button>
        </div>
        <div className="storeSearchWrap">
          <label htmlFor="store-search" className="sr-only">
            Search TNGO Store
          </label>
          <input
            id="store-search"
            type="search"
            className="storeSearchInput"
            placeholder="Search gear, brands, collabs, apparel, kits…"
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
          {filtered.map((product) => {
            const discountPct = product.member_discount_pct ?? 10;
            const ptsMultiplier = product.loyalty_points_multiplier ?? 10;
            return (
              <Link
                key={product.id}
                href={`/shop/${encodeURIComponent(product.slug)}`}
                className="storeCard"
              >
                <div className="storeCardMedia">
                  {product.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={product.image}
                      alt={product.image_alt || product.title}
                      loading="lazy"
                    />
                  ) : null}
                  {product.badge ? (
                    <span className="storeStockBadge">{product.badge}</span>
                  ) : (product.stock ?? 1) > 0 ? (
                    <span className="storeStockBadge">In Stock</span>
                  ) : null}
                </div>
                <div className="storeCardBody">
                  {product.brand && (
                    <span className="storeMemberPrice">{product.brand.toUpperCase()}</span>
                  )}
                  <h2 className="storeCardTitle">{product.title}</h2>
                  <div className="storeCardPricing">
                    <div className="storePriceRow">
                      <p className="storeCardPrice">
                        {shopMoney(product.price_minor, product.currency)}
                        {product.compare_at_minor &&
                        product.compare_at_minor > product.price_minor ? (
                          <s style={{ marginLeft: 8, opacity: 0.45, fontSize: "0.82em" }}>
                            {shopMoney(product.compare_at_minor, product.currency)}
                          </s>
                        ) : null}
                      </p>
                      <span className="storeMemberPrice">
                        +{pointsEarned(product.price_minor, ptsMultiplier)} pts
                      </span>
                    </div>
                    <p className="storeMemberPrice">
                      Member{" "}
                      <b>
                        {shopMoney(
                          memberPriceMinor(product.price_minor, discountPct),
                          product.currency,
                        )}
                      </b>
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="storeEmpty">
          <h2>No matching items</h2>
          <p>
            Try a different search term or switch back to All Gear to browse the full catalogue.
          </p>
          <div className="storeEmptyActions">
            <button
              type="button"
              className="storeBtnGhost"
              onClick={() => {
                setQuery("");
                setCollection("all");
              }}
            >
              Show all gear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
