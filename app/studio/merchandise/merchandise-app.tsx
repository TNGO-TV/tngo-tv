"use client";
import { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import { hasCustomerSession } from "../../../lib/client/customer-session";
import { TextPlaceholder } from "../../home-sections/placecard";
import { shopMoney } from "../../shop/shop-app";
type Product = {
  id: string;
  slug: string;
  title: string;
  price_minor: number;
  stock: number;
  status: string;
  version: number;
};
type Order = {
  id: string;
  amount_minor: number;
  refunded_minor: number;
  status: string;
  currency: string;
  shipping?: { name?: string; email?: string; phone?: string; address?: Record<string, string> };
  items?: { product_id: string; title: string; quantity: number; price_minor: number }[];
};
type Refund = { id: string; order_id: string; amount_minor: number; status: string };
type Credit = {
  stripe_refund_id: string;
  order_id: string;
  amount_minor: number;
  currency: string;
};
type Dashboard = {
  scope?: string;
  next?: Partial<Record<Tab, string | null>>;
  products: Product[];
  orders: Order[];
  refunds: Refund[];
  credits: Credit[];
};
type Tab = "products" | "orders" | "refunds" | "credits";
const blank = { id: "", title: "", slug: "", price: "", stock: "", version: 0, status: "draft" };
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/shop/studio${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.body && typeof init.body === "string"
        ? { "content-type": "application/json" }
        : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    await response.arrayBuffer();
    throw new Error(response.status === 409 ? "Changed. Retry." : "Unavailable. Retry.");
  }
  return (await response.json()) as T;
}
function minorUnits(text: string) {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(text)) throw new Error("Price");
  const [major, fraction = ""] = text.split(".");
  return Number(major) * 100 + Number(fraction.padEnd(2, "0"));
}
export function MerchandiseApp() {
  const enabled = useCustomerSessionEnabled();
  return enabled ? <SessionMerchandise /> : <MerchandiseView authorized={false} />;
}
function SessionMerchandise() {
  const { isLoaded, isSignedIn, user } = useUser();
  return (
    <MerchandiseView
      key={user?.id ?? "signed-out"}
      authorized={Boolean(isLoaded && isSignedIn)}
      account={user?.id ?? ""}
    />
  );
}
export function MerchandiseView({
  authorized,
  account = "",
}: {
  authorized: boolean;
  account?: string;
}) {
  const [tab, setTab] = useState<Tab>("products"),
    [data, setData] = useState<Dashboard>({ products: [], orders: [], refunds: [], credits: [] }),
    [form, setForm] = useState(blank),
    [image, setImage] = useState<File | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0),
    [amounts, setAmounts] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!authorized || !hasCustomerSession()) return;
    const controller = new AbortController();
    request<Dashboard>("", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Unavailable. Retry.");
      });
    return () => controller.abort();
  }, [authorized, version]);
  const reload = () => setVersion((value) => value + 1);
  async function more() {
    const selected = tab,
      after = data.next?.[selected];
    if (!after) return;
    setBusy(true);
    setError("");
    try {
      const result = await request<Partial<Dashboard>>(
        `?tab=${selected}&after=${encodeURIComponent(after)}`,
      );
      setData((old) => ({
        ...old,
        [selected]: [...old[selected], ...(result[selected] ?? [])],
        next: { ...old.next, ...result.next },
      }));
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!authorized || !hasCustomerSession()) return;
    setBusy(true);
    setError("");
    try {
      const encoded = image ? await productImage(image) : null;
      if (!/^\d{1,6}$/.test(form.stock)) throw new Error("Stock");
      const result = await request<{ id: string; version: number }>("/products", {
        method: "POST",
        headers: { "x-tngo-account-scope": data.scope ?? "" },
        body: JSON.stringify({
          ...(form.id ? { id: form.id, version: form.version } : {}),
          title: form.title,
          slug: form.slug,
          priceMinor: minorUnits(form.price),
          stock: Number(form.stock),
          status: form.status,
        }),
      });
      setForm((previous) => ({ ...previous, id: result.id, version: result.version }));
      reload();
      if (encoded)
        await request(`/images/${encodeURIComponent(result.id)}`, {
          method: "PUT",
          body: encoded,
          headers: {
            "content-type": "image/webp",
            "x-tngo-account-scope": data.scope ?? "",
            "x-tngo-product-version": String(result.version),
          },
        });
      setForm(blank);
      setImage(null);
      if (fileInput.current) fileInput.current.value = "";
      reload();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function status(product: Product, next: string) {
    if (!authorized || !hasCustomerSession()) return;
    setBusy(true);
    setError("");
    try {
      await request("/products", {
        method: "POST",
        headers: { "x-tngo-account-scope": data.scope ?? "" },
        body: JSON.stringify({
          id: product.id,
          version: product.version,
          title: product.title,
          slug: product.slug,
          priceMinor: product.price_minor,
          stock: product.stock,
          status: next,
        }),
      });
      reload();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function refund(order: Order) {
    if (!authorized || !hasCustomerSession()) return;
    setBusy(true);
    setError("");
    try {
      const amount = minorUnits(amounts[order.id] ?? "");
      const name = `tngo-shop-refund:${account}:${order.id}:${order.refunded_minor}:${amount}`;
      const key = sessionStorage.getItem(name) || crypto.randomUUID();
      sessionStorage.setItem(name, key);
      await request("/refunds", {
        method: "POST",
        headers: { "idempotency-key": key, "x-tngo-account-scope": data.scope ?? "" },
        body: JSON.stringify({ orderId: order.id, amountMinor: amount }),
      });
      reload();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  /** Decode the chosen image without cropping; normalise its orientation and remove metadata. */
  async function productImage(file: File): Promise<Blob> {
    if (
      file.size > 8 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )
      throw new Error("Image");
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      if (
        bitmap.width < 1080 ||
        bitmap.height < 1350 ||
        bitmap.width > 4096 ||
        bitmap.height > 5120 ||
        bitmap.width * 5 !== bitmap.height * 4
      )
        throw new Error("Image 4:5");
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image");
      context.drawImage(bitmap, 0, 0);
      const encoded = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.95),
      );
      if (!encoded || encoded.type !== "image/webp" || encoded.size > 8 * 1024 * 1024)
        throw new Error("Image");
      return encoded;
    } finally {
      bitmap.close();
    }
  }

  const rows = data[tab];
  return (
    <main className="shopContent" aria-busy={busy}>
      <h1>Merchandise</h1>
      <nav className="shopTabs" role="tablist" aria-label="Merchandise">
        {(["products", "orders", "refunds", "credits"] as const).map((name) => (
          <button
            data-tv-focus=""
            key={name}
            id={`merch-${name}`}
            role="tab"
            aria-selected={name === tab}
            aria-controls="merch-panel"
            onClick={() => setTab(name)}
          >
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </nav>
      {error && (
        <div className="shopStatus" role="alert">
          {error}{" "}
          <button
            data-tv-focus=""
            onClick={() => {
              setError("");
              reload();
            }}
          >
            Retry
          </button>
        </div>
      )}
      {tab === "products" && (
        <form className="shopProductForm" onSubmit={(event) => void save(event)}>
          <label>
            <span>Title</span>
            <input
              id="merch-title"
              data-tv-focus=""
              name="title"
              placeholder="Label"
              required
              maxLength={200}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label>
            <span>Slug</span>
            <input
              data-tv-focus=""
              name="slug"
              placeholder="Label"
              required
              maxLength={120}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
          </label>
          <label>
            <span>Price</span>
            <input
              data-tv-focus=""
              name="price"
              inputMode="decimal"
              placeholder="Label"
              required
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </label>
          <label>
            <span>Stock</span>
            <input
              data-tv-focus=""
              name="stock"
              inputMode="numeric"
              placeholder="Label"
              required
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
            />
          </label>
          <label>
            <span>Image</span>
            <span className="shopFileControl">
              <input
                hidden
                ref={fileInput}
                name="image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setImage(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                data-tv-focus=""
                className="shopImagePicker"
                onClick={() => fileInput.current?.click()}
              >
                {image?.name ?? "Choose file"}
              </button>
            </span>
          </label>
          <button
            className="shopButton"
            data-tv-focus=""
            disabled={busy || !authorized || !data.scope}
          >
            Save
          </button>
        </form>
      )}
      <div
        id="merch-panel"
        role="tabpanel"
        aria-labelledby={`merch-${tab}`}
        className="shopRows shopStudioRows"
      >
        {!rows.length
          ? Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="shopRow">
                <div className="shopRowText">
                  <TextPlaceholder as="h2" text="Title" />
                  <TextPlaceholder text="Label" />
                  <TextPlaceholder text="Price" />
                </div>
                <button className="shopButton shopOutline" disabled>
                  {tab === "products" ? "Edit" : tab === "orders" ? "Refund" : "View"}
                </button>
              </div>
            ))
          : tab === "products"
            ? data.products.map((product) => (
                <div className="shopRow" key={product.id}>
                  <div className="shopRowText">
                    <h2>{product.title}</h2>
                    <p>{product.status}</p>
                    <p>{shopMoney(product.price_minor)}</p>
                  </div>
                  <div className="shopActions">
                    <button
                      className="shopButton shopOutline"
                      data-tv-focus=""
                      disabled={busy || !data.scope}
                      onClick={() => {
                        setForm({
                          id: product.id,
                          version: product.version,
                          title: product.title,
                          slug: product.slug,
                          price: (product.price_minor / 100).toFixed(2),
                          stock: String(product.stock),
                          status: product.status,
                        });
                        document.querySelector<HTMLInputElement>("#merch-title")?.focus();
                      }}
                    >
                      Edit
                    </button>
                    <button
                      data-tv-focus=""
                      className="shopButton shopOutline"
                      disabled={busy || !data.scope}
                      onClick={() =>
                        void status(
                          product,
                          product.status === "published" ? "archived" : "published",
                        )
                      }
                    >
                      {product.status === "published" ? "Archive" : "Publish"}
                    </button>
                  </div>
                </div>
              ))
            : tab === "orders"
              ? data.orders.map((order) => (
                  <div className="shopRow" key={order.id}>
                    <div className="shopRowText">
                      <h2>{order.id}</h2>
                      <p>{order.status.replaceAll("_", " ")}</p>
                      <p>{shopMoney(order.amount_minor)}</p>
                    </div>
                    <details className="shopDelivery">
                      <summary className="shopButton shopOutline" data-tv-focus="">
                        View
                      </summary>
                      <div className="shopDeliveryContent">
                        {order.items?.map((item) => (
                          <div key={item.product_id}>
                            <h2>{item.title}</h2>
                            <p>{item.quantity}</p>
                            <p>{shopMoney(item.price_minor * item.quantity)}</p>
                          </div>
                        ))}
                        {order.shipping?.name && (
                          <address>
                            {order.shipping.name}
                            <br />
                            {Object.values(order.shipping.address ?? {})
                              .filter(Boolean)
                              .join(", ")}
                            <br />
                            {order.shipping.email}
                            <br />
                            {order.shipping.phone}
                          </address>
                        )}
                      </div>
                    </details>
                    {["paid", "partially_refunded"].includes(order.status) && (
                      <form
                        className="shopRefundForm"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void refund(order);
                        }}
                      >
                        <label>
                          Amount
                          <input
                            data-tv-focus=""
                            inputMode="decimal"
                            placeholder="Price"
                            required
                            value={amounts[order.id] ?? ""}
                            onChange={(event) =>
                              setAmounts({ ...amounts, [order.id]: event.target.value })
                            }
                          />
                        </label>
                        <button
                          className="shopButton shopOutline"
                          data-tv-focus=""
                          disabled={busy || !data.scope}
                        >
                          Refund
                        </button>
                      </form>
                    )}
                  </div>
                ))
              : tab === "refunds"
                ? data.refunds.map((row) => (
                    <div className="shopRow" key={row.id}>
                      <div className="shopRowText">
                        <h2>{row.order_id}</h2>
                        <p>{row.status}</p>
                        <p>{shopMoney(row.amount_minor)}</p>
                      </div>
                      <button
                        data-tv-focus=""
                        className="shopButton shopOutline"
                        onClick={() => setTab("orders")}
                      >
                        View
                      </button>
                    </div>
                  ))
                : data.credits.map((row) => (
                    <div className="shopRow" key={row.stripe_refund_id}>
                      <div className="shopRowText">
                        <h2>{row.order_id}</h2>
                        <p>{row.stripe_refund_id}</p>
                        <p>{shopMoney(row.amount_minor)}</p>
                      </div>
                      <button
                        data-tv-focus=""
                        className="shopButton shopOutline"
                        onClick={() => setTab("orders")}
                      >
                        View
                      </button>
                    </div>
                  ))}
      </div>
      {data.next?.[tab] && (
        <button
          className="shopButton shopOutline"
          data-tv-focus=""
          disabled={busy}
          onClick={() => void more()}
        >
          More
        </button>
      )}
    </main>
  );
}
