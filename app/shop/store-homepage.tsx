"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { shopMoney } from "../../lib/domain/shop-money";
import type { ShopStorefrontCms } from "../../lib/domain/shop-cms";
import type { StorefrontProduct } from "./store-catalogue";
import { UpsellRail } from "./upsell-rail";
import "./store-luxury.css";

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
        <Link
          href={`/shop/${encodeURIComponent(product.slug)}`}
          className="flex h-full w-full items-center justify-center"
        >
          {product.image ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={product.image} alt={product.image_alt || product.title} loading="lazy" />
          ) : null}
        </Link>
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
            <span className="text-base font-extrabold text-[#0e110f]">
              {shopMoney(product.price_minor, product.currency)}
              {product.compare_at_minor && product.compare_at_minor > product.price_minor ? (
                <s className="ml-2 text-xs font-normal text-[#7a827c]">
                  {shopMoney(product.compare_at_minor, product.currency)}
                </s>
              ) : null}
            </span>
            <span className="tv-mono text-[11px] font-bold text-[#4e6100]">
              +{pointsEarned(product.price_minor, ptsMultiplier)} pts
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#545c56]">
            Member{" "}
            <strong className="text-[#0e110f]">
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
}: {
  cms: ShopStorefrontCms;
  products: StorefrontProduct[];
}) {
  const router = useRouter();
  const [selectedDept, setSelectedDept] = useState<string>("all");
  const [selectedBrand, setSelectedBrand] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"featured" | "price-asc" | "price-desc">("featured");
  const [quickViewProduct, setQuickViewProduct] = useState<StorefrontProduct | null>(null);
  const [addingId, setAddingId] = useState("");
  const [bagNotice, setBagNotice] = useState("");

  const enabledDepartments = useMemo(
    () => cms.departments.filter((d) => d.enabled),
    [cms.departments],
  );

  const brands = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.brand?.trim()) set.add(p.brand.trim());
    }
    return Array.from(set).sort();
  }, [products]);

  const featuredProducts = useMemo(() => {
    if (cms.featuredShelf.productSlugs.length > 0) {
      const pinned = cms.featuredShelf.productSlugs
        .map((slug) => products.find((p) => p.slug === slug))
        .filter((p): p is StorefrontProduct => Boolean(p));
      if (pinned.length > 0) return pinned.slice(0, 4);
    }
    return products.slice(0, 4);
  }, [cms.featuredShelf.productSlugs, products]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = [...products];
    if (selectedDept !== "all") {
      if (selectedDept === "tngo-collabs") {
        list = list.filter(
          (p) =>
            p.collection === "tngo-collabs" ||
            p.collection === "kit-boxes" ||
            /collab|cerakote|kit|box|limited|edition/i.test(
              `${p.title} ${p.slug} ${p.badge ?? ""}`,
            ),
        );
      } else {
        list = list.filter((p) =>
          `${p.title} ${p.slug} ${p.collection ?? ""} ${p.brand ?? ""} ${p.badge ?? ""}`
            .toLowerCase()
            .includes(selectedDept.toLowerCase()),
        );
      }
    }
    if (selectedBrand !== "all") {
      list = list.filter((p) => (p.brand ?? "").toLowerCase() === selectedBrand.toLowerCase());
    }
    if (q) {
      list = list.filter((p) =>
        `${p.title} ${p.slug} ${p.brand ?? ""} ${p.badge ?? ""}`.toLowerCase().includes(q),
      );
    }
    if (sort === "price-asc") list.sort((a, b) => a.price_minor - b.price_minor);
    if (sort === "price-desc") list.sort((a, b) => b.price_minor - a.price_minor);
    return list;
  }, [products, query, selectedBrand, selectedDept, sort]);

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
      setBagNotice(`✓ Added ${product.title} to your bag.`);
    } catch (err) {
      setBagNotice((err as Error).message);
    } finally {
      setAddingId("");
    }
  }

  return (
    <div>
      {/* 1. CMS ANNOUNCEMENT BAR */}
      {cms.announcement.enabled ? (
        <div className="sfLux-announce" data-tone={cms.announcement.tone}>
          <span>{cms.announcement.text}</span>
          {cms.announcement.ctaLabel ? (
            <Link href={cms.announcement.ctaHref} className="sfLux-announceCta">
              {cms.announcement.ctaLabel} →
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* 2. FLAGSHIP LUXURY HERO */}
      <header className="sfLux-hero">
        <div className="tv-container">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#dedad0] pb-4">
            <span className="tv-mono text-xs font-extrabold tracking-widest text-[#0e110f]">
              SHOP.TNGO.TV
            </span>
            <nav className="flex flex-wrap items-center gap-3" aria-label="Shop navigation">
              <a
                href="#catalogue"
                className="tv-mono text-xs font-bold text-[#0e110f] hover:underline"
              >
                Catalogue
              </a>
              <a
                href="#departments"
                className="tv-mono text-xs font-bold text-[#0e110f] hover:underline"
              >
                Departments
              </a>
              <a
                href="#collabs"
                className="tv-mono text-xs font-bold text-[#0e110f] hover:underline"
              >
                TNGO Collabs
              </a>
              <Link href="/shop/cart" className="sfLux-btnOutline !min-h-[36px] !px-4 !text-[11px]">
                Bag
              </Link>
              <Link
                href="/shop/orders"
                className="sfLux-btnOutline !min-h-[36px] !px-4 !text-[11px]"
              >
                Orders
              </Link>
            </nav>
          </div>

          <div className="sfLux-heroGrid">
            <div>
              {cms.hero.badgeText ? (
                <span className="sfLux-heroBadge">{cms.hero.badgeText}</span>
              ) : null}
              <p className="sfLux-heroKicker">{cms.hero.kicker}</p>
              <h1 className="sfLux-heroTitle">{cms.hero.headline}</h1>
              <p className="sfLux-heroSub">{cms.hero.subheadline}</p>
              <div className="sfLux-heroActions">
                <a href={cms.hero.primaryCtaHref} className="sfLux-btnDark">
                  {cms.hero.primaryCtaLabel}
                </a>
                {cms.hero.secondaryCtaLabel ? (
                  <a href={cms.hero.secondaryCtaHref} className="sfLux-btnOutline">
                    {cms.hero.secondaryCtaLabel}
                  </a>
                ) : null}
              </div>
            </div>

            <div className="sfLux-heroStage">
              {cms.hero.imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={cms.hero.imageUrl}
                  alt={cms.hero.imageAlt}
                  className="sfLux-heroStageImg"
                />
              ) : (
                <div className="sfLux-heroStageFallback">
                  <p className="tv-mono text-[11px] font-bold tracking-widest text-[#c8e600]">
                    TNGO FLAGSHIP ARMORY
                  </p>
                  <p className="mt-2 text-lg font-bold text-white">
                    Upload your campaign hero in shop.tngo.tv/cms
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 3. SHOP BY DEPARTMENT */}
      {enabledDepartments.length > 0 ? (
        <section id="departments" className="sfLux-section bg-[#faf9f6]">
          <div className="tv-container">
            <div className="sfLux-sectionHead">
              <div>
                <p className="sfLux-eyebrow">ARCHITECTURAL DEPARTMENTS</p>
                <h2 className="sfLux-h2">Shop by Category</h2>
              </div>
              {selectedDept !== "all" ? (
                <button
                  type="button"
                  onClick={() => setSelectedDept("all")}
                  className="sfLux-btnOutline !min-h-[36px] !px-4 !text-[11px]"
                >
                  Reset Filter
                </button>
              ) : null}
            </div>
            <div className="sfLux-depts">
              {enabledDepartments.map((dept) => (
                <button
                  key={dept.id}
                  type="button"
                  data-selected={selectedDept === dept.filterKey ? "true" : "false"}
                  onClick={() => {
                    setSelectedDept((prev) => (prev === dept.filterKey ? "all" : dept.filterKey));
                    document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="sfLux-deptTile"
                >
                  {dept.imageUrl ? (
                    <div className="sfLux-deptMedia">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={dept.imageUrl} alt={dept.title} loading="lazy" />
                    </div>
                  ) : null}
                  <div>
                    <div className="sfLux-deptTitle">{dept.title}</div>
                    {dept.subtitle ? <div className="sfLux-deptSub">{dept.subtitle}</div> : null}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 4. FEATURED DROPS SHELF */}
      {cms.featuredShelf.enabled && featuredProducts.length > 0 ? (
        <section className="sfLux-section bg-white">
          <div className="tv-container">
            <div className="sfLux-sectionHead">
              <div>
                <p className="sfLux-eyebrow">{cms.featuredShelf.eyebrow}</p>
                <h2 className="sfLux-h2">{cms.featuredShelf.title}</h2>
                {cms.featuredShelf.subtitle ? (
                  <p className="mt-1 text-sm text-[#545c56]">{cms.featuredShelf.subtitle}</p>
                ) : null}
              </div>
              {bagNotice ? (
                <div role="status" className="tv-mono text-xs font-bold text-[#2b4200]">
                  {bagNotice}{" "}
                  <Link href="/shop/cart" className="underline">
                    View Bag →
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
        <section id="collabs" className="sfLux-section bg-[#0e110f] text-white">
          <div className="tv-container">
            <div className="sfLux-heroGrid">
              <div>
                <p className="tv-mono text-xs font-bold tracking-widest text-[#c8e600]">
                  {cms.collabs.eyebrow}
                </p>
                <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  {cms.collabs.headline}
                </h2>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-[#b8c0ba]">
                  {cms.collabs.body}
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {cms.collabs.tags.map((tag) => (
                    <span
                      key={tag}
                      className="tv-mono border border-[#2a312d] bg-[#161a18] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d9dfd9]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="mt-7">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDept("tngo-collabs");
                      document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" });
                    }}
                    className="inline-flex min-h-[46px] items-center justify-center bg-[#c8e600] px-6 font-mono text-xs font-bold uppercase tracking-wider text-[#0e110f] hover:bg-[#d8f61f]"
                  >
                    {cms.collabs.ctaLabel} →
                  </button>
                </div>
              </div>

              <div className="sfLux-heroStage border-[#262c28] bg-[#141816]">
                {cms.collabs.imageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={cms.collabs.imageUrl}
                    alt={cms.collabs.headline}
                    className="sfLux-heroStageImg"
                  />
                ) : (
                  <div className="sfLux-heroStageFallback">
                    <p className="tv-mono text-[11px] font-bold tracking-widest text-[#c8e600]">
                      TNGO COLLABS
                    </p>
                    <p className="mt-2 text-sm text-[#a6afa8]">
                      Custom Cerakote drops &amp; monthly kit boxes
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 6. FULL FILTERABLE CATALOGUE */}
      <section id="catalogue" className="sfLux-section bg-[#faf9f6]">
        <div className="tv-container">
          <div className="sfLux-sectionHead">
            <div>
              <p className="sfLux-eyebrow">COMPLETE INVENTORY</p>
              <h2 className="sfLux-h2">
                {selectedDept === "all" ? "All Gear & Hardware" : `Filtered: ${selectedDept}`}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Search store catalogue"
                placeholder="Search rifles, optics, brands…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-[40px] border border-[#d4d0c5] bg-white px-3 text-sm text-[#0e110f]"
              />
              {brands.length > 0 ? (
                <select
                  aria-label="Filter by brand"
                  value={selectedBrand}
                  onChange={(e) => setSelectedBrand(e.target.value)}
                  className="min-h-[40px] border border-[#d4d0c5] bg-white px-3 text-xs font-bold text-[#0e110f]"
                >
                  <option value="all">All Brands</option>
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              ) : null}
              <select
                aria-label="Sort products"
                value={sort}
                onChange={(e) => setSort(e.target.value as "featured" | "price-asc" | "price-desc")}
                className="min-h-[40px] border border-[#d4d0c5] bg-white px-3 text-xs font-bold text-[#0e110f]"
              >
                <option value="featured">Featured</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          {filteredProducts.length > 0 ? (
            <div className="sfLux-productGrid">
              {filteredProducts.map((product) => (
                <LuxuryProductCard
                  key={product.id}
                  product={product}
                  adding={addingId === product.id}
                  onQuickView={setQuickViewProduct}
                  onQuickAdd={(p) => void handleQuickAdd(p)}
                />
              ))}
            </div>
          ) : (
            <div className="border border-[#e2dfd6] bg-white p-10 text-center">
              <h3 className="text-xl font-bold text-[#0e110f]">
                {products.length === 0
                  ? "Flagship inventory is preparing for drop"
                  : "No matching products"}
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm text-[#545c56]">
                {products.length === 0
                  ? "Publish products and TNGO Collabs directly from shop.tngo.tv/cms and they appear here immediately."
                  : "Clear your search or department filter to browse the complete catalogue."}
              </p>
              {products.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDept("all");
                    setSelectedBrand("all");
                    setQuery("");
                  }}
                  className="sfLux-btnDark mt-5"
                >
                  Show All Gear
                </button>
              ) : null}
            </div>
          )}

          {/* 7. UPSELL & CROSS-SELL ENGINE */}
          {products.length > 0 ? (
            <div className="mt-12">
              <UpsellRail upsell={cms.upsell} products={products} />
            </div>
          ) : null}
        </div>
      </section>

      {/* 8. TRUST STANDARDS */}
      <section className="storeStandards" aria-label="TNGO Store standards">
        {cms.standards.map((std) => (
          <div key={std.number} className="storeStandard">
            <span className="storeStandardNum">{std.number}</span>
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
            <div className="sfLux-modalMedia">
              {quickViewProduct.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={quickViewProduct.image}
                  alt={quickViewProduct.image_alt || quickViewProduct.title}
                />
              ) : null}
            </div>
            <div className="sfLux-modalBody">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="sfLux-cardBrand">{quickViewProduct.brand || "TNGO STORE"}</span>
                  <button
                    type="button"
                    onClick={() => setQuickViewProduct(null)}
                    className="tv-mono text-xs font-bold text-[#0e110f]"
                  >
                    CLOSE ✕
                  </button>
                </div>
                <h3 className="mt-2 text-2xl font-extrabold text-[#0e110f]">
                  {quickViewProduct.title}
                </h3>
                <p className="mt-3 text-xl font-extrabold text-[#0e110f]">
                  {shopMoney(quickViewProduct.price_minor, quickViewProduct.currency)}
                </p>
                <p className="mt-1 text-xs text-[#545c56]">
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
                  <p className="mt-3 border border-[#c8e600] bg-[#f7fbd9] p-3 text-xs text-[#243000]">
                    <strong>Welcoming FFL Coordination:</strong> Ships safely to your preferred
                    local licensed FFL dealer.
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
                  View Full Specs &amp; Details →
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
