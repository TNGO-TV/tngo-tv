import type { Metadata } from "next";
import { safeJsonLd } from "../../../lib/domain/safe-json-ld";
import { SHOP_ORIGIN } from "../../../lib/domain/shop-seo";
import { searchFflDealers } from "../../../lib/server/ffl-directory";
import { ShopShell } from "../shop-shell";
import { DealerMapClient } from "./dealer-map-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "FFL Dealer Map — Find a Local Licensed Dealer | TNGO Store",
  description:
    "Search licensed US FFL dealers by ZIP code, city, state, or name on shop.tngo.tv for smooth, tracked local firearm delivery.",
  alternates: { canonical: `${SHOP_ORIGIN}/shop/dealers` },
  robots: { index: true, follow: true },
};

export default async function ShopDealersPage() {
  const initial = await searchFflDealers({ limit: 40 }).catch(() => ({
    dealers: [],
    totalActive: 0,
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "TNGO Store", item: `${SHOP_ORIGIN}/shop` },
          {
            "@type": "ListItem",
            position: 2,
            name: "FFL Dealer Map",
            item: `${SHOP_ORIGIN}/shop/dealers`,
          },
        ],
      },
      {
        "@type": "WebPage",
        name: "TNGO Store FFL Dealer Map",
        url: `${SHOP_ORIGIN}/shop/dealers`,
      },
    ],
  };

  return (
    <ShopShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <DealerMapClient initialDealers={initial.dealers} initialTotalActive={initial.totalActive} />
    </ShopShell>
  );
}
