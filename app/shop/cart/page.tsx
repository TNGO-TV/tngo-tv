import { ShopShell } from "../shop-shell";
import { ShopApp } from "../shop-app";
import { shopCatalogue } from "../../../lib/server/shop";
import { getPublishedShopCms } from "../../../lib/server/shop-cms";
import { UpsellRail } from "../upsell-rail";
import { SelectedFflBanner } from "../selected-ffl-banner";
import "../shop-internal.css";

export const metadata = { title: "Cart | TNGO Store" };
export const dynamic = "force-dynamic";

export default async function CartPage() {
  const [{ products }, cms] = await Promise.all([
    shopCatalogue().catch(() => ({ products: [] })),
    getPublishedShopCms(),
  ]);

  return (
    <ShopShell>
      <SelectedFflBanner />
      <ShopApp mode="cart" />
      <div className="tv-container py-8">
        <UpsellRail upsell={cms.upsell} products={products} />
      </div>
    </ShopShell>
  );
}
