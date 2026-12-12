import { safeJsonLd } from "../../lib/domain/safe-json-ld";
import type { Metadata } from "next";
import React from "react";
import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { getPublishedShopCms } from "../../lib/server/shop-cms";
import { buildCatalogueJsonLd, SHOP_ORIGIN } from "../../lib/domain/shop-seo";
import { AgeGateBoundary } from "../age-gate";
import { LoyaltyBar } from "./loyalty-bar";
import { StoreHomepage } from "./store-homepage";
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
  const query = param("q");
  const collection = param("collection");
  const sort = param("sort");
  const after = param("after");

  const [{ products, next }, cms] = await Promise.all([
    shopCatalogue(after, undefined, { query, collection, sort }).catch((error) => {
      if (!(error instanceof Error && error.name === "AbortError"))
        logError("payments.shop.catalogue", error);
      return { products: [], next: null };
    }),
    getPublishedShopCms(),
  ]);
  const jsonLd = buildCatalogueJsonLd(products);

  return (
    <div className="storePage">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface">
        <LoyaltyBar />
        <StoreHomepage
          cms={cms}
          products={products}
          query={query}
          collection={collection}
          sort={sort}
          after={after}
          next={next}
        />
      </main>
    </div>
  );
}
