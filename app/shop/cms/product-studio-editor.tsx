"use client";
import { useMemo, useRef, useState } from "react";
import {
  analyzeProductSeo,
  autoGenerateProductSeo,
  slugifyProductTitle,
  type ProductGalleryImage,
  type ProductSpec,
  type ProductVariant,
} from "../../../lib/domain/shop-seo";
import { shopMoney } from "../../../lib/domain/shop-money";
import {
  normaliseToStudio4x5,
  type NormalisedStudioImage,
  type StudioFrameMode,
} from "./image-studio";
import type { StudioProductRow } from "./bulk-csv-modal";

type FormState = {
  id: string;
  version: number;
  title: string;
  slug: string;
  slugTouched: boolean;
  subtitle: string;
  brand: string;
  sku: string;
  description: string;
  collection: string;
  category: string;
  tagsText: string;
  price: string;
  compareAt: string;
  cost: string;
  memberDiscountPct: string;
  loyaltyPointsMultiplier: string;
  stock: string;
  lowStockThreshold: string;
  status: string;
  fulfillmentType: string;
  requiresFfl: boolean;
  ageGate: number;
  requiresAdultSignature: boolean;
  weightGrams: string;
  lengthMm: string;
  widthMm: string;
  heightMm: string;
  gtin: string;
  mpn: string;
  condition: string;
  featured: boolean;
  badge: string;
  videoUrl: string;
  seoTitle: string;
  seoDescription: string;
  seoFocusKeyword: string;
  imageAlt: string;
  specs: ProductSpec[];
  variants: ProductVariant[];
  gallery: ProductGalleryImage[];
  existingHeroUrl: string | null;
};

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toDollars(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "";
  return (minor / 100).toFixed(2);
}

function parseMinor(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const [major, frac = ""] = cleaned.split(".");
  return Number(major) * 100 + Number(frac.padEnd(2, "0"));
}

export function buildInitialForm(product?: StudioProductRow | null, duplicate = false): FormState {
  if (!product) {
    return {
      id: "",
      version: 0,
      title: "",
      slug: "",
      slugTouched: false,
      subtitle: "",
      brand: "TNGO",
      sku: "",
      description: "",
      collection: "all",
      category: "",
      tagsText: "",
      price: "",
      compareAt: "",
      cost: "",
      memberDiscountPct: "10",
      loyaltyPointsMultiplier: "10",
      stock: "10",
      lowStockThreshold: "5",
      status: "draft",
      fulfillmentType: "direct",
      requiresFfl: false,
      ageGate: 18,
      requiresAdultSignature: false,
      weightGrams: "",
      lengthMm: "",
      widthMm: "",
      heightMm: "",
      gtin: "",
      mpn: "",
      condition: "new",
      featured: false,
      badge: "",
      videoUrl: "",
      seoTitle: "",
      seoDescription: "",
      seoFocusKeyword: "",
      imageAlt: "",
      specs: [{ label: "", value: "" }],
      variants: [],
      gallery: [],
      existingHeroUrl: null,
    };
  }
  const dims = parseJson<{ lengthMm?: number; widthMm?: number; heightMm?: number }>(
    product.dimensions_json,
    {},
  );
  const tags = parseJson<string[]>(product.tags_json, []);
  const specs = parseJson<ProductSpec[]>(product.specs_json, []);
  const variants = parseJson<ProductVariant[]>(product.variants_json, []);
  const gallery = duplicate ? [] : parseJson<ProductGalleryImage[]>(product.gallery_json, []);
  return {
    id: duplicate ? "" : product.id,
    version: duplicate ? 0 : product.version,
    title: duplicate ? `${product.title} (Copy)` : product.title,
    slug: duplicate ? `${product.slug}-copy` : product.slug,
    slugTouched: !duplicate,
    subtitle: product.subtitle ?? "",
    brand: product.brand ?? "",
    sku: duplicate ? "" : (product.sku ?? ""),
    description: product.description ?? "",
    collection: product.collection ?? "all",
    category: product.category ?? "",
    tagsText: tags.join(", "),
    price: toDollars(product.price_minor),
    compareAt: toDollars(product.compare_at_minor),
    cost: toDollars(product.cost_minor),
    memberDiscountPct: String(product.member_discount_pct ?? 10),
    loyaltyPointsMultiplier: String(product.loyalty_points_multiplier ?? 10),
    stock: String(product.stock),
    lowStockThreshold: String(product.low_stock_threshold ?? 5),
    status: duplicate ? "draft" : product.status,
    fulfillmentType: product.fulfillment_type ?? "direct",
    requiresFfl: Boolean(product.requires_ffl),
    ageGate: product.age_gate === 21 ? 21 : 18,
    requiresAdultSignature: Boolean(product.requires_adult_signature),
    weightGrams: product.weight_grams ? String(product.weight_grams) : "",
    lengthMm: dims.lengthMm ? String(dims.lengthMm) : "",
    widthMm: dims.widthMm ? String(dims.widthMm) : "",
    heightMm: dims.heightMm ? String(dims.heightMm) : "",
    gtin: product.gtin ?? "",
    mpn: product.mpn ?? "",
    condition: product.condition ?? "new",
    featured: Boolean(product.featured),
    badge: product.badge ?? "",
    videoUrl: product.video_url ?? "",
    seoTitle: product.seo_title ?? "",
    seoDescription: product.seo_description ?? "",
    seoFocusKeyword: product.seo_focus_keyword ?? "",
    imageAlt: product.image_alt ?? "",
    specs: specs.length ? specs : [{ label: "", value: "" }],
    variants,
    gallery,
    existingHeroUrl:
      !duplicate && product.image_key
        ? `/api/shop/studio/images/${encodeURIComponent(product.id)}`
        : null,
  };
}

const SPEC_PRESETS: Record<string, ProductSpec[]> = {
  "Optic / Hardware": [
    { label: "Material", value: "7075-T6 Billet Aluminum" },
    { label: "Finish", value: "Type III Hard Anodized" },
    { label: "Weight", value: "" },
    { label: "Warranty", value: "Lifetime Manufacturer Warranty" },
  ],
  "TNGO Collab / Cerakote": [
    { label: "Edition", value: "Limited TNGO Collab Run" },
    { label: "Coating", value: "H-Series Custom Cerakote" },
    { label: "Origin", value: "Made in USA" },
    { label: "Included", value: "Serialized Collab Card" },
  ],
  "Apparel / Range Gear": [
    { label: "Fabric", value: "Heavyweight Ripstop / Cotton Blend" },
    { label: "Fit", value: "Athletic Range Cut" },
    { label: "Care", value: "Machine Wash Cold" },
  ],
};

export function ProductStudioEditor({
  initialProduct,
  duplicate = false,
  scope,
  onSaved,
  onCancel,
}: {
  initialProduct?: StudioProductRow | null;
  duplicate?: boolean;
  scope: string;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(() => buildInitialForm(initialProduct, duplicate));
  const [frameMode, setFrameMode] = useState<StudioFrameMode>("plinth-white");
  const [heroPending, setHeroPending] = useState<NormalisedStudioImage | null>(null);
  const [galleryPending, setGalleryPending] = useState<
    Array<NormalisedStudioImage & { alt: string }>
  >([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [optName, setOptName] = useState("Size / Finish");
  const [optValues, setOptValues] = useState("");
  const heroInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const priceMinor = parseMinor(form.price) ?? 0;
  const compareAtMinor = parseMinor(form.compareAt);
  const costMinor = parseMinor(form.cost);
  const discountPct = Math.max(
    0,
    Math.min(50, Number.parseInt(form.memberDiscountPct || "10", 10) || 0),
  );
  const ptsMultiplier = Math.max(
    0,
    Math.min(100, Number.parseInt(form.loyaltyPointsMultiplier || "10", 10) || 0),
  );
  const memberMinor =
    priceMinor > 0 ? Math.max(1, Math.round((priceMinor * (100 - discountPct)) / 100)) : 0;
  const publicProfit = costMinor !== null && priceMinor > 0 ? priceMinor - costMinor : null;
  const publicMargin =
    publicProfit !== null && priceMinor > 0 ? Math.round((publicProfit / priceMinor) * 100) : null;
  const memberProfit = costMinor !== null && memberMinor > 0 ? memberMinor - costMinor : null;
  const memberMargin =
    memberProfit !== null && memberMinor > 0
      ? Math.round((memberProfit / memberMinor) * 100)
      : null;
  const msrpSavings =
    compareAtMinor && priceMinor > 0 && compareAtMinor > priceMinor
      ? Math.round(((compareAtMinor - priceMinor) / compareAtMinor) * 100)
      : null;
  const pointsAwarded = Math.floor((priceMinor / 100) * ptsMultiplier);

  const heroPreview = heroPending?.previewUrl || form.existingHeroUrl;

  const seo = useMemo(
    () =>
      analyzeProductSeo({
        title: form.title,
        slug: form.slug,
        description: form.description,
        brand: form.brand,
        sku: form.sku,
        priceMinor,
        stock: Number.parseInt(form.stock || "0", 10) || 0,
        gtin: form.gtin,
        mpn: form.mpn,
        seoTitle: form.seoTitle,
        seoDescription: form.seoDescription,
        seoFocusKeyword: form.seoFocusKeyword,
        imageAlt: form.imageAlt,
        imageUrl: heroPreview,
        specs: form.specs,
      }),
    [form, priceMinor, heroPreview],
  );

  async function processFiles(files: FileList | File[], target: "hero" | "gallery") {
    setError("");
    const list = Array.from(files);
    if (!list.length) return;
    try {
      if (target === "hero") {
        const result = await normaliseToStudio4x5(list[0], frameMode);
        setHeroPending(result);
        if (!form.imageAlt && form.title) {
          setForm((f) => ({
            ...f,
            imageAlt: `${f.brand ? `${f.brand} ` : ""}${f.title}`.trim(),
          }));
        }
        // Any additional dropped files go straight into the gallery!
        if (list.length > 1) {
          const extras = await Promise.all(
            list.slice(1, 8).map(async (file, i) => ({
              ...(await normaliseToStudio4x5(file, frameMode)),
              alt: `${form.title || "Product"} angle ${i + 2}`,
            })),
          );
          setGalleryPending((prev) => [...prev, ...extras].slice(0, 8));
        }
      } else {
        const encoded = await Promise.all(
          list.slice(0, 8).map(async (file, i) => ({
            ...(await normaliseToStudio4x5(file, frameMode)),
            alt: `${form.title || "Product"} view ${galleryPending.length + i + 2}`,
          })),
        );
        setGalleryPending((prev) => [...prev, ...encoded].slice(0, 8));
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function runAutoSeo() {
    const generated = autoGenerateProductSeo({
      title: form.title,
      brand: form.brand,
      category: form.category,
      collection: form.collection,
      description: form.description,
      priceMinor,
      memberDiscountPct: discountPct,
      requiresFfl: form.requiresFfl,
    });
    setForm((f) => ({
      ...f,
      slug: f.slugTouched && f.slug ? f.slug : generated.slug,
      seoTitle: generated.seoTitle,
      seoDescription: generated.seoDescription,
      seoFocusKeyword: generated.seoFocusKeyword,
      imageAlt: f.imageAlt || generated.imageAlt,
    }));
  }

  function generateVariantsFromOptions() {
    const values = optValues
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (!values.length) return;
    const baseSku =
      form.sku.trim() ||
      slugifyProductTitle(form.title || "ITEM")
        .toUpperCase()
        .slice(0, 8);
    const created: ProductVariant[] = values.map((val, idx) => ({
      id: `var_${Date.now()}_${idx}`,
      title: val,
      sku: `${baseSku}-${slugifyProductTitle(val).toUpperCase().slice(0, 8)}`,
      priceMinor: priceMinor || 2500,
      stock: Number.parseInt(form.stock || "10", 10) || 0,
      options: { [optName.trim() || "Option"]: val },
    }));
    setForm((f) => ({ ...f, variants: [...f.variants, ...created].slice(0, 50) }));
    setOptValues("");
  }

  async function removeSavedGalleryImage(imageId: string) {
    if (!form.id) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/shop/studio/gallery/${encodeURIComponent(form.id)}/${encodeURIComponent(imageId)}`,
        {
          method: "DELETE",
          cache: "no-store",
          headers: { "x-tngo-account-scope": scope },
        },
      );
      if (!res.ok) throw new Error("Could not delete gallery image.");
      const data = (await res.json()) as { gallery: ProductGalleryImage[] };
      setForm((f) => ({ ...f, gallery: data.gallery }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProduct(overrideStatus?: "draft" | "published" | "archived") {
    setError("");
    if (!form.title.trim()) {
      setError("Product title is required.");
      return;
    }
    const slug = (form.slug || slugifyProductTitle(form.title)).trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      setError("URL slug must use lowercase letters, numbers, and hyphens.");
      return;
    }
    if (!priceMinor || priceMinor <= 0) {
      setError("Enter a valid public retail price (e.g. 49.99).");
      return;
    }
    const stock = Number.parseInt(form.stock, 10);
    if (!Number.isSafeInteger(stock) || stock < 0) {
      setError("Enter a valid integer stock quantity.");
      return;
    }

    setBusy(true);
    try {
      const nextStatus = overrideStatus ?? form.status;
      const tags = form.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const dimensions: Record<string, number> = {};
      if (Number(form.lengthMm) > 0) dimensions.lengthMm = Math.round(Number(form.lengthMm));
      if (Number(form.widthMm) > 0) dimensions.widthMm = Math.round(Number(form.widthMm));
      if (Number(form.heightMm) > 0) dimensions.heightMm = Math.round(Number(form.heightMm));

      const response = await fetch("/api/shop/studio/products", {
        method: "POST",
        cache: "no-store",
        headers: {
          "content-type": "application/json",
          "x-tngo-account-scope": scope,
        },
        body: JSON.stringify({
          ...(form.id ? { id: form.id, version: form.version } : {}),
          title: form.title.trim(),
          slug,
          subtitle: form.subtitle.trim() || null,
          brand: form.brand.trim() || null,
          sku: form.sku.trim() || null,
          description: form.description.trim() || null,
          collection: form.collection,
          category: form.category.trim() || null,
          tags,
          priceMinor,
          compareAtMinor,
          costMinor,
          memberDiscountPct: discountPct,
          loyaltyPointsMultiplier: ptsMultiplier,
          stock,
          lowStockThreshold: Number.parseInt(form.lowStockThreshold || "5", 10) || 5,
          status: nextStatus,
          fulfillmentType: form.fulfillmentType,
          requiresFfl: form.requiresFfl,
          ageGate: form.ageGate,
          requiresAdultSignature: form.requiresAdultSignature,
          weightGrams: Number(form.weightGrams) > 0 ? Math.round(Number(form.weightGrams)) : null,
          dimensions,
          gtin: form.gtin.trim() || null,
          mpn: form.mpn.trim() || null,
          condition: form.condition,
          featured: form.featured,
          badge: form.badge.trim() || null,
          specs: form.specs.filter((s) => s.label.trim() && s.value.trim()),
          variants: form.variants,
          videoUrl: form.videoUrl.trim() || null,
          seoTitle: form.seoTitle.trim() || null,
          seoDescription: form.seoDescription.trim() || null,
          seoFocusKeyword: form.seoFocusKeyword.trim() || null,
          imageAlt: form.imageAlt.trim() || null,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          response.status === 409
            ? "This product was updated elsewhere. Reload and try again."
            : body.error || "Could not save product.",
        );
      }
      const saved = (await response.json()) as { id: string; version: number };
      let currentVersion = saved.version;

      if (heroPending) {
        const imgRes = await fetch(`/api/shop/studio/images/${encodeURIComponent(saved.id)}`, {
          method: "PUT",
          cache: "no-store",
          headers: {
            "content-type": "image/webp",
            "x-tngo-account-scope": scope,
            "x-tngo-product-version": String(currentVersion),
          },
          body: heroPending.blob,
        });
        if (!imgRes.ok) throw new Error("Product saved, but hero image upload failed.");
        const imgData = (await imgRes.json()) as { version?: number };
        if (imgData.version) currentVersion = imgData.version;
      }

      for (const extra of galleryPending) {
        const gRes = await fetch(`/api/shop/studio/gallery/${encodeURIComponent(saved.id)}`, {
          method: "POST",
          cache: "no-store",
          headers: {
            "content-type": "image/webp",
            "x-tngo-account-scope": scope,
            "x-tngo-image-alt": extra.alt,
          },
          body: extra.blob,
        });
        if (!gRes.ok) throw new Error("Product saved, but a gallery image failed to upload.");
      }

      onSaved(
        nextStatus === "published"
          ? `"${form.title.trim()}" is live on shop.tngo.tv (SEO ${seo.score}/100).`
          : `"${form.title.trim()}" saved as ${nextStatus}.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="ps-header">
        <div>
          <p className="ps-eyebrow">TNGO PRODUCT STUDIO · SHOPIFY-KILLER COMPOSER</p>
          <h2 className="ps-title">
            {form.id ? `Edit: ${form.title || "Product"}` : "New Product"}
          </h2>
        </div>
        <div className="ps-header-actions">
          <button type="button" className="ps-btn" onClick={onCancel} disabled={busy}>
            ← Back to Catalogue
          </button>
          <button
            type="button"
            className="ps-btn"
            disabled={busy}
            onClick={() => void saveProduct("draft")}
          >
            Save Draft
          </button>
          <button
            type="button"
            className="ps-btn ps-btn-primary"
            disabled={busy}
            onClick={() => void saveProduct("published")}
          >
            {busy ? "Publishing…" : "Save & Publish Live"}
          </button>
        </div>
      </div>

      {error && (
        <div className="ps-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="ps-btn ps-btn-sm" onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      )}

      <div className="ps-editor-layout">
        <div className="ps-editor-main">
          {/* 1. Core Identity */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">1. Identity, Collection &amp; Story</h3>
                <p className="ps-card-hint">
                  Core merchandising fields displayed across shop.tngo.tv and Google Shopping.
                </p>
              </div>
            </div>

            <div className="ps-grid-2">
              <label className="ps-field">
                <span className="ps-label">Product Title *</span>
                <input
                  id="merch-title"
                  className="ps-input"
                  placeholder="e.g. TNGO x Cerakote Sniper Grey Range Kit"
                  maxLength={200}
                  value={form.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setForm((f) => ({
                      ...f,
                      title: nextTitle,
                      slug: f.slugTouched ? f.slug : slugifyProductTitle(nextTitle),
                    }));
                  }}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">
                  Brand / Manufacturer
                  <span className="ps-label-meta">Schema.org Brand</span>
                </span>
                <input
                  className="ps-input"
                  placeholder="e.g. TNGO Collabs, Vortex, Daniel Defense"
                  maxLength={100}
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                />
              </label>
            </div>

            <label className="ps-field">
              <span className="ps-label">Subtitle / Hook</span>
              <input
                className="ps-input"
                placeholder="Short editorial hook shown below the title"
                maxLength={200}
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              />
            </label>

            <label className="ps-field">
              <span className="ps-label">
                Rich Product Description
                <span className="ps-label-meta">{form.description.length} chars</span>
              </span>
              <textarea
                className="ps-textarea"
                placeholder="Tell shooters why this gear earns a spot in their range bag — materials, real-world testing, what's in the box…"
                maxLength={8000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>

            <div className="ps-grid-3">
              <label className="ps-field">
                <span className="ps-label">Store Collection</span>
                <select
                  className="ps-select"
                  value={form.collection}
                  onChange={(e) => setForm({ ...form, collection: e.target.value })}
                >
                  <option value="all">All Gear</option>
                  <option value="tngo-collabs">TNGO Collabs (Featured)</option>
                  <option value="kit-boxes">Monthly Kit Boxes</option>
                  <option value="range-gear">Range Gear</option>
                  <option value="optics-parts">Optics &amp; Parts</option>
                  <option value="apparel">Apparel</option>
                </select>
              </label>

              <label className="ps-field">
                <span className="ps-label">Category (Google Type)</span>
                <input
                  className="ps-input"
                  placeholder="e.g. Sporting Goods > Range Gear"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Merchandising Badge</span>
                <input
                  className="ps-input"
                  placeholder="e.g. Custom Cerakote, Limited Run"
                  maxLength={40}
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-grid-2">
              <label className="ps-field">
                <span className="ps-label">Search Tags (comma separated)</span>
                <input
                  className="ps-input"
                  placeholder="cerakote, collab, 9mm, range-bag"
                  value={form.tagsText}
                  onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Linked TNGO TV Film / Channel URL</span>
                <input
                  className="ps-input"
                  placeholder="/watch/films/... or https://tngo.tv/..."
                  value={form.videoUrl}
                  onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-check-row">
              <label className="ps-checkbox">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                />
                <span>Feature at top of shop.tngo.tv</span>
              </label>
            </div>
          </section>

          {/* 2. Smart Auto-4:5 Media Gallery */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">
                  2. Smart 4:5 Media Studio &amp; Multi-Image Gallery
                </h3>
                <p className="ps-card-hint">
                  Drop ANY photo (JPEG/PNG/WebP/AVIF, any ratio) — auto-framed to 1200×1500 WebP
                  with EXIF/GPS stripped.
                </p>
              </div>
            </div>

            <div className="ps-mode-pills" role="group" aria-label="Auto-4:5 framing mode">
              {(
                [
                  ["plinth-white", "Studio White Plinth (#FFF)"],
                  ["plinth-alabaster", "Alabaster Plinth (#F5F6F1)"],
                  ["cover", "Auto-Crop Fill 4:5"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className="ps-mode-pill"
                  data-active={frameMode === mode}
                  onClick={() => setFrameMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              className={`ps-dropzone ${dragging ? "ps-dropzone-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files?.length) {
                  void processFiles(e.dataTransfer.files, heroPreview ? "gallery" : "hero");
                }
              }}
              onClick={() => heroInputRef.current?.click()}
            >
              <input
                ref={heroInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) void processFiles(e.target.files, "hero");
                  e.target.value = "";
                }}
              />
              <p style={{ margin: "0 0 6px", fontWeight: 700 }}>
                Drop Primary Hero + Gallery Photos Here, or Click to Browse
              </p>
              <p style={{ margin: 0, fontSize: 12, color: "rgba(244,245,240,0.6)" }}>
                Instant 4:5 studio normalization · Zero rejections · Up to 8 gallery angles
              </p>
            </div>

            <div className="ps-toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) void processFiles(e.target.files, "gallery");
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="ps-btn ps-btn-sm"
                onClick={() => galleryInputRef.current?.click()}
              >
                + Add Gallery Angles
              </button>
              <input
                className="ps-input"
                style={{ flex: 1 }}
                placeholder="Primary Image SEO Alt Text (e.g. TNGO Cerakote Range Kit in Sniper Grey)"
                value={form.imageAlt}
                onChange={(e) => setForm({ ...form, imageAlt: e.target.value })}
              />
            </div>

            {(heroPreview || form.gallery.length > 0 || galleryPending.length > 0) && (
              <div className="ps-gallery-grid">
                {heroPreview && (
                  <div className="ps-gallery-tile">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={heroPreview} alt={form.imageAlt || "Hero preview"} />
                    <span className="ps-gallery-badge">Hero 4:5</span>
                  </div>
                )}
                {form.gallery.map((img) => (
                  <div className="ps-gallery-tile" key={img.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt={img.alt || "Gallery image"} />
                    <button
                      type="button"
                      className="ps-gallery-remove"
                      title="Remove image"
                      onClick={() => void removeSavedGalleryImage(img.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {galleryPending.map((img, idx) => (
                  <div className="ps-gallery-tile" key={`${img.originalName}-${idx}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.previewUrl} alt={img.alt} />
                    <span className="ps-gallery-badge">New</span>
                    <button
                      type="button"
                      className="ps-gallery-remove"
                      title="Remove pending image"
                      onClick={() => setGalleryPending((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Pricing, COGS, Margin & Member Economics */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">3. Pricing, Profit Margin &amp; Member Economics</h3>
                <p className="ps-card-hint">
                  COGS stays strictly private in Studio — never exposed to storefront visitors.
                </p>
              </div>
            </div>

            <div className="ps-grid-3">
              <label className="ps-field">
                <span className="ps-label">Public Price (USD) *</span>
                <input
                  className="ps-input"
                  inputMode="decimal"
                  placeholder="149.00"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Compare-at / MSRP (USD)</span>
                <input
                  className="ps-input"
                  inputMode="decimal"
                  placeholder="179.00"
                  value={form.compareAt}
                  onChange={(e) => setForm({ ...form, compareAt: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Cost of Goods / COGS (Private)</span>
                <input
                  className="ps-input"
                  inputMode="decimal"
                  placeholder="68.00"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-grid-2">
              <label className="ps-field">
                <span className="ps-label">TNGO Member Discount (%)</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.memberDiscountPct}
                  onChange={(e) => setForm({ ...form, memberDiscountPct: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Loyalty Points per $1</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.loyaltyPointsMultiplier}
                  onChange={(e) => setForm({ ...form, loyaltyPointsMultiplier: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-econ-bar">
              <div className="ps-econ-item">
                <span>Member Price</span>
                <strong>{memberMinor > 0 ? shopMoney(memberMinor) : "—"}</strong>
              </div>
              <div className="ps-econ-item">
                <span>Public Margin</span>
                <strong>
                  {publicProfit !== null
                    ? `${shopMoney(publicProfit)} (${publicMargin}%)`
                    : "Add COGS"}
                </strong>
              </div>
              <div className="ps-econ-item">
                <span>Member Margin</span>
                <strong>
                  {memberProfit !== null
                    ? `${shopMoney(memberProfit)} (${memberMargin}%)`
                    : "Add COGS"}
                </strong>
              </div>
              <div className="ps-econ-item">
                <span>Loyalty Awarded</span>
                <strong>
                  +{pointsAwarded} pts{msrpSavings ? ` · ${msrpSavings}% off MSRP` : ""}
                </strong>
              </div>
            </div>
          </section>

          {/* 4. Inventory, Google Shopping IDs & Variants */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">4. Inventory, Identifiers &amp; Variants Matrix</h3>
                <p className="ps-card-hint">
                  SKU, GTIN/UPC, and MPN supercharge Google Merchant Center &amp; Shopping matches.
                </p>
              </div>
            </div>

            <div className="ps-grid-3">
              <label className="ps-field">
                <span className="ps-label">SKU</span>
                <input
                  className="ps-input"
                  placeholder="TNGO-CK-001"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Stock On Hand *</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Low-Stock Alert Threshold</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.lowStockThreshold}
                  onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-grid-3">
              <label className="ps-field">
                <span className="ps-label">GTIN / UPC / EAN</span>
                <input
                  className="ps-input"
                  placeholder="12 or 13 digit barcode"
                  value={form.gtin}
                  onChange={(e) => setForm({ ...form, gtin: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">MPN (Part Number)</span>
                <input
                  className="ps-input"
                  placeholder="Manufacturer part #"
                  value={form.mpn}
                  onChange={(e) => setForm({ ...form, mpn: e.target.value })}
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Condition</span>
                <select
                  className="ps-select"
                  value={form.condition}
                  onChange={(e) => setForm({ ...form, condition: e.target.value })}
                >
                  <option value="new">New</option>
                  <option value="refurbished">Refurbished</option>
                  <option value="used">Used / Surplus</option>
                </select>
              </label>
            </div>

            <div
              style={{
                marginTop: 14,
                paddingTop: 14,
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <p className="ps-label" style={{ marginBottom: 8 }}>
                Variants Generator (Size, Caliber, Cerakote Finish)
              </p>
              <div className="ps-toolbar">
                <input
                  className="ps-input"
                  style={{ maxWidth: 160 }}
                  placeholder="Option (e.g. Finish)"
                  value={optName}
                  onChange={(e) => setOptName(e.target.value)}
                />
                <input
                  className="ps-input"
                  style={{ flex: 1 }}
                  placeholder="Values comma-separated (e.g. Sniper Grey, FDE, OD Green)"
                  value={optValues}
                  onChange={(e) => setOptValues(e.target.value)}
                />
                <button
                  type="button"
                  className="ps-btn ps-btn-sm"
                  onClick={generateVariantsFromOptions}
                >
                  + Generate Variants
                </button>
              </div>

              {form.variants.map((v, idx) => (
                <div className="ps-variant-row" key={v.id}>
                  <input
                    className="ps-input"
                    value={v.title}
                    placeholder="Variant name"
                    onChange={(e) => {
                      const next = [...form.variants];
                      next[idx] = { ...v, title: e.target.value };
                      setForm({ ...form, variants: next });
                    }}
                  />
                  <input
                    className="ps-input"
                    value={v.sku}
                    placeholder="SKU"
                    onChange={(e) => {
                      const next = [...form.variants];
                      next[idx] = { ...v, sku: e.target.value };
                      setForm({ ...form, variants: next });
                    }}
                  />
                  <input
                    className="ps-input"
                    value={(v.priceMinor / 100).toFixed(2)}
                    placeholder="Price"
                    onChange={(e) => {
                      const parsed = parseMinor(e.target.value);
                      if (parsed !== null) {
                        const next = [...form.variants];
                        next[idx] = { ...v, priceMinor: parsed };
                        setForm({ ...form, variants: next });
                      }
                    }}
                  />
                  <input
                    className="ps-input"
                    value={String(v.stock)}
                    placeholder="Qty"
                    onChange={(e) => {
                      const qty = Number.parseInt(e.target.value || "0", 10) || 0;
                      const next = [...form.variants];
                      next[idx] = { ...v, stock: Math.max(0, qty) };
                      setForm({ ...form, variants: next });
                    }}
                  />
                  <button
                    type="button"
                    className="ps-btn ps-btn-sm ps-btn-danger"
                    onClick={() =>
                      setForm({
                        ...form,
                        variants: form.variants.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 5. 2A Fulfillment, Compliance & Shipping */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">5. 2A Fulfillment, Compliance &amp; Shipping</h3>
                <p className="ps-card-hint">
                  Welcoming fulfillment routing — direct ship for gear, smooth FFL coordination when
                  required.
                </p>
              </div>
            </div>

            <div className="ps-grid-3">
              <label className="ps-field">
                <span className="ps-label">Fulfillment Type</span>
                <select
                  className="ps-select"
                  value={form.fulfillmentType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setForm({
                      ...form,
                      fulfillmentType: nextType,
                      requiresFfl: nextType === "ffl" ? true : form.requiresFfl,
                    });
                  }}
                >
                  <option value="direct">Direct Ship (Gear &amp; Accessories)</option>
                  <option value="ffl">FFL Regulated (Buyer&apos;s Chosen FFL)</option>
                  <option value="collab">TNGO Collab Drop / Kit Box</option>
                  <option value="digital">Digital / Voucher</option>
                </select>
              </label>

              <label className="ps-field">
                <span className="ps-label">Age Requirement</span>
                <select
                  className="ps-select"
                  value={form.ageGate}
                  onChange={(e) => setForm({ ...form, ageGate: Number(e.target.value) })}
                >
                  <option value={18}>18+ Adult</option>
                  <option value={21}>21+ Regulated</option>
                </select>
              </label>

              <label className="ps-field">
                <span className="ps-label">Weight (grams)</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  placeholder="450"
                  value={form.weightGrams}
                  onChange={(e) => setForm({ ...form, weightGrams: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-grid-3">
              <label className="ps-field">
                <span className="ps-label">Length (mm)</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.lengthMm}
                  onChange={(e) => setForm({ ...form, lengthMm: e.target.value })}
                />
              </label>
              <label className="ps-field">
                <span className="ps-label">Width (mm)</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.widthMm}
                  onChange={(e) => setForm({ ...form, widthMm: e.target.value })}
                />
              </label>
              <label className="ps-field">
                <span className="ps-label">Height (mm)</span>
                <input
                  className="ps-input"
                  inputMode="numeric"
                  value={form.heightMm}
                  onChange={(e) => setForm({ ...form, heightMm: e.target.value })}
                />
              </label>
            </div>

            <div className="ps-check-row">
              <label className="ps-checkbox">
                <input
                  type="checkbox"
                  checked={form.requiresFfl}
                  onChange={(e) => setForm({ ...form, requiresFfl: e.target.checked })}
                />
                <span>Requires FFL Transfer at Checkout</span>
              </label>
              <label className="ps-checkbox">
                <input
                  type="checkbox"
                  checked={form.requiresAdultSignature}
                  onChange={(e) => setForm({ ...form, requiresAdultSignature: e.target.checked })}
                />
                <span>Adult Signature on Delivery</span>
              </label>
            </div>
          </section>

          {/* 6. Technical Specifications */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">
                  6. Technical Specifications (Schema Rich Properties)
                </h3>
                <p className="ps-card-hint">
                  Automatically emitted as schema.org PropertyValue entries for Google rich results.
                </p>
              </div>
              <div className="ps-header-actions">
                {Object.entries(SPEC_PRESETS).map(([name, rows]) => (
                  <button
                    key={name}
                    type="button"
                    className="ps-btn ps-btn-sm"
                    onClick={() => setForm({ ...form, specs: rows })}
                  >
                    + {name}
                  </button>
                ))}
              </div>
            </div>

            {form.specs.map((spec, idx) => (
              <div className="ps-kv-row" key={idx}>
                <input
                  className="ps-input"
                  placeholder="Spec label (e.g. Finish)"
                  value={spec.label}
                  onChange={(e) => {
                    const next = [...form.specs];
                    next[idx] = { ...spec, label: e.target.value };
                    setForm({ ...form, specs: next });
                  }}
                />
                <input
                  className="ps-input"
                  placeholder="Value (e.g. H-Series Cerakote)"
                  value={spec.value}
                  onChange={(e) => {
                    const next = [...form.specs];
                    next[idx] = { ...spec, value: e.target.value };
                    setForm({ ...form, specs: next });
                  }}
                />
                <button
                  type="button"
                  className="ps-btn ps-btn-sm ps-btn-danger"
                  onClick={() =>
                    setForm({ ...form, specs: form.specs.filter((_, i) => i !== idx) })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className="ps-btn ps-btn-sm"
              onClick={() => setForm({ ...form, specs: [...form.specs, { label: "", value: "" }] })}
            >
              + Add Spec Row
            </button>
          </section>

          {/* 7. SEO & Google Shopping Command Center */}
          <section className="ps-card">
            <div className="ps-card-head">
              <div>
                <h3 className="ps-card-title">7. SEO &amp; Google Search Command Center</h3>
                <p className="ps-card-hint">
                  Real-time Google SERP preview, canonical URL, and structured data optimization.
                </p>
              </div>
              <button
                type="button"
                className="ps-btn ps-btn-primary ps-btn-sm"
                onClick={runAutoSeo}
              >
                ⚡ Auto-Optimize SEO
              </button>
            </div>

            <div className="ps-grid-2">
              <label className="ps-field">
                <span className="ps-label">
                  URL Slug *
                  <span className="ps-label-meta">shop.tngo.tv/shop/{form.slug || "…"}</span>
                </span>
                <input
                  className="ps-input"
                  value={form.slug}
                  placeholder="product-url-slug"
                  onChange={(e) =>
                    setForm({
                      ...form,
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                      slugTouched: true,
                    })
                  }
                />
              </label>

              <label className="ps-field">
                <span className="ps-label">Focus Keyword</span>
                <input
                  className="ps-input"
                  placeholder="e.g. Cerakote range kit"
                  value={form.seoFocusKeyword}
                  onChange={(e) => setForm({ ...form, seoFocusKeyword: e.target.value })}
                />
              </label>
            </div>

            <label className="ps-field">
              <span className="ps-label">
                Google Meta Title
                <span className="ps-label-meta">{seo.serp.title.length} / 60 chars</span>
              </span>
              <input
                className="ps-input"
                maxLength={120}
                placeholder="Defaults to Product Title | TNGO Store"
                value={form.seoTitle}
                onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
              />
            </label>

            <label className="ps-field">
              <span className="ps-label">
                Google Meta Description
                <span className="ps-label-meta">{seo.serp.description.length} / 160 chars</span>
              </span>
              <textarea
                className="ps-textarea"
                style={{ minHeight: 74 }}
                maxLength={320}
                placeholder="Compelling 120–160 character summary for Google Search results…"
                value={form.seoDescription}
                onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
              />
            </label>

            <div className="ps-serp" aria-label="Live Google Search Snippet Preview">
              <p className="ps-serp-site">TNGO Store · shop.tngo.tv</p>
              <p className="ps-serp-url">{seo.serp.url}</p>
              <p className="ps-serp-title">{seo.serp.title}</p>
              <p className="ps-serp-desc">{seo.serp.description}</p>
            </div>
          </section>
        </div>

        {/* Sticky Live Preview & SEO Score Rail */}
        <aside className="ps-editor-rail">
          <div className="ps-card">
            <div className="ps-card-head">
              <h3 className="ps-card-title">Live Storefront Card</h3>
              <span className="ps-status-pill" data-status={form.status}>
                {form.status}
              </span>
            </div>
            <div className="ps-live-card">
              <div className="ps-live-card-inner">
                <div className="ps-live-media">
                  {heroPreview ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={heroPreview} alt={form.imageAlt || form.title || "Preview"} />
                  ) : (
                    <span style={{ fontSize: 12, color: "#6b736d" }}>4:5 Studio Plinth</span>
                  )}
                  {(form.badge || Number(form.stock) > 0) && (
                    <span className="ps-live-badge">{form.badge || "In Stock"}</span>
                  )}
                </div>
                <div className="ps-live-body">
                  {form.brand && <div className="ps-live-brand">{form.brand}</div>}
                  <div className="ps-live-title">{form.title || "Untitled Product"}</div>
                  <div className="ps-live-price-row">
                    <span className="ps-live-price">
                      {priceMinor > 0 ? shopMoney(priceMinor) : "$0.00"}
                      {compareAtMinor && compareAtMinor > priceMinor ? (
                        <s style={{ marginLeft: 6, opacity: 0.45, fontSize: 13 }}>
                          {shopMoney(compareAtMinor)}
                        </s>
                      ) : null}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#3a453c" }}>
                      +{pointsAwarded} pts
                    </span>
                  </div>
                  <div className="ps-live-member">
                    Member <strong>{memberMinor > 0 ? shopMoney(memberMinor) : "$0.00"}</strong> (
                    {discountPct}% off)
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="ps-card">
            <div className="ps-card-head">
              <h3 className="ps-card-title">Google SEO Score</h3>
              <span className="ps-seo-score-pill" data-grade={seo.grade}>
                {seo.score}/100 · {seo.grade}
              </span>
            </div>
            <ul className="ps-seo-list">
              {seo.checks.map((check) => (
                <li className="ps-seo-item" key={check.id}>
                  <span className="ps-seo-dot" data-status={check.status} />
                  <div>
                    <strong>{check.label}</strong>
                    <div style={{ color: "rgba(244,245,240,0.62)" }}>{check.detail}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
