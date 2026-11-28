import type { LayoutNode, NodeBinding, RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices, frameTree } from "../figma-layouts/bind";

type Tree = ReturnType<typeof frameTree>;
type Set = (node: LayoutNode | undefined, binding: NodeBinding) => void;
export const shopMoney = (minor: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);

/** Shop navigation tabs shared by the Shop, Cart and Orders frames. */
export function bindShopTabs(tree: Tree, set: Set) {
  const nav = tree.section("Shop navigation");
  if (nav)
    for (const tab of tree.find(nav, "Tab")) {
      const href = (
        { Shop: "/shop", Cart: "/shop/cart", Orders: "/shop/orders" } as Record<string, string>
      )[tree.textIn(tab)?.text ?? ""];
      if (href) set(tab, { href });
    }
}

export type CartLine = {
  product_id: string;
  title: string;
  price_minor: number;
  quantity: number;
  status?: string;
  stock?: number;
};
export type CartActions = {
  remove: (productId: string) => void;
  checkout: () => void;
  checkoutDisabled: boolean;
  busy: boolean;
  currency?: string;
};

/** Cart frames: each line fills an Order row (Remove empties it), Total and Checkout. */
export function shopCartBindings(layouts: RouteLayouts, lines: CartLine[], actions: CartActions) {
  return bindDevices(layouts, (tree, set) => {
    bindShopTabs(tree, set);
    const list = tree.sections("Orders").find((node) => tree.find(node, "Order").length);
    if (list)
      tree.find(list, "Order").forEach((row, index) => {
        const line = lines[index];
        const remove = tree.find(row, "Button")[0];
        if (!line) {
          set(remove, { onClick: () => undefined, disabled: true, label: "Remove" });
          return;
        }
        set(tree.textNamed(row, "Title"), { text: line.title });
        const unavailable =
          line.status !== undefined &&
          (line.status !== "published" || (line.stock ?? 0) < line.quantity);
        set(tree.textNamed(row, "Label"), {
          text: unavailable ? "Unavailable" : `Quantity ${line.quantity}`,
        });
        set(tree.textNamed(row, "Price"), {
          text: shopMoney(line.price_minor * line.quantity, actions.currency),
        });
        set(remove, {
          onClick: () => actions.remove(line.product_id),
          disabled: actions.busy,
          label: `Remove ${line.title}`,
        });
      });
    const total = tree.section("Total");
    if (total && lines.length)
      set(tree.textNamed(total, "Price"), {
        text: shopMoney(
          lines.reduce((sum, line) => sum + line.price_minor * line.quantity, 0),
          actions.currency,
        ),
      });
    const checkout = tree
      .children(tree.section("Content") ?? tree.root)
      .find((node) => tree.base(node) === "Button");
    set(checkout, {
      onClick: actions.checkout,
      disabled: actions.checkoutDisabled || actions.busy,
      label: "Checkout",
    });
  });
}

export type OrderSummary = { id: string; status: string; amount_minor: number; currency: string };

/** Orders frames: one Order row per order, each with View; Shop returns to the catalogue. */
export function shopOrdersBindings(layouts: RouteLayouts, orders: OrderSummary[]) {
  return bindDevices(layouts, (tree, set) => {
    bindShopTabs(tree, set);
    const list = tree.sections("Orders").find((node) => tree.find(node, "Order").length);
    if (list)
      tree.find(list, "Order").forEach((row, index) => {
        const order = orders[index];
        if (!order) return;
        set(tree.textNamed(row, "Title"), { text: order.id });
        set(tree.textNamed(row, "Label"), { text: order.status.replaceAll("_", " ") });
        set(tree.textNamed(row, "Price"), { text: shopMoney(order.amount_minor, order.currency) });
        set(tree.find(row, "Button")[0], {
          href: `/shop/orders/${encodeURIComponent(order.id)}`,
          label: `View order ${order.id}`,
        });
      });
    const shop = tree
      .children(tree.section("Content") ?? tree.root)
      .find((node) => tree.base(node) === "Button");
    set(shop, { href: "/shop" });
  });
}

export type ProductView = {
  id: string;
  title: string;
  price_minor: number;
  currency?: string;
  image?: string | null;
  stock: number;
};

/** Product frames: the product's title, picture and price, and Add to cart. */
export function shopProductBindings(
  layouts: RouteLayouts,
  product: ProductView | null,
  add: { onClick: () => void; busy: boolean },
) {
  return bindDevices(layouts, (tree, set) => {
    bindShopTabs(tree, set);
    const content = tree.section("Content") ?? tree.root;
    const direct = tree.children(content);
    const tile = tree.find(content, "Tile")[0];
    if (product) {
      set(
        direct.find((node) => node.text !== null && tree.base(node) === "Title"),
        { text: product.title, heading: "h1" },
      );
      if (tile) {
        if (product.image)
          set(tree.find(tile, "Media")[0], {
            image: { src: product.image, alt: product.title, priority: true },
          });
        set(tree.textNamed(tile, "Title"), { text: product.title });
        set(tree.textNamed(tile, "Meta"), {
          text:
            product.stock < 1
              ? `${shopMoney(product.price_minor, product.currency)} · Sold out`
              : shopMoney(product.price_minor, product.currency),
        });
      }
    }
    set(
      direct.find((node) => tree.base(node) === "Button"),
      {
        onClick: add.onClick,
        disabled: add.busy || !product || product.stock < 1,
        label: product ? `Add ${product.title} to cart` : "Add to cart",
      },
    );
  });
}
