import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/shop.json";
import { shopCatalogueBindings } from "./shop-exact-bindings";
export const metadata = { title: "Shop | TNGO TV" };
export const dynamic = "force-dynamic";
export default async function ShopPage() {
  const { products } = await shopCatalogue().catch((error) => {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.shop.catalogue", error);
    return { products: [] };
  });
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={shopCatalogueBindings(frames, products)} />;
}
