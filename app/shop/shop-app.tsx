"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useSyncExternalStore } from "react";
import { useUser } from "@clerk/react";
import { useCustomerSessionEnabled } from "../account/account-panel";
import { hasCustomerSession } from "../../lib/client/customer-session";
import { Placecard, TextPlaceholder } from "../home-sections/placecard";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import cartLayouts from "../figma-layouts/data/shop--cart.json";
import ordersLayouts from "../figma-layouts/data/shop--orders.json";
import accountOrdersLayouts from "../figma-layouts/data/account--orders.json";
import { shopCartBindings, shopOrdersBindings, shopProductBindings } from "./shop-frame-bindings";
import productLayouts from "../figma-layouts/data/shop--_product.json";

type Product = {
  id: string;
  slug: string;
  title: string;
  price_minor: number;
  currency: string;
  stock: number;
  image: string | null;
};
type Line = {
  product_id: string;
  title: string;
  price_minor: number;
  quantity: number;
  status?: string;
  stock?: number;
};
type Order = {
  id: string;
  amount_minor: number;
  currency: string;
  status: string;
  refunded_minor: number;
  created_at: string;
  checkout_key?: string;
};
type Data = {
  pendingOrderId?: string | null;
  scope?: string;
  products?: Product[];
  product?: Product | null;
  items?: Line[];
  orders?: Order[];
  order?: Order;
  next?: string | null;
};
type Props = {
  mode: "catalogue" | "product" | "cart" | "orders" | "order";
  id?: string;
  inAccount?: boolean;
  initialProduct?: Product;
  viewer?: string;
};
export const shopMoney = (minor: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);
class ShopRequestError extends Error {
  constructor(readonly status: number) {
    super(
      status === 409
        ? "Changed. Retry."
        : status === 429
          ? "Retry shortly."
          : "Unavailable. Retry.",
    );
  }
}
async function api<T = Data>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api/shop/${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
  });
  if (!r.ok) {
    await r.arrayBuffer();
    throw new ShopRequestError(r.status);
  }
  return (await r.json()) as T;
}
export function ShopApp(props: Props) {
  const enabled = useCustomerSessionEnabled();
  return enabled ? (
    <SessionShop {...props} />
  ) : (
    <ShopView key={`${props.mode}:${props.id ?? ""}`} {...props} account={props.viewer ?? ""} />
  );
}
function SessionShop(props: Props) {
  const { user, isLoaded, isSignedIn } = useUser();
  return (
    <ShopView
      key={`${props.mode}:${props.id ?? ""}:${isLoaded && isSignedIn ? user.id : "signed-out"}`}
      {...props}
      account={isLoaded && isSignedIn ? user.id : ""}
    />
  );
}
function ShopView({
  mode,
  id,
  account,
  inAccount = false,
  initialProduct,
}: Props & { account: string }) {
  const router = useRouter();
  const [data, setData] = useState<Data>(initialProduct ? { product: initialProduct } : {}),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    [checkoutKey, setCheckoutKey] = useState("");
  const privatePage = ["cart", "orders", "order"].includes(mode),
    signedIn = Boolean(account);
  const storageKey = `tngo-shop-checkout:${account}`;
  const storedCheckoutKey = useSyncExternalStore(
    subscribeStorage,
    () => readCheckoutKey(storageKey),
    () => "",
  );
  const activeCheckoutKey = checkoutKey || storedCheckoutKey;
  const path =
    mode === "catalogue"
      ? "products"
      : mode === "product"
        ? `products/${encodeURIComponent(id ?? "")}`
        : mode === "order"
          ? `orders/${encodeURIComponent(id ?? "")}`
          : mode;
  useEffect(() => {
    if (initialProduct && !retry) return;
    if (privatePage && (!signedIn || !hasCustomerSession())) return;
    const controller = new AbortController();
    const pending =
      signedIn && mode === "orders" && location.pathname === "/account/orders"
        ? readCheckoutKey("tngo-shop-pending-product")
        : "";
    if (pending) {
      api("cart", { signal: controller.signal })
        .then((previous) =>
          api("cart", {
            method: "PUT",
            headers: { "x-tngo-account-scope": previous.scope ?? "" },
            body: JSON.stringify({
              productId: pending,
              quantity:
                (previous.items?.find((line) => line.product_id === pending)?.quantity ?? 0) + 1,
            }),
            signal: controller.signal,
          }),
        )
        .then(() => {
          if (!controller.signal.aborted) {
            sessionStorage.removeItem("tngo-shop-pending-product");
            location.replace("/shop/cart");
          }
        })
        .catch((reason) => {
          if (!controller.signal.aborted) {
            if (reason instanceof ShopRequestError && [400, 404, 409].includes(reason.status))
              sessionStorage.removeItem("tngo-shop-pending-product");
            setError("Unavailable. Retry.");
          }
        });
    } else
      api(path, { signal: controller.signal })
        .then((d) => {
          if (!controller.signal.aborted) {
            if (mode === "cart" && (d.items?.length ?? 0) > 0) {
              sessionStorage.removeItem(storageKey);
              setCheckoutKey("");
            }
            setData(d);
          }
        })
        .catch((reason) => {
          if (
            !controller.signal.aborted &&
            !(mode === "product" && reason instanceof ShopRequestError && reason.status === 404)
          )
            setError("Unavailable. Retry.");
        });
    return () => controller.abort();
  }, [initialProduct, path, privatePage, signedIn, retry, mode, storageKey]);
  useEffect(() => {
    if (
      mode !== "order" ||
      !signedIn ||
      !hasCustomerSession() ||
      !data.order ||
      !["creating", "open"].includes(data.order.status)
    )
      return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (!hasCustomerSession()) return;
      api(path, { signal: controller.signal })
        .then((result) => {
          if (!controller.signal.aborted) setData(result);
        })
        .catch(() => {
          if (!controller.signal.aborted) setError("Unavailable. Retry.");
        });
    }, 5000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mode, signedIn, path, data.order]);
  const mutate = useCallback(
    async (productId: string, quantity: number) => {
      if (!signedIn || !hasCustomerSession()) {
        try {
          sessionStorage.setItem("tngo-shop-pending-product", productId);
          router.push("/sign-in?return_to=%2Faccount%2Forders");
        } catch {
          setError("Unavailable. Retry.");
        }
        return;
      }
      setBusy(true);
      setError("");
      try {
        const previous = mode === "product" ? await api("cart") : null;
        const next =
          mode === "product"
            ? (previous?.items?.find((line) => line.product_id === productId)?.quantity ?? 0) +
              quantity
            : quantity;
        const cart = await api("cart", {
          method: "PUT",
          headers: { "x-tngo-account-scope": previous?.scope ?? data.scope ?? "" },
          body: JSON.stringify({ productId, quantity: next }),
        });
        setCheckoutKey("");
        sessionStorage.removeItem(storageKey);
        if (mode === "cart") setData(cart);
        else router.push("/shop/cart");
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [router, signedIn, mode, storageKey, data.scope],
  );
  async function checkout() {
    if (!signedIn || !hasCustomerSession()) return;
    if (mode === "cart" && !data.items?.length && data.pendingOrderId) {
      router.push(`/shop/orders/${encodeURIComponent(data.pendingOrderId)}`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const key =
        (mode === "order" ? data.order?.checkout_key : "") ||
        activeCheckoutKey ||
        crypto.randomUUID();
      setCheckoutKey(key);
      sessionStorage.setItem(storageKey, key);
      const result = await api<{ url: string }>("checkout", {
        method: "POST",
        headers: { "idempotency-key": key, "x-tngo-account-scope": data.scope ?? "" },
      });
      const url = new URL(result.url);
      if (
        !["https://checkout.stripe.com", "https://tngo.tv"].includes(url.origin) ||
        url.username ||
        url.password
      )
        throw new Error("Unavailable. Retry.");
      location.assign(url.href);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title =
    mode === "catalogue"
      ? "Shop"
      : mode === "product"
        ? data.product?.title
        : mode === "cart"
          ? "Cart"
          : mode === "order"
            ? "Order"
            : "Orders";
  const lines = mode === "cart" || mode === "order" ? (data.items ?? []) : [],
    orders = data.orders ?? [];
  const total = lines.reduce((amount, line) => amount + line.price_minor * line.quantity, 0);
  const cartUnavailable =
    mode === "cart" &&
    lines.some((line) => line.status !== "published" || (line.stock ?? 0) < line.quantity);
  // Cart and Orders are the approved Shop frames (229:2904 / 229:2910 families).
  if (mode === "cart" || mode === "orders") {
    const status = error ? (
      <div className="figmaExactStatus" role="alert">
        {error}
        <button
          onClick={() => {
            setError("");
            setRetry((v) => v + 1);
          }}
        >
          Retry
        </button>
      </div>
    ) : null;
    const frames = (mode === "cart"
      ? cartLayouts
      : inAccount
        ? accountOrdersLayouts
        : ordersLayouts) as unknown as RouteLayouts;
    const bindings =
      mode === "cart"
        ? shopCartBindings(frames, lines, {
            remove: (productId) => void mutate(productId, 0),
            checkout: () => void checkout(),
            checkoutDisabled:
              !signedIn ||
              !data.scope ||
              cartUnavailable ||
              total > 99999999 ||
              (!lines.length && !data.pendingOrderId),
            busy,
          })
        : shopOrdersBindings(frames, orders);
    return (
      <>
        {status}
        <FigmaLayoutView layouts={frames} bindings={bindings} />
      </>
    );
  }
  if (mode === "product") {
    const status = error ? (
      <div className="figmaExactStatus" role="alert">
        {error}
        <button
          onClick={() => {
            setError("");
            setRetry((v) => v + 1);
          }}
        >
          Retry
        </button>
      </div>
    ) : null;
    const frames = productLayouts as unknown as RouteLayouts;
    return (
      <>
        {status}
        <FigmaLayoutView
          layouts={frames}
          bindings={shopProductBindings(frames, data.product ?? null, {
            onClick: () => data.product && void mutate(data.product.id, 1),
            busy,
          })}
        />
      </>
    );
  }
  return (
    <main className="shopContent" aria-busy={busy}>
      {title ? <h1>{title}</h1> : <TextPlaceholder as="h1" text="Title" />}
      <nav className="shopTabs" aria-label="Shop">
        {[
          ["/shop", "Shop"],
          ["/shop/cart", "Cart"],
          ["/shop/orders", "Orders"],
        ].map(([href, label]) => (
          <Link prefetch={false} href={href} data-tv-focus="" key={href}>
            {label}
          </Link>
        ))}
      </nav>
      {error && (
        <div className="shopStatus" role="alert">
          {error}{" "}
          <button
            data-tv-focus=""
            onClick={() => {
              setError("");
              setRetry((v) => v + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {mode === "catalogue" && (
        <>
          <div className="shopGrid">
            {Array.from(
              { length: Math.max(4, Math.ceil((data.products?.length ?? 0) / 4) * 4) },
              (_, index) => data.products?.[index] ?? null,
            ).map((p, index) => (
              <ProductTile key={p?.id ?? index} product={p} />
            ))}
          </div>
          {data.next && (
            <button
              className="shopButton"
              data-tv-focus=""
              onClick={async () => {
                try {
                  const result = await api(`products?after=${encodeURIComponent(data.next ?? "")}`);
                  setData((old) => ({
                    ...result,
                    products: [...(old.products ?? []), ...(result.products ?? [])],
                  }));
                } catch {
                  setError("Unavailable. Retry.");
                }
              }}
            >
              More
            </button>
          )}
        </>
      )}
      {mode === "order" && (
        <div className="shopRows">
          {(lines.length ? lines : Array.from({ length: 3 }, () => null)).map((l, i) => (
            <div className="shopRow" key={l?.product_id ?? i}>
              <div className="shopRowText">
                {l ? (
                  <>
                    <h2>{l.title}</h2>
                    <p>{l.quantity}</p>
                    <p>{shopMoney(l.price_minor * l.quantity)}</p>
                  </>
                ) : (
                  <EmptyText />
                )}
              </div>
              {l ? (
                <Link
                  prefetch={false}
                  className="shopButton shopOutline"
                  href="/shop"
                  data-tv-focus=""
                >
                  View
                </Link>
              ) : (
                <button className="shopButton shopOutline" disabled>
                  View
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {mode === "order" && (
        <dl className="shopOrderSummary">
          <dt>Status</dt>
          <dd>
            {data.order ? (
              data.order.status.replaceAll("_", " ")
            ) : (
              <TextPlaceholder as="span" text="Label" />
            )}
          </dd>
          <dt>Total</dt>
          <dd>
            {data.order ? (
              shopMoney(data.order.amount_minor, data.order.currency)
            ) : (
              <TextPlaceholder as="span" text="Price" />
            )}
          </dd>
          <dt>Refunded</dt>
          <dd>
            {data.order ? (
              shopMoney(data.order.refunded_minor, data.order.currency)
            ) : (
              <TextPlaceholder as="span" text="Price" />
            )}
          </dd>
        </dl>
      )}
      {mode === "order" && data.order?.checkout_key ? (
        <button
          className="shopButton"
          data-tv-focus=""
          disabled={busy || !signedIn || !data.scope}
          onClick={() => void checkout()}
        >
          Checkout
        </button>
      ) : (
        mode === "order" && (
          <Link prefetch={false} href="/shop" className="shopButton" data-tv-focus="">
            Shop
          </Link>
        )
      )}
    </main>
  );
}
function EmptyText() {
  return (
    <>
      <TextPlaceholder as="h2" text="Title" />
      <TextPlaceholder text="Label" />
      <TextPlaceholder text="Price" />
    </>
  );
}
function ProductTile({ product, detail = false }: { product: Product | null; detail?: boolean }) {
  const content = (
    <>
      {product?.image ? (
        <Image
          unoptimized
          className="shopPhoto"
          src={product.image}
          alt={product.title}
          width="1080"
          height="1350"
          loading={detail ? "eager" : "lazy"}
          fetchPriority={detail ? "high" : undefined}
        />
      ) : (
        <Placecard kind="portrait" />
      )}
      {product ? (
        <>
          <h2>{product.title}</h2>
          <p>{shopMoney(product.price_minor, product.currency)}</p>
        </>
      ) : (
        <>
          <TextPlaceholder as="h2" text="Title" />
          <TextPlaceholder text="Price" />
        </>
      )}
    </>
  );
  return product && !detail ? (
    <Link
      prefetch={false}
      data-tv-focus=""
      className="shopTile"
      href={`/shop/${encodeURIComponent(product.slug)}`}
    >
      {content}
    </Link>
  ) : (
    <article className="shopTile">{content}</article>
  );
}

function subscribeStorage(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}
function readCheckoutKey(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
