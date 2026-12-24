"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { shopMoney } from "../../lib/domain/shop-money";
import type { ShopStorefrontCms } from "../../lib/domain/shop-cms";
import { findShopCollection } from "../../lib/domain/shop-state-journey";
import { StoreCatalogue, type StorefrontProduct } from "./store-catalogue";
import { OrderDelivery } from "./order-delivery";
import { StoreMakers, type StoreMaker } from "./store-makers";
import { UpsellRail } from "./upsell-rail";
import { CardRow } from "../ui/card-row";
import { Photo, type PagePhoto } from "../ui/photo-page";
import "./storefront.css";
import "./store-luxury.css";

/** The shop front's own photos. An image chosen in the shop editor takes their place. */
const HERO_PHOTO: PagePhoto = {
  name: "shop-hero",
  alt: "A hunter with a rifle on their pack looks through binoculars over green hills",
};
const COLLABS_PHOTO: PagePhoto = {
  name: "collabs-finish",
  alt: "A rifle stock painted in black, copper and pale green",
};
const DEPARTMENT_PHOTOS: Record<string, PagePhoto | undefined> = {
  rifle: { name: "dept-rifles", alt: "" },
  optic: { name: "dept-optics", alt: "" },
  suppressor: { name: "dept-suppressors", alt: "" },
  "tngo-collabs": { name: "dept-collabs", alt: "" },
  gear: { name: "dept-gear", alt: "" },
  apparel: { name: "dept-apparel", alt: "" },
};

const SAFE_STORE_PATH = /^(?:\/(?!\/)[A-Za-z0-9._~!$&'()*+,;=:@/?#%-]*|#[A-Za-z0-9._-]+)$/;

function safeStoreHref(raw: string | null | undefined, fallback = "#catalogue"): string {
  const value = (raw ?? "").trim();
  if (!value || !SAFE_STORE_PATH.test(value)) return fallback;
  return value;
}

function memberPriceMinor(priceMinor: number, discountPct = 10) {
  const pct = Math.max(0, Math.min(50, discountPct));
  return Math.max(1, Math.round((priceMinor * (100 - pct)) / 100));
}

function pointsEarned(priceMinor: number, multiplier = 10) {
  return Math.floor((priceMinor / 100) * Math.max(0, multiplier));
}

function LuxuryProductCard({
  product,
  onQuickView,
  onQuickAdd,
  adding,
}: {
  product: StorefrontProduct;
  onQuickView: (product: StorefrontProduct) => void;
  onQuickAdd: (product: StorefrontProduct) => void;
  adding: boolean;
}) {
  const discountPct = product.member_discount_pct ?? 10;
  const ptsMultiplier = product.loyalty_points_multiplier ?? 10;
  const inStock = (product.stock ?? 1) > 0;

  return (
    <article className="sfLux-card">
      <div className="sfLux-cardMedia">
        {product.image ? (
          <Link
            href={`/shop/${encodeURIComponent(product.slug)}`}
            className="flex h-full w-full items-center justify-center"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={product.image} alt={product.image_alt || product.title} loading="lazy" />
          </Link>
        ) : null}
        <div className="sfLux-cardBadges">
          {product.badge ? (
            <span className="sfLux-badge">{product.badge}</span>
          ) : inStock ? (
            <span className="sfLux-badge">In Stock</span>
          ) : (
            <span className="sfLux-badge">Out of Stock</span>
          )}
          {product.requires_ffl ? <span className="sfLux-badgeFfl">Ships to FFL</span> : null}
        </div>
      </div>

      <div className="sfLux-cardBody">
        <div>
          {product.brand ? <span className="sfLux-cardBrand">{product.brand}</span> : null}
          <Link
            href={`/shop/${encodeURIComponent(product.slug)}`}
            className="sfLux-cardTitle block"
          >
            {product.title}
          </Link>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-bold text-[#111315]">
              {shopMoney(product.price_minor, product.currency)}
              {product.compare_at_minor && product.compare_at_minor > product.price_minor ? (
                <s className="ml-2 text-xs font-normal text-[#4A4F55]">
                  {shopMoney(product.compare_at_minor, product.currency)}
                </s>
              ) : null}
            </span>
            <span className="text-xs font-bold text-[#111315]">
              +{pointsEarned(product.price_minor, ptsMultiplier)} pts
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#4A4F55]">
            Member{" "}
            <strong className="text-[#111315]">
              {shopMoney(memberPriceMinor(product.price_minor, discountPct), product.currency)}
            </strong>
          </p>

          <div className="sfLux-cardActions">
            <button
              type="button"
              disabled={!inStock || adding}
              onClick={() => onQuickAdd(product)}
              className="sfLux-quickAdd"
            >
              {adding ? "Adding…" : inStock ? "Add to Bag" : "Sold Out"}
            </button>
            <button
              type="button"
              onClick={() => onQuickView(product)}
              className="sfLux-quickView"
              aria-label={`Quick view ${product.title}`}
            >
              View
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function StoreHomepage({
  cms,
  products,
  query = "",
  collection = "all",
  sort = "featured",
  after = "",
  next = null,
  showMakers = false,
  makers = [],
}: {
  cms: ShopStorefrontCms;
  products: StorefrontProduct[];
  query?: string;
  collection?: string;
  sort?: string;
  after?: string;
  next?: string | null;
  /** The store lists nothing yet: introduce the brands instead of an empty shelf. */
  showMakers?: boolean;
  makers?: StoreMaker[];
}) {
  const router = useRouter();
  const [quickViewProduct, setQuickViewProduct] = useState<StorefrontProduct | null>(null);
  const [addingId, setAddingId] = useState("");
  const [bagNotice, setBagNotice] = useState("");

  const enabledDepartments = useMemo(
    () => cms.departments.filter((d) => d.enabled),
    [cms.departments],
  );

  const featuredProducts = useMemo(() => {
    if (cms.featuredShelf.productSlugs.length > 0) {
      const pinned = cms.featuredShelf.productSlugs
        .map((slug) => products.find((p) => p.slug === slug))
        .filter((p): p is StorefrontProduct => Boolean(p));
      if (pinned.length > 0) return pinned.slice(0, 4);
    }
    return products.slice(0, 4);
  }, [cms.featuredShelf.productSlugs, products]);

  const isDefaultFirstPage = !after && !query && collection !== "tngo-collabs";

  async function handleQuickAdd(product: StorefrontProduct) {
    setAddingId(product.id);
    setBagNotice("");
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
      setBagNotice(`Added ${product.title} to your bag.`);
    } catch (err) {
      setBagNotice((err as Error).message);
    } finally {
      setAddingId("");
    }
  }

  return (
    <div className="storeTheme">
      {/* 1. CMS ANNOUNCEMENT BAR */}
      {cms.announcement.enabled ? (
        <div className="sfLux-announce" data-tone={cms.announcement.tone}>
          <span>{cms.announcement.text}</span>
          {cms.announcement.ctaLabel ? (
            <Link
              href={safeStoreHref(cms.announcement.ctaHref, "/sign-up")}
              className="sfLux-announceCta"
            >
              {cms.announcement.ctaLabel}
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* 2. FLAGSHIP LUXURY HERO */}
      <header className="sfLux-hero">
        <div className="tv-container">
          <div className="sfLux-nav">
            <span className="text-base font-bold">TNGO Store</span>
            <nav aria-label="Shop navigation">
              <a href="#catalogue" className="hover:underline">
                {showMakers ? "Brands" : "Products"}
              </a>
              <a href="#departments" className="hover:underline">
                Departments
              </a>
              <Link href="/shop/collections/tngo-collabs" className="hover:underline">
                TNGO Collabs
              </Link>
              <Link href="/shop/dealers" className="hover:underline">
                Find a dealer
              </Link>
              <Link href="/shop/ffl-guide" className="hover:underline">
                How buying works
              </Link>
            </nav>
            <div className="sfLux-accountLinks">
              <Link href="/shop/cart" className="sfLux-btnOutline">
                Bag
              </Link>
              <Link href="/shop/orders" className="sfLux-btnOutline">
                Orders
              </Link>
            </div>
          </div>

          <div className="sfLux-heroGrid" data-media="true">
            <div className="sfLux-campaign">
              <div>
                {cms.hero.badgeText ? (
                  <span className="sfLux-heroBadge">{cms.hero.badgeText}</span>
                ) : null}
                {cms.hero.kicker ? <p className="sfLux-heroKicker">{cms.hero.kicker}</p> : null}
                <h1 className="sfLux-heroTitle">{cms.hero.headline}</h1>
              </div>
              <div>
                <p className="sfLux-heroSub">{cms.hero.subheadline}</p>
                <div className="sfLux-heroActions">
                  <Link
                    href={safeStoreHref(cms.hero.primaryCtaHref, "#catalogue")}
                    className="sfLux-btnDark"
                  >
                    {cms.hero.primaryCtaLabel}
                  </Link>
                  {cms.hero.secondaryCtaLabel ? (
                    <Link
                      href={safeStoreHref(
                        cms.hero.secondaryCtaHref,
                        "/shop/collections/tngo-collabs",
                      )}
                      className="sfLux-btnOutline"
                    >
                      {cms.hero.secondaryCtaLabel}
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="sfLux-heroStage">
              {cms.hero.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cms.hero.imageUrl} alt={cms.hero.imageAlt} />
              ) : (
                <Photo photo={HERO_PHOTO} sizes="(min-width: 1024px) 58vw, 100vw" eager />
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 3. SHOP BY DEPARTMENT */}
      {enabledDepartments.length > 0 ? (
        <section id="departments" className="sfLux-section">
          <div className="tv-container">
            <div className="sfLux-sectionHead">
              <h2 className="sfLux-h2">Departments</h2>
              {query || collection === "tngo-collabs" ? (
                <Link href="/shop#catalogue" className="sfLux-btnOutline">
                  Reset Filter
                </Link>
              ) : null}
            </div>
            <CardRow label="Departments" columns={3.3}>
              {enabledDepartments.map((dept) => {
                const matchedCol = findShopCollection(dept.filterKey);
                const isSelected =
                  (dept.filterKey === "tngo-collabs" && collection === "tngo-collabs") ||
                  (dept.filterKey !== "tngo-collabs" &&
                    query.toLowerCase() === dept.filterKey.toLowerCase());
                const photo = DEPARTMENT_PHOTOS[dept.filterKey];
                return (
                  <li key={dept.id}>
                    <button
                      type="button"
                      data-selected={isSelected}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (matchedCol) {
                          router.push(`/shop/collections/${matchedCol.slug}`);
                          return;
                        }
                        const target =
                          dept.filterKey === "tngo-collabs"
                            ? "/shop?collection=tngo-collabs#catalogue"
                            : `/shop?q=${encodeURIComponent(dept.filterKey)}#catalogue`;
                        router.push(isSelected ? "/shop#catalogue" : target);
                      }}
                      className="sfLux-deptTile"
                    >
                      {dept.imageUrl || photo ? (
                        <div className="sfLux-deptMedia">
                          {dept.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={dept.imageUrl} alt="" loading="lazy" />
                          ) : photo ? (
                            <Photo photo={photo} sizes="(min-width: 900px) 30vw, 82vw" />
                          ) : null}
                        </div>
                      ) : null}
                      <div>
                        <div className="sfLux-deptTitle">{dept.title}</div>
                        {dept.subtitle ? (
                          <div className="sfLux-deptSub">{dept.subtitle}</div>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </CardRow>
          </div>
        </section>
      ) : null}

      {/* 4. FEATURED DROPS SHELF */}
      {isDefaultFirstPage && cms.featuredShelf.enabled && featuredProducts.length > 0 ? (
        <section className="sfLux-section">
          <div className="tv-container">
            <div className="sfLux-sectionHead">
              <div>
                {cms.featuredShelf.eyebrow ? (
                  <p className="sfLux-eyebrow">{cms.featuredShelf.eyebrow}</p>
                ) : null}
                <h2 className="sfLux-h2">{cms.featuredShelf.title}</h2>
                {cms.featuredShelf.subtitle ? (
                  <p className="mt-1 text-sm text-[#4A4F55]">{cms.featuredShelf.subtitle}</p>
                ) : null}
              </div>
              {bagNotice ? (
                <div role="status" className="text-xs font-bold text-[#111315]">
                  {bagNotice}{" "}
                  <Link href="/shop/cart" className="underline">
                    View Bag
                  </Link>
                </div>
              ) : null}
            </div>

            <div className="sfLux-productGrid">
              {featuredProducts.map((product) => (
                <LuxuryProductCard
                  key={product.id}
                  product={product}
                  adding={addingId === product.id}
                  onQuickView={setQuickViewProduct}
                  onQuickAdd={(p) => void handleQuickAdd(p)}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 5. TNGO COLLABS EDITORIAL SPOTLIGHT */}
      {cms.collabs.enabled ? (
        <section id="collabs" className="sfLux-section sfLux-collabs">
          <div className="tv-container">
            <div className="sfLux-heroGrid" data-media="true">
              <div>
                {cms.collabs.eyebrow ? (
                  <p className="text-xs font-bold text-[#C6D92C]">{cms.collabs.eyebrow}</p>
                ) : null}
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  {cms.collabs.headline}
                </h2>
                <p className="mt-4 max-w-xl sfLux-collabsBody text-[#FFFFFF]">{cms.collabs.body}</p>
                {cms.collabs.tags.length > 0 ? (
                  <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
                    {cms.collabs.tags.map((tag) => (
                      <span key={tag} className="text-xs font-bold">
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="mt-7">
                  <Link href="/shop/collections/tngo-collabs" className="sfLux-btnDark">
                    {cms.collabs.ctaLabel}
                  </Link>
                </div>
              </div>

              <div className="sfLux-heroStage">
                {cms.collabs.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cms.collabs.imageUrl} alt={cms.collabs.headline} loading="lazy" />
                ) : (
                  <Photo photo={COLLABS_PHOTO} sizes="(min-width: 1024px) 58vw, 100vw" />
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 6. FULL SERVER-PAGINATED CATALOGUE */}
      <section id="catalogue" className="sfLux-section">
        <div className="tv-container">
          <div className="sfLux-sectionHead">
            <div>
              <h2 className="sfLux-h2">
                {collection === "tngo-collabs"
                  ? "TNGO Collabs"
                  : query
                    ? `Search: "${query}"`
                    : showMakers
                      ? "Brands"
                      : "All products"}
              </h2>
            </div>
            {showMakers ? (
              <Link href="/brands" className="sfLux-btnOutline">
                See all brands
              </Link>
            ) : null}
          </div>

          {showMakers ? (
            <StoreMakers makers={makers} />
          ) : (
            <StoreCatalogue
              products={products}
              query={query}
              collection={collection}
              sort={sort}
              after={after}
              next={next}
            />
          )}

          {/* 7. UPSELL & CROSS-SELL ENGINE */}
          {products.length > 0 ? (
            <div className="mt-12">
              <UpsellRail upsell={cms.upsell} products={products} />
            </div>
          ) : null}
        </div>
      </section>

      <OrderDelivery />

      {/* 8. TRUST STANDARDS */}
      <section className="tv-container storeStandards" aria-label="TNGO Store standards">
        {cms.standards.map((std) => (
          <div key={std.number} className="storeStandard">
            <strong>{std.title}</strong>
            <span>{std.body}</span>
          </div>
        ))}
      </section>

      {/* QUICK-VIEW MODAL */}
      {quickViewProduct ? (
        <div
          className="sfLux-modalBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label={quickViewProduct.title}
          onClick={() => setQuickViewProduct(null)}
        >
          <div className="sfLux-modal" onClick={(e) => e.stopPropagation()}>
            {quickViewProduct.image ? (
              <div className="sfLux-modalMedia">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={quickViewProduct.image}
                  alt={quickViewProduct.image_alt || quickViewProduct.title}
                />
              </div>
            ) : null}
            <div className="sfLux-modalBody">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="sfLux-cardBrand">{quickViewProduct.brand || "TNGO Store"}</span>
                  <button
                    type="button"
                    onClick={() => setQuickViewProduct(null)}
                    className="text-xs font-bold text-[#111315]"
                  >
                    Close
                  </button>
                </div>
                <h3 className="mt-2 text-2xl font-bold text-[#111315]">{quickViewProduct.title}</h3>
                <p className="mt-3 text-xl font-bold text-[#111315]">
                  {shopMoney(quickViewProduct.price_minor, quickViewProduct.currency)}
                </p>
                <p className="mt-1 text-xs text-[#4A4F55]">
                  TNGO Member Price:{" "}
                  <strong>
                    {shopMoney(
                      memberPriceMinor(
                        quickViewProduct.price_minor,
                        quickViewProduct.member_discount_pct ?? 10,
                      ),
                      quickViewProduct.currency,
                    )}
                  </strong>{" "}
                  · Earn +
                  {pointsEarned(
                    quickViewProduct.price_minor,
                    quickViewProduct.loyalty_points_multiplier ?? 10,
                  )}{" "}
                  pts
                </p>
                {quickViewProduct.requires_ffl ? (
                  <p className="mt-3 bg-[#F6F7F8] p-3 text-xs text-[#111315]">
                    This item ships to a licensed dealer of your choice, who completes the transfer.
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={addingId === quickViewProduct.id}
                  onClick={() => void handleQuickAdd(quickViewProduct)}
                  className="sfLux-btnDark w-full"
                >
                  {addingId === quickViewProduct.id ? "Adding to Bag…" : "Add to Bag"}
                </button>
                <Link
                  href={`/shop/${encodeURIComponent(quickViewProduct.slug)}`}
                  className="sfLux-btnOutline w-full"
                >
                  Full details
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
