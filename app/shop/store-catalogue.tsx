"use client";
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

export function StoreCatalogue({
  products,
  query = "",
  collection = "all",
  sort = "featured",
  after = "",
  next = null,
}: {
  products: StorefrontProduct[];
  query?: string;
  collection?: string;
  sort?: string;
  after?: string;
  next?: string | null;
}) {
  const showPartners = collection === "tngo-collabs" && !query && !after;
  const pageHref = (cursor = "", selectedCollection = collection) => {
    const params = new URLSearchParams({ q: query, collection: selectedCollection, sort });
    if (cursor) params.set("after", cursor);
    return `/shop?${params.toString()}`;
  };
  if (products.length === 0 && !query && collection !== "tngo-collabs" && !after) {
    return (
      <div className="storeEmpty">
        <h2>Meet the makers</h2>
        <p>Watch the people behind the gear explain how they design it and put it to the test.</p>
        <div className="storeEmptyActions">
          <Link href="/watch" className="storeBtnPrimary">
            Watch films
          </Link>
          <Link href="/brands" className="storeBtnGhost">
            See the brands
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <form
        key={`${query}:${collection}:${sort}`}
        action="/shop"
        method="get"
        className="storeControls"
      >
        <div className="storeFilterTabs" aria-label="Store collections">
          <Link
            className="storeFilterTab"
            aria-current={collection !== "tngo-collabs" ? "page" : undefined}
            href={pageHref("", "all")}
          >
            All products
          </Link>
          <Link
            className="storeFilterTab"
            aria-current={collection === "tngo-collabs" ? "page" : undefined}
            href={pageHref("", "tngo-collabs")}
          >
            TNGO Collabs
          </Link>
          <input type="hidden" name="collection" value={collection} />
        </div>
        <div className="storeSearchWrap">
          <label htmlFor="store-search" className="sr-only">
            Search TNGO Store
          </label>
          <input
            id="store-search"
            type="search"
            className="storeSearchInput"
            placeholder="Search products and brands"
            name="q"
            defaultValue={query}
          />
        </div>
        <select
          aria-label="Sort products"
          className="storeSortSelect"
          name="sort"
          defaultValue={sort}
        >
          <option value="featured">Featured</option>
          <option value="price-asc">Price: Low to High</option>
          <option value="price-desc">Price: High to Low</option>
        </select>
        <button type="submit" className="storeBtnGhost">
          Apply
        </button>
      </form>

      {products.length > 0 ? (
        <div className="storeGrid">
          {products.map((product) => {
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
                          <s
                            style={{
                              marginLeft: 8,
                              color: "var(--st-muted)",
                              fontSize: "var(--text-xs)",
                            }}
                          >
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
          <h2>{showPartners ? "Meet our partners" : "No matching products"}</h2>
          <p>
            {showPartners
              ? "Explore the brand channels to see how our partners design, build and test their gear."
              : "Try a different search or browse all products."}
          </p>
          <div className="storeEmptyActions">
            {showPartners && (
              <Link href="/brands" className="storeBtnPrimary">
                Explore brand channels
              </Link>
            )}
            <Link href="/shop" className="storeBtnGhost">
              Show all products
            </Link>
          </div>
        </div>
      )}
      {(after || next) && (
        <nav className="storeEmptyActions" aria-label="Catalogue pages">
          {after && (
            <Link href={pageHref()} className="storeBtnGhost">
              First page
            </Link>
          )}
          {next && (
            <Link href={pageHref(next)} className="storeBtnPrimary">
              Next page
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
