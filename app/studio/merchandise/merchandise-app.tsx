"use client";
import { OutboundLink } from "../../outbound-link";
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import { hasCustomerSession } from "../../../lib/client/customer-session";
import { shopMoney } from "../../../lib/domain/shop-money";
import { analyzeProductSeo, SHOP_ORIGIN } from "../../../lib/domain/shop-seo";
import { BulkCsvModal, exportProductsToCsv, type StudioProductRow } from "./bulk-csv-modal";
import { ProductStudioEditor } from "./product-studio-editor";
import "./product-studio.css";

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
  products: StudioProductRow[];
  orders: Order[];
  refunds: Refund[];
  credits: Credit[];
};
type Tab = "products" | "orders" | "refunds" | "credits";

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
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(text)) throw new Error("Invalid amount");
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
  const [tab, setTab] = useState<Tab>("products");
  const [data, setData] = useState<Dashboard>({
    products: [],
    orders: [],
    refunds: [],
    credits: [],
  });
  const [editorState, setEditorState] = useState<{
    open: boolean;
    product: StudioProductRow | null;
    duplicate: boolean;
  }>({ open: false, product: null, duplicate: false });
  const [csvOpen, setCsvOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [collectionFilter, setCollectionFilter] = useState("all");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, string>>({});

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

  const productMetrics = useMemo(() => {
    const total = data.products.length;
    const live = data.products.filter((p) => p.status === "published").length;
    const lowStock = data.products.filter((p) => p.stock <= (p.low_stock_threshold ?? 5)).length;
    const seoScores = data.products.map(
      (p) =>
        analyzeProductSeo({
          title: p.title,
          slug: p.slug,
          description: p.description,
          brand: p.brand,
          sku: p.sku,
          priceMinor: p.price_minor,
          stock: p.stock,
          gtin: p.gtin,
          mpn: p.mpn,
          seoTitle: p.seo_title,
          seoDescription: p.seo_description,
          seoFocusKeyword: p.seo_focus_keyword,
          imageAlt: p.image_alt,
          imageUrl: p.image_key ? `/api/shop/images/${p.id}` : null,
        }).score,
    );
    const avgSeo = seoScores.length
      ? Math.round(seoScores.reduce((a, b) => a + b, 0) / seoScores.length)
      : 0;
    return { total, live, lowStock, avgSeo, seoScores };
  }, [data.products]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.products.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (collectionFilter !== "all" && (p.collection ?? "all") !== collectionFilter) return false;
      if (q) {
        const hay =
          `${p.title} ${p.slug} ${p.sku ?? ""} ${p.brand ?? ""} ${p.badge ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.products, query, statusFilter, collectionFilter]);

  async function more() {
    const selected = tab;
    const after = data.next?.[selected];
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

  async function toggleStatus(product: StudioProductRow, next: string) {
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
      setToast(`"${product.title}" marked ${next}.`);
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

  if (editorState.open) {
    return (
      <main className="ps-shell" aria-busy={busy}>
        <ProductStudioEditor
          initialProduct={editorState.product}
          duplicate={editorState.duplicate}
          scope={data.scope ?? ""}
          onCancel={() => setEditorState({ open: false, product: null, duplicate: false })}
          onSaved={(message) => {
            setEditorState({ open: false, product: null, duplicate: false });
            setToast(message);
            reload();
          }}
        />
      </main>
    );
  }

  const rows = data[tab];

  return (
    <main className="ps-shell" aria-busy={busy}>
      <header className="ps-header">
        <div>
          <p className="ps-eyebrow">SHOP.TNGO.TV · COMMERCE &amp; SEO COMMAND CENTER</p>
          <h1 className="ps-title">TNGO Product Studio</h1>
          <p className="ps-subtitle">
            Auto-4:5 media framing, profit margin &amp; member pricing, variants, 2A fulfillment,
            bulk CSV, and Google Shopping SEO — built native.
          </p>
        </div>
        <div className="ps-header-actions">
          <a
            href="/shop/feed.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="ps-btn ps-btn-sm"
          >
            Google Feed XML ↗
          </a>
          <a
            href="/shop/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="ps-btn ps-btn-sm"
          >
            Store Sitemap ↗
          </a>
          <button
            type="button"
            className="ps-btn ps-btn-sm"
            disabled={!data.products.length}
            onClick={() => exportProductsToCsv(data.products)}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="ps-btn ps-btn-sm"
            disabled={!authorized || !data.scope}
            onClick={() => setCsvOpen(true)}
          >
            Smart CSV Formatter &amp; Import
          </button>
          <button
            type="button"
            className="ps-btn ps-btn-primary"
            disabled={!authorized || !data.scope}
            onClick={() => setEditorState({ open: true, product: null, duplicate: false })}
          >
            + Add Product
          </button>
        </div>
      </header>

      <section className="ps-kpis" aria-label="Store metrics">
        <div className="ps-kpi">
          <p className="ps-kpi-label">Catalogue</p>
          <p className="ps-kpi-value">{productMetrics.total}</p>
          <p className="ps-kpi-sub">{productMetrics.live} published live</p>
        </div>
        <div className="ps-kpi">
          <p className="ps-kpi-label">Average SEO Score</p>
          <p className="ps-kpi-value">{productMetrics.avgSeo}/100</p>
          <p className="ps-kpi-sub">JSON-LD + Merchant Feed active</p>
        </div>
        <div className="ps-kpi">
          <p className="ps-kpi-label">Low / Out of Stock</p>
          <p className="ps-kpi-value">{productMetrics.lowStock}</p>
          <p className="ps-kpi-sub">Based on per-SKU thresholds</p>
        </div>
        <div className="ps-kpi">
          <p className="ps-kpi-label">Orders</p>
          <p className="ps-kpi-value">{data.orders.length}</p>
          <p className="ps-kpi-sub">2A isolated checkout</p>
        </div>
      </section>

      <nav className="ps-tabs" role="tablist" aria-label="Merchandise">
        {(["products", "orders", "refunds", "credits"] as const).map((name) => (
          <button
            data-tv-focus=""
            key={name}
            id={`merch-${name}`}
            role="tab"
            className="ps-tab"
            aria-selected={name === tab}
            aria-controls="merch-panel"
            onClick={() => setTab(name)}
          >
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </nav>

      {toast && <div className="ps-toast">{toast}</div>}

      {error && (
        <div className="ps-alert" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="ps-btn ps-btn-sm"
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
        <div className="ps-toolbar">
          <input
            type="search"
            className="ps-search"
            placeholder="Search by title, SKU, brand, badge, or slug…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="ps-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
          <select
            className="ps-select"
            aria-label="Filter by collection"
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
          >
            <option value="all">All Collections</option>
            <option value="tngo-collabs">TNGO Collabs</option>
            <option value="kit-boxes">Monthly Kit Boxes</option>
            <option value="range-gear">Range Gear</option>
            <option value="optics-parts">Optics &amp; Parts</option>
            <option value="apparel">Apparel</option>
          </select>
        </div>
      )}

      <div id="merch-panel" role="tabpanel" aria-labelledby={`merch-${tab}`}>
        {tab === "products" ? (
          !filteredProducts.length ? (
            <div className="ps-card" style={{ textAlign: "center", padding: "40px 20px" }}>
              <h2 className="ps-card-title" style={{ marginBottom: 8 }}>
                {data.products.length === 0
                  ? "Ready to launch your first flagship product"
                  : "No products match your current filter"}
              </h2>
              <p className="ps-subtitle" style={{ marginBottom: 18 }}>
                Upload any product photo — TNGO Product Studio automatically frames it to 4:5,
                computes Member pricing &amp; profit margins, and scores Google SEO in real time.
              </p>
              <button
                type="button"
                className="ps-btn ps-btn-primary"
                disabled={!authorized || !data.scope}
                onClick={() => setEditorState({ open: true, product: null, duplicate: false })}
              >
                + Create First Product
              </button>
            </div>
          ) : (
            <div className="ps-table-wrap">
              <table className="ps-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Status</th>
                    <th>Public / Member</th>
                    <th>Margin</th>
                    <th>Stock</th>
                    <th>SEO Score</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((product) => {
                    const discount = product.member_discount_pct ?? 10;
                    const memberPrice = Math.max(
                      1,
                      Math.round((product.price_minor * (100 - discount)) / 100),
                    );
                    const marginPct =
                      product.cost_minor !== null &&
                      product.cost_minor !== undefined &&
                      product.price_minor > 0
                        ? Math.round(
                            ((product.price_minor - product.cost_minor) / product.price_minor) *
                              100,
                          )
                        : null;
                    const seo = analyzeProductSeo({
                      title: product.title,
                      slug: product.slug,
                      description: product.description,
                      brand: product.brand,
                      sku: product.sku,
                      priceMinor: product.price_minor,
                      stock: product.stock,
                      gtin: product.gtin,
                      mpn: product.mpn,
                      seoTitle: product.seo_title,
                      seoDescription: product.seo_description,
                      seoFocusKeyword: product.seo_focus_keyword,
                      imageAlt: product.image_alt,
                      imageUrl: product.image_key ? `/api/shop/images/${product.id}` : null,
                    });
                    return (
                      <tr key={product.id}>
                        <td>
                          <div className="ps-prod-cell">
                            <div className="ps-prod-thumb">
                              {product.image_key ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={`/api/shop/studio/images/${encodeURIComponent(product.id)}`}
                                  alt={product.image_alt || product.title}
                                  loading="lazy"
                                />
                              ) : null}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: "#fff" }}>{product.title}</div>
                              <div style={{ fontSize: 12, color: "rgba(244,245,240,0.55)" }}>
                                {product.brand ? `${product.brand} · ` : ""}
                                {product.sku || product.slug}
                                {product.requires_ffl ? " · FFL" : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="ps-status-pill" data-status={product.status}>
                            {product.status}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{shopMoney(product.price_minor)}</div>
                          <div style={{ fontSize: 11, color: "#c5da20" }}>
                            Member {shopMoney(memberPrice)}
                          </div>
                        </td>
                        <td>{marginPct !== null ? `${marginPct}%` : "—"}</td>
                        <td
                          style={{
                            color:
                              product.stock <= (product.low_stock_threshold ?? 5)
                                ? "#fca5a5"
                                : "#f4f5f0",
                            fontWeight: 700,
                          }}
                        >
                          {product.stock}
                        </td>
                        <td>
                          <span className="ps-seo-score-pill" data-grade={seo.grade}>
                            {seo.score}/100
                          </span>
                        </td>
                        <td>
                          <div className="ps-header-actions">
                            <button
                              type="button"
                              className="ps-btn ps-btn-sm"
                              disabled={busy || !data.scope}
                              onClick={() =>
                                setEditorState({ open: true, product, duplicate: false })
                              }
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="ps-btn ps-btn-sm"
                              disabled={busy || !data.scope}
                              onClick={() =>
                                setEditorState({ open: true, product, duplicate: true })
                              }
                            >
                              Duplicate
                            </button>
                            <button
                              type="button"
                              className="ps-btn ps-btn-sm"
                              disabled={busy || !data.scope}
                              onClick={() =>
                                void toggleStatus(
                                  product,
                                  product.status === "published" ? "archived" : "published",
                                )
                              }
                            >
                              {product.status === "published" ? "Archive" : "Publish"}
                            </button>
                            {product.status === "published" && (
                              <OutboundLink
                                section="merchandise_studio"
                                href={`${SHOP_ORIGIN}/shop/${encodeURIComponent(product.slug)}`}
                                target="_blank"

                                className="ps-btn ps-btn-sm"
                              >
                                Live ↗
                              </OutboundLink>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : !rows.length ? (
          <p className="shopEmpty">
            {tab === "orders"
              ? "No orders yet."
              : tab === "refunds"
                ? "No refunds."
                : "No credits."}
          </p>
        ) : tab === "orders" ? (
          <div className="shopRows shopStudioRows">
            {data.orders.map((order) => (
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
            ))}
          </div>
        ) : tab === "refunds" ? (
          <div className="shopRows shopStudioRows">
            {data.refunds.map((row) => (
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
            ))}
          </div>
        ) : (
          <div className="shopRows shopStudioRows">
            {data.credits.map((row) => (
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
        )}
      </div>

      {data.next?.[tab] && (
        <div style={{ marginTop: 16 }}>
          <button className="ps-btn" data-tv-focus="" disabled={busy} onClick={() => void more()}>
            Load More
          </button>
        </div>
      )}

      {csvOpen && (
        <BulkCsvModal
          scope={data.scope ?? ""}
          onClose={() => setCsvOpen(false)}
          onComplete={(summary) => {
            setCsvOpen(false);
            setToast(summary);
            reload();
          }}
        />
      )}
    </main>
  );
}
