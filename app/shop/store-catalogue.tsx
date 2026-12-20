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
  const pageHref = (cursor = "", selectedCollection = collection) => {
    const params = new URLSearchParams({ q: query, collection: selectedCollection, sort });
    if (cursor) params.set("after", cursor);
    return `/shop?${params.toString()}`;
  };
  if (products.length === 0 && !query && collection !== "tngo-collabs" && !after) {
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
            All Gear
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
            placeholder="Search gear, brands, collabs, apparel, kits…"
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
                            style={{ marginLeft: 8, color: "var(--st-muted)", fontSize: "0.82em" }}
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
          <h2>No matching items</h2>
          <p>
            Try a different search term or switch back to All Gear to browse the full catalogue.
          </p>
          <div className="storeEmptyActions">
            <Link href="/shop" className="storeBtnGhost">
              Show all gear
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
