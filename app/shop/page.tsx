import { safeJsonLd } from "../../lib/domain/safe-json-ld";
import type { Metadata } from "next";
import React from "react";
import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { getPublishedShopCms } from "../../lib/server/shop-cms";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { channelMark } from "../../lib/domain/brand-presentation";
import { buildCatalogueJsonLd, SHOP_ORIGIN } from "../../lib/domain/shop-seo";
import { AgeGateBoundary } from "../age-gate";
import { StoreHomepage } from "./store-homepage";
import "./storefront.css";

export const metadata: Metadata = {
  title: "TNGO Store: rifles, optics and range gear",
  description:
    "Firearms, optics, range gear and apparel from TNGO TV, plus short runs made with the brands on TNGO.",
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
    title: "TNGO Store: rifles, optics and range gear",
    description: "Firearms, optics, range gear and apparel from TNGO TV.",
  },
  twitter: {
    card: "summary_large_image",
    title: "TNGO Store: rifles, optics and range gear",
    description: "Firearms, optics, range gear and apparel from TNGO TV.",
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
  // Until the store lists products, its shelf introduces the brands that have a TNGO channel.
  const showMakers = products.length === 0 && !query && collection !== "tngo-collabs" && !after;
  const makers = showMakers
    ? await getVerifiedFoundingBrandChannels()
        .then((channels) =>
          channels
            // The Brands page leaves it out too.
            .filter((channel) => channel.slug !== "proof-research")
            .map((channel) => ({
              slug: channel.slug,
              name: channel.name,
              href: channel.channelPath,
              // The tiles are wide, so they carry the full logo rather than the small-tile mark.
              ...channelMark({ ...channel.logo, compact: undefined }),
            }))
            .filter((maker) => maker.logo),
        )
        .catch((error) => {
          logError("payments.shop.makers", error);
          return [];
        })
    : [];
  const jsonLd = buildCatalogueJsonLd(products);

  return (
    <div className="storePage">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface storeSurface">
        <StoreHomepage
          cms={cms}
          products={products}
          showMakers={showMakers}
          makers={makers}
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
