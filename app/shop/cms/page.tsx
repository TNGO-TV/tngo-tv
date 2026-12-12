import type { Metadata } from "next";
import React from "react";
import { shopCatalogue } from "../../../lib/server/shop";
import { ShopShell } from "../shop-shell";
import { ShopCmsShell } from "./shop-cms-shell";

export const metadata: Metadata = {
  title: "TNGO Store CMS | shop.tngo.tv",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ShopCmsPage() {
  const { products } = await shopCatalogue().catch(() => ({ products: [] }));
  return (
    <ShopShell>
      <ShopCmsShell products={products} />
    </ShopShell>
  );
}
