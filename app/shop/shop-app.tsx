"use client";
import { shopMoney } from "../../lib/domain/shop-money";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useSyncExternalStore } from "react";
import { useUser } from "../account/trigger-session";
import { useCustomerSessionEnabled } from "../account/account-panel";
import { hasCustomerSession } from "../../lib/client/customer-session";
import { LoyaltyBar } from "./loyalty-bar";
import { GuestCheckoutDrawer } from "./guest-checkout-drawer";
import "./storefront.css";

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

export { shopMoney };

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
  const [data, setData] = useState<Data>(initialProduct ? { product: initialProduct } : {});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [checkoutKey, setCheckoutKey] = useState("");

  const privatePage = ["cart", "orders", "order"].includes(mode);
  const signedIn = Boolean(account);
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
    } else {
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
    }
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
        ? (data.product?.title ?? "Product")
        : mode === "cart"
          ? "Cart"
          : mode === "order"
            ? "Order"
            : "Orders";
  const lines = mode === "cart" || mode === "order" ? (data.items ?? []) : [];
  const orders = data.orders ?? [];
  const total = lines.reduce((amount, line) => amount + line.price_minor * line.quantity, 0);
  const cartUnavailable =
    mode === "cart" &&
    lines.some((line) => line.status !== "published" || (line.stock ?? 0) < line.quantity);

  return (
    <div className={inAccount ? "" : "storePage"}>
      <main id="main-content" className="tv-surface tv-surface-light" aria-busy={busy}>
        {!inAccount ? <LoyaltyBar /> : null}
        <section className="py-10 lg:py-14">
          <div className="tv-container">
            <header className="flex flex-wrap items-end justify-between gap-6 border-b border-[#E2E4E2] pb-6">
              <div>
                <p className="storeEyebrow">
                  <span className="storeEyebrowDot" aria-hidden="true" />
                  <span>{inAccount ? "MEMBER ACCOUNT" : "SHOP.TNGO.TV · BUILT FOR SHOOTERS"}</span>
                </p>
                <h1 className="mt-2 text-3xl font-extrabold leading-[1.08] text-[#333333] sm:text-5xl">
                  {title}
                </h1>
              </div>
              <nav className="storeNav" aria-label="Shop">
                <Link
                  prefetch={false}
                  href="/shop"
                  className={mode === "catalogue" ? "storeBtnPrimary" : "storeBtnGhost"}
                  data-tv-focus=""
                >
                  Catalogue
                </Link>
                <Link
                  prefetch={false}
                  href="/shop/cart"
                  className={mode === "cart" ? "storeBtnPrimary" : "storeBtnGhost"}
                  data-tv-focus=""
                >
                  Cart
                </Link>
                <Link
                  prefetch={false}
                  href={inAccount ? "/account/orders" : "/shop/orders"}
                  className={
                    mode === "orders" || mode === "order" ? "storeBtnPrimary" : "storeBtnGhost"
                  }
                  data-tv-focus=""
                >
                  Orders
                </Link>
              </nav>
            </header>

            {error ? (
              <div
                className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[#8E392C] bg-[#25120F] px-5 py-4 text-sm text-[#FFC4BA]"
                role="alert"
              >
                <span>{error}</span>
                <button
                  type="button"
                  className="tv-btn-ghost"
                  data-tv-focus=""
                  onClick={() => {
                    setError("");
                    setRetry((v) => v + 1);
                  }}
                >
                  Retry
                </button>
              </div>
            ) : null}

            {privatePage && !signedIn ? (
              <div className="mt-8 border border-tv-line bg-tv-panel p-8 text-center">
                <p className="text-base text-[#D1D5DB]">
                  Sign in to view your cart and order history.
                </p>
                <div className="mt-5">
                  <Link
                    href={`/sign-in?return_to=${encodeURIComponent(inAccount ? "/account/orders" : `/shop/${mode}`)}`}
                    className="tv-btn-lime"
                  >
                    Sign in
                  </Link>
                </div>
              </div>
            ) : null}

            {mode === "catalogue" ? (
              <div className="mt-8">
                {(data.products?.length ?? 0) > 0 ? (
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    {(data.products ?? []).map((product) => (
                      <Link
                        key={product.id}
                        prefetch={false}
                        href={`/shop/${encodeURIComponent(product.slug)}`}
                        className="group flex flex-col border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
                        data-tv-focus=""
                      >
                        <div className="aspect-[4/5] w-full overflow-hidden border-b border-tv-line bg-tv-ink">
                          {product.image ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={product.image}
                              alt={product.title}
                              loading="lazy"
                              className="h-full w-full object-cover object-center"
                            />
                          ) : null}
                        </div>
                        <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                          <h2 className="text-base font-bold text-white group-hover:text-tv-lime">
                            {product.title}
                          </h2>
                          <p className="tv-mono text-sm font-semibold text-tv-lime">
                            {shopMoney(product.price_minor, product.currency)}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="border border-tv-line bg-tv-panel p-8">
                    <h2 className="text-lg font-bold text-white">No merchandise yet</h2>
                    <p className="mt-2 text-sm text-tv-muted">
                      TNGO gear will be listed here once it goes on sale.
                    </p>
                  </div>
                )}

                {data.next ? (
                  <div className="mt-8">
                    <button
                      type="button"
                      className="tv-btn-ghost"
                      data-tv-focus=""
                      onClick={async () => {
                        try {
                          const result = await api(
                            `products?after=${encodeURIComponent(data.next ?? "")}`,
                          );
                          setData((old) => ({
                            ...result,
                            products: [...(old.products ?? []), ...(result.products ?? [])],
                          }));
                        } catch {
                          setError("Unavailable. Retry.");
                        }
                      }}
                    >
                      Load More
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {mode === "product" ? (
              <div className="storeProductShell">
                <div>
                  <div className="storeProductStage">
                    {data.product?.image ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={data.product.image}
                        alt={data.product.title}
                        loading="eager"
                        fetchPriority="high"
                      />
                    ) : null}
                  </div>
                </div>
                <div className="storeProductInfo">
                  {data.product ? (
                    <>
                      <div>
                        <p className="storeProductMeta">
                          {data.product.stock > 0
                            ? "IN STOCK · READY TO SHIP"
                            : "CURRENTLY OUT OF STOCK"}
                        </p>
                        <h2 className="storeProductTitle">{data.product.title}</h2>
                      </div>

                      <div className="storeDualPriceBox">
                        <div className="storeDualPriceCell">
                          <span className="storeDualPriceLabel">Public Price</span>
                          <span className="storeDualPriceValue">
                            {shopMoney(data.product.price_minor, data.product.currency)}
                          </span>
                          <span className="storeDualPriceSub">Open to everyone</span>
                        </div>
                        <div className="storeDualPriceCell isMember">
                          <span className="storeDualPriceLabel">TNGO Member · Save 10%</span>
                          <span className="storeDualPriceValue">
                            {shopMoney(
                              Math.max(1, Math.round((data.product.price_minor * 90) / 100)),
                              data.product.currency,
                            )}
                          </span>
                          <span className="storeDualPriceSub">
                            +{Math.floor((data.product.price_minor / 100) * 10)} Loyalty Points
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        {signedIn ? (
                          <button
                            type="button"
                            className="storeBtnPrimary"
                            disabled={busy || data.product.stock <= 0}
                            onClick={() => data.product && void mutate(data.product.id, 1)}
                            data-tv-focus=""
                          >
                            {busy ? "Adding…" : "Add to Cart"}
                          </button>
                        ) : (
                          <Link
                            href={`/sign-in?return_to=${encodeURIComponent(`/shop/${data.product.slug}`)}`}
                            className="storeBtnPrimary"
                          >
                            Member Sign In · Save 10%
                          </Link>
                        )}
                        <Link href="/shop" className="storeBtnGhost">
                          Continue Shopping
                        </Link>
                      </div>

                      <GuestCheckoutDrawer
                        productId={data.product.id}
                        productTitle={data.product.title}
                        priceMinor={data.product.price_minor}
                        currency={data.product.currency}
                        disabled={busy || data.product.stock <= 0}
                      />

                      <div className="storeConcierge">
                        <p className="storeConciergeTitle">
                          Member Discounts, Loyalty Points &amp; Fulfillment
                        </p>
                        <ul className="storeConciergeSteps">
                          <li>
                            <strong>1. Earn Loyalty Points:</strong> TNGO Members save 10% and earn
                            10 Loyalty Points per dollar on every order.
                          </li>
                          <li>
                            <strong>2. Smooth fulfillment:</strong> Gear ships straight to your
                            door; regulated items coordinate seamlessly through your chosen FFL.
                          </li>
                          <li>
                            <strong>3. Built for shooters:</strong> 2A-friendly payment processing,
                            never tangled with media billing.
                          </li>
                        </ul>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[#4B534C]">Product not available.</p>
                  )}
                </div>
              </div>
            ) : null}

            {mode === "cart" && signedIn ? (
              <div className="storeCartLayout">
                <div className="flex flex-col gap-3">
                  {lines.length > 0 ? (
                    lines.map((line) => (
                      <article key={line.product_id} className="storeCartCard">
                        <div>
                          <h2>{line.title}</h2>
                          <p>
                            Qty {line.quantity} · {shopMoney(line.price_minor * line.quantity)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="storeQtyGroup" aria-label={`Quantity for ${line.title}`}>
                            <button
                              type="button"
                              className="storeQtyBtn"
                              disabled={busy}
                              aria-label={`Decrease quantity for ${line.title}`}
                              onClick={() =>
                                void mutate(line.product_id, Math.max(0, line.quantity - 1))
                              }
                            >
                              −
                            </button>
                            <span className="tv-mono text-sm font-bold text-[#0B0D0C]">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              className="storeQtyBtn"
                              disabled={busy}
                              aria-label={`Increase quantity for ${line.title}`}
                              onClick={() => void mutate(line.product_id, line.quantity + 1)}
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            className="storeBtnGhost"
                            disabled={busy}
                            onClick={() => void mutate(line.product_id, 0)}
                            data-tv-focus=""
                          >
                            Remove
                          </button>
                        </div>
                      </article>
                    ))
                  ) : (
                    <div className="storeEmpty">
                      <h2>Your cart is empty</h2>
                      <p>Explore the TNGO Store to add gear, TNGO Collabs, and range equipment.</p>
                      <div className="storeEmptyActions">
                        <Link href="/shop" className="storeBtnPrimary">
                          Browse Store
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

                <aside className="storeSummaryCard" aria-label="Order summary">
                  <p className="storeConciergeTitle">Order Summary</p>
                  <div className="flex items-baseline justify-between gap-4 border-b border-[#D8DCD2] pb-4">
                    <span className="text-sm text-[#4B534C]">Estimated Total</span>
                    <span className="tv-mono text-2xl font-extrabold text-[#0B0D0C]">
                      {shopMoney(total)}
                    </span>
                  </div>
                  <p className="tv-mono text-xs font-bold text-[#4B534C]">
                    Est. Loyalty Points Earned:{" "}
                    <strong className="text-[#0B0D0C]">
                      +{Math.floor((total / 100) * 10)} pts
                    </strong>
                  </p>
                  <p className="text-xs leading-relaxed text-[#4B534C]">
                    Fast, respectful checkout via TNGO Group Pay. Shipping and any applicable FFL
                    transfer details are confirmed clearly before payment.
                  </p>
                  {lines.length > 0 && signedIn && !cartUnavailable ? (
                    <Link
                      href="/shop/checkout"
                      className="storeBtnPrimary w-full justify-center no-underline"
                      data-tv-focus=""
                    >
                      Proceed to Checkout →
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="storeBtnPrimary w-full justify-center"
                      disabled={
                        busy ||
                        !signedIn ||
                        !data.scope ||
                        cartUnavailable ||
                        total > 99999999 ||
                        (!lines.length && !data.pendingOrderId)
                      }
                      onClick={() => void checkout()}
                      data-tv-focus=""
                    >
                      {busy ? "Starting Checkout…" : "Checkout"}
                    </button>
                  )}
                </aside>
              </div>
            ) : null}

            {mode === "orders" && signedIn ? (
              <div className="mt-8 flex flex-col gap-3">
                {orders.length > 0 ? (
                  orders.map((order) => (
                    <article
                      key={order.id}
                      className="flex flex-wrap items-center justify-between gap-4 border border-tv-line bg-tv-panel p-5"
                    >
                      <div>
                        <h2 className="text-base font-bold text-white">Order {order.id}</h2>
                        <p className="tv-mono mt-1 text-xs text-tv-muted">
                          {order.status.replaceAll("_", " ")} ·{" "}
                          {shopMoney(order.amount_minor, order.currency)}
                        </p>
                      </div>
                      <Link
                        prefetch={false}
                        href={`/shop/orders/${encodeURIComponent(order.id)}`}
                        className="tv-btn-ghost"
                        data-tv-focus=""
                      >
                        View Order
                      </Link>
                    </article>
                  ))
                ) : (
                  <div className="border border-tv-line bg-tv-panel p-8 text-center text-sm text-tv-muted">
                    No orders yet.
                  </div>
                )}
              </div>
            ) : null}

            {mode === "order" && signedIn ? (
              <div className="mt-8 flex flex-col gap-6">
                {lines.length > 0 ? (
                  <div className="flex flex-col gap-3">
                    {lines.map((line) => (
                      <article
                        key={line.product_id}
                        className="flex flex-wrap items-center justify-between gap-4 border border-tv-line bg-tv-panel p-5"
                      >
                        <div>
                          <h2 className="text-base font-bold text-white">{line.title}</h2>
                          <p className="tv-mono mt-1 text-xs text-tv-muted">
                            Qty {line.quantity} · {shopMoney(line.price_minor * line.quantity)}
                          </p>
                        </div>
                        <Link
                          prefetch={false}
                          href="/shop"
                          className="tv-btn-ghost"
                          data-tv-focus=""
                        >
                          Shop
                        </Link>
                      </article>
                    ))}
                  </div>
                ) : null}

                {data.order ? (
                  <dl className="grid grid-cols-1 gap-4 border border-tv-line bg-tv-panel p-6 sm:grid-cols-3">
                    <div>
                      <dt className="tv-mono text-[11px] uppercase tracking-wider text-tv-muted">
                        STATUS
                      </dt>
                      <dd className="mt-1 text-base font-bold text-white">
                        {data.order.status.replaceAll("_", " ")}
                      </dd>
                    </div>
                    <div>
                      <dt className="tv-mono text-[11px] uppercase tracking-wider text-tv-muted">
                        TOTAL
                      </dt>
                      <dd className="tv-mono mt-1 text-base font-bold text-tv-lime">
                        {shopMoney(data.order.amount_minor, data.order.currency)}
                      </dd>
                    </div>
                    <div>
                      <dt className="tv-mono text-[11px] uppercase tracking-wider text-tv-muted">
                        REFUNDED
                      </dt>
                      <dd className="tv-mono mt-1 text-base font-bold text-white">
                        {shopMoney(data.order.refunded_minor, data.order.currency)}
                      </dd>
                    </div>
                  </dl>
                ) : null}

                <div className="flex flex-wrap gap-3">
                  {data.order?.checkout_key ? (
                    <button
                      type="button"
                      className="tv-btn-lime"
                      data-tv-focus=""
                      disabled={busy || !signedIn || !data.scope}
                      onClick={() => void checkout()}
                    >
                      Complete Checkout
                    </button>
                  ) : (
                    <Link prefetch={false} href="/shop" className="tv-btn-lime" data-tv-focus="">
                      Back to Shop
                    </Link>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </main>
    </div>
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
