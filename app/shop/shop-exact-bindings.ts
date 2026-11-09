import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../academy/academy-exact-bindings";

export type CatalogueProduct = { id: string; slug: string; title: string; price_minor: number; currency: string; image: string | null };
const money = (minor: number, currency = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);

/** /shop frames: Shop and Cart tabs, and published D1 products on the frame's 4:5 tiles in
 * order. Unfilled tiles keep their placeholders; prices are the server's. */
export function shopCatalogueBindings(layouts: RouteLayouts, products: CatalogueProduct[]) {
  return bindDevices(layouts, (tree, set) => {
    const nav = tree.section("Shop navigation");
    if (nav) for (const tab of tree.find(nav, "Tab")) {
      const label = tree.textIn(tab)?.text;
      if (label === "Shop") set(tab, { href: "/shop" });
      if (label === "Cart") set(tab, { href: "/shop/cart" });
      if (label === "Orders") set(tab, { href: "/shop/orders" });
    }
    const grid = tree.section("Products");
    if (grid) tree.find(grid, "Tile").forEach((tile, index) => {
      const product = products[index];
      if (!product) return;
      set(tile, { href: `/shop/${encodeURIComponent(product.slug)}`, label: product.title });
      if (product.image) set(tree.find(tile, "Media")[0], { image: { src: product.image, alt: product.title } });
      set(tree.textNamed(tile, "Title"), { text: product.title });
      set(tree.textNamed(tile, "Meta"), { text: money(product.price_minor, product.currency) });
    });
    bindFooter(tree, set);
  });
}
