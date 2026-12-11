import { safeJsonLd } from "../../lib/domain/safe-json-ld";
import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { buildCatalogueJsonLd, SHOP_ORIGIN } from "../../lib/domain/shop-seo";
import { AgeGateBoundary } from "../age-gate";
import { LoyaltyBar } from "./loyalty-bar";
import { StoreCatalogue } from "./store-catalogue";
import "./storefront.css";

export const metadata: Metadata = {
  title: "TNGO Store — Precision Gear & TNGO Collabs | shop.tngo.tv",
  description:
    "Precision gear, TNGO Collabs, custom Cerakote releases, and range equipment — open to everyone, with Member Discounts and Loyalty Points on every purchase.",
  alternates: { canonical: `${SHOP_ORIGIN}/` },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName: "TNGO Store",
    url: `${SHOP_ORIGIN}/`,
    title: "TNGO Store — Precision Gear & TNGO Collabs",
    description:
      "Built for shooters. Open to everyone, with TNGO Member Discounts and Loyalty Points on every order.",
  },
  twitter: {
    card: "summary_large_image",
    title: "TNGO Store — Precision Gear & TNGO Collabs",
    description:
      "Precision gear, TNGO Collabs, and range equipment with Member Discounts and Loyalty Points.",
  },
};

export const dynamic = "force-dynamic";

export default async function ShopPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const param = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : "");
  const query = param("q"),
    collection = param("collection"),
    sort = param("sort");
  const after = param("after");
  const { products, next } = await shopCatalogue(after, undefined, {
    query,
    collection,
    sort,
  }).catch((error) => {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.shop.catalogue", error);
    return { products: [], next: null };
  });
  const jsonLd = buildCatalogueJsonLd(products);

  return (
    <div className="storePage">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface">
        <LoyaltyBar />

        <header className="storeMasthead">
          <div className="tv-container">
            <div className="storeMastheadInner">
              <div className="storeHeroCopy">
                <p className="storeEyebrow">
                  <span className="storeEyebrowDot" aria-hidden="true" />
                  <span>SHOP.TNGO.TV · BUILT FOR SHOOTERS</span>
                </p>
                <h1 className="storeHeroTitle">Precision gear. Zero friction.</h1>
                <p className="storeHeroLede">
                  A welcoming, architectural storefront built for lawful gun owners and shooters.
                  Open to everyone — with exclusive Member Discounts and Loyalty Points on every
                  order.
                </p>
              </div>
              <nav className="storeNav" aria-label="Shop">
                <Link href="/shop" className="storeBtnPrimary">
                  Catalogue
                </Link>
                <Link href="/shop/cart" className="storeBtnGhost">
                  Cart
                </Link>
                <Link href="/shop/orders" className="storeBtnGhost">
                  Orders
                </Link>
              </nav>
            </div>
          </div>
        </header>

        <section className="storeStandards" aria-label="TNGO Store standards">
          <div className="storeStandard">
            <span className="storeStandardNum">01</span>
            <strong>Backed by real media</strong>
            <span>
              Watch real range tests and verified brand channels on TNGO TV before you buy.
            </span>
          </div>
          <div className="storeStandard">
            <span className="storeStandardNum">02</span>
            <strong>Welcoming, smooth fulfillment</strong>
            <span>
              Direct doorstep shipping on gear and respectful FFL coordination when required.
            </span>
          </div>
          <div className="storeStandard">
            <span className="storeStandardNum">03</span>
            <strong>Member pricing &amp; Loyalty Points</strong>
            <span>
              TNGO Members carry their sign-in straight across from tngo.tv to save 10% and earn 10
              points per dollar.
            </span>
          </div>
        </section>

        <section className="py-10 lg:py-14">
          <div className="tv-container">
            <section className="storeCollabsBand" aria-label="TNGO Collabs featured collection">
              <div className="storeCollabsCopy">
                <p className="storeCollabsEyebrow">FEATURED COLLECTION · TNGO COLLABS</p>
                <h2>Custom Cerakote builds, monthly kit boxes &amp; partner drops.</h2>
                <p>
                  Limited-run co-branded gear crafted with verified TNGO manufacturers, Cerakote
                  artisans, and creators. Built for the range, never mass-market filler.
                </p>
              </div>
              <div className="storeCollabsTags">
                <span>Custom Cerakote</span>
                <span>Monthly Kit Boxes</span>
                <span>Partner Drops</span>
              </div>
            </section>

            <StoreCatalogue
              products={products}
              query={query}
              collection={collection}
              sort={sort}
              after={after}
              next={next}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
