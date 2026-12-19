"use client";

import React, { useEffect, useState } from "react";
import { optimizeImageForSlot } from "../../../lib/client/image-optimizer";
import {
  DEFAULT_SHOP_CMS,
  type ShopCmsDepartment,
  type ShopStorefrontCms,
} from "../../../lib/domain/shop-cms";
import type { StorefrontProduct } from "../store-catalogue";
import { StoreHomepage } from "../store-homepage";
import "./shop-cms.css";

type SectionKey =
  "announcement" | "hero" | "departments" | "collabs" | "featured" | "upsell" | "standards";

type CmsResponse = {
  draft: ShopStorefrontCms;
  published: ShopStorefrontCms;
  status: string;
  version: number;
  updatedAt: string | null;
  publishedAt: string | null;
};

const SECTIONS: ReadonlyArray<{ key: SectionKey; label: string }> = [
  { key: "announcement", label: "01 · Announcement Bar" },
  { key: "hero", label: "02 · Flagship Hero" },
  { key: "departments", label: "03 · Departments" },
  { key: "collabs", label: "04 · TNGO Collabs" },
  { key: "featured", label: "05 · Featured Shelf" },
  { key: "upsell", label: "06 · Upsell & Shipping" },
  { key: "standards", label: "07 · Trust Standards" },
];

export function StorefrontCmsEditor({ products }: { products: StorefrontProduct[] }) {
  const [cms, setCms] = useState<ShopStorefrontCms>(DEFAULT_SHOP_CMS);
  const [section, setSection] = useState<SectionKey>("hero");
  const [meta, setMeta] = useState<{ status: string; version: number; publishedAt: string | null }>(
    {
      status: "default",
      version: 0,
      publishedAt: null,
    },
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingKey, setUploadingKey] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/shop/cms", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<CmsResponse>) : null))
      .then((data) => {
        if (!controller.signal.aborted && data?.draft) {
          setCms(data.draft);
          setMeta({
            status: data.status,
            version: data.version,
            publishedAt: data.publishedAt,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function persist(action: "save_draft" | "publish" | "reset_defaults") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/shop/cms", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data: cms }),
      });
      const payload = (await res.json().catch(() => ({}))) as CmsResponse & { error?: string };
      if (!res.ok || !payload.draft) {
        throw new Error(payload.error || "Could not save storefront CMS changes.");
      }
      setCms(payload.draft);
      setMeta({
        status: payload.status,
        version: payload.version,
        publishedAt: payload.publishedAt,
      });
      setNotice(
        action === "publish"
          ? `Published v${payload.version} live to shop.tngo.tv.`
          : action === "reset_defaults"
            ? "Reset storefront CMS to flagship defaults."
            : `Saved draft v${payload.version}.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadZeroCropImage(file: File, key: string, onDone: (imagePath: string) => void) {
    setUploadingKey(key);
    setError("");
    setNotice("");
    try {
      const optimized = await optimizeImageForSlot(file, {
        width: 1920,
        height: 1200,
        fit: "cover",
        outputMime: "image/webp",
        quality: 0.9,
        maxBytes: 2 * 1024 * 1024,
      });
      const form = new FormData();
      form.set("file", optimized);
      const res = await fetch("/api/studio/partner-assets", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as {
        asset?: { id: string };
        message?: string;
      };
      if (!res.ok || !data.asset?.id) {
        throw new Error(data.message || "Image upload failed.");
      }
      onDone(`/api/v1/homepage/assets/${data.asset.id}`);
      setNotice(
        `Uploaded & optimized ${file.name} (zero-crop WebP). Click Publish Live to deploy.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingKey("");
    }
  }

  function toggleSlug(list: string[], slug: string): string[] {
    return list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
  }

  function updateDept(index: number, patch: Partial<ShopCmsDepartment>) {
    setCms((prev) => ({
      ...prev,
      departments: prev.departments.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    }));
  }

  return (
    <div>
      {/* ACTION BAR */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border border-[#e2e4e2] bg-white rounded-lg p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="scms-pill">
            {loading ? "Loading…" : `${meta.status.toUpperCase()} · v${meta.version}`}
          </span>
          {notice ? (
            <span role="status" className="text-xs font-semibold text-[#4b5700]">
              {notice}
            </span>
          ) : null}
          {error ? (
            <span role="alert" className="text-xs font-semibold text-red-400">
              {error}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className="scms-tab"
            data-active={showPreview ? "true" : "false"}
          >
            {showPreview ? "Hide Live Preview" : "Live Preview"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void persist("save_draft")}
            className="scms-tab"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void persist("publish")}
            className="scms-tab"
            data-active="true"
          >
            {busy ? "Publishing…" : "Publish Live"}
          </button>
        </div>
      </div>

      <div className="scms-editorLayout">
        {/* LEFT SECTION NAV */}
        <nav className="scms-sidebar" aria-label="Storefront CMS sections">
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              data-active={section === s.key ? "true" : "false"}
              onClick={() => setSection(s.key)}
              className="scms-navBtn"
            >
              {s.label}
            </button>
          ))}
        </nav>

        {/* RIGHT SECTION FORM */}
        <div className="scms-panel">
          {section === "announcement" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">01 · Announcement Bar</h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    Top promotional strip across shop.tngo.tv (free shipping, member discounts,
                    limited drops).
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-[#4b5700]">
                  <input
                    type="checkbox"
                    checked={cms.announcement.enabled}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        announcement: { ...prev.announcement, enabled: e.target.checked },
                      }))
                    }
                  />
                  Visible on storefront
                </label>
              </div>
              <div className="flex flex-col gap-4">
                <label className="scms-field">
                  <span>Announcement Copy</span>
                  <input
                    className="scms-input"
                    value={cms.announcement.text}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        announcement: { ...prev.announcement, text: e.target.value },
                      }))
                    }
                    maxLength={180}
                  />
                </label>
                <div className="scms-grid2">
                  <label className="scms-field">
                    <span>CTA Label (optional)</span>
                    <input
                      className="scms-input"
                      value={cms.announcement.ctaLabel}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          announcement: { ...prev.announcement, ctaLabel: e.target.value },
                        }))
                      }
                      maxLength={32}
                    />
                  </label>
                  <label className="scms-field">
                    <span>CTA Destination URL</span>
                    <input
                      className="scms-input"
                      value={cms.announcement.ctaHref}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          announcement: { ...prev.announcement, ctaHref: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
                <label className="scms-field">
                  <span>Bar Tone</span>
                  <select
                    className="scms-select"
                    value={cms.announcement.tone}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        announcement: {
                          ...prev.announcement,
                          tone: e.target.value as "obsidian" | "lime" | "stone",
                        },
                      }))
                    }
                  >
                    <option value="obsidian">Obsidian Dark (Luxury Default)</option>
                    <option value="lime">TNGO Lime (#C8E600 High Impact)</option>
                    <option value="stone">Warm Alabaster Stone</option>
                  </select>
                </label>
              </div>
            </div>
          ) : null}

          {section === "hero" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">02 · Flagship Hero Campaign</h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    Controls the architectural opening stage on shop.tngo.tv. Images auto-optimize
                    to crisp WebP with zero cropping.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-4">
                <div className="scms-grid2">
                  <label className="scms-field">
                    <span>Top Drop Badge</span>
                    <input
                      className="scms-input"
                      value={cms.hero.badgeText}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, badgeText: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="scms-field">
                    <span>Eyebrow Kicker</span>
                    <input
                      className="scms-input"
                      value={cms.hero.kicker}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, kicker: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
                <label className="scms-field">
                  <span>Hero Headline</span>
                  <input
                    className="scms-input"
                    value={cms.hero.headline}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, headline: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="scms-field">
                  <span>Hero Subheadline</span>
                  <textarea
                    rows={3}
                    className="scms-textarea"
                    value={cms.hero.subheadline}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, subheadline: e.target.value },
                      }))
                    }
                  />
                </label>
                <div className="scms-grid2">
                  <label className="scms-field">
                    <span>Primary CTA Label</span>
                    <input
                      className="scms-input"
                      value={cms.hero.primaryCtaLabel}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, primaryCtaLabel: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="scms-field">
                    <span>Primary CTA Link</span>
                    <input
                      className="scms-input"
                      value={cms.hero.primaryCtaHref}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, primaryCtaHref: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="scms-field">
                    <span>Secondary CTA Label</span>
                    <input
                      className="scms-input"
                      value={cms.hero.secondaryCtaLabel}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, secondaryCtaLabel: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="scms-field">
                    <span>Secondary CTA Link</span>
                    <input
                      className="scms-input"
                      value={cms.hero.secondaryCtaHref}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, secondaryCtaHref: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="scms-cardItem">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#333333]">
                        Hero Campaign Image (Zero Crop)
                      </p>
                      <p className="text-[11px] text-[#636965]">
                        Drop any raw PNG, JPG or WebP — auto-compressed in your browser.
                      </p>
                    </div>
                    <label className="scms-tab cursor-pointer" data-active="true">
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        disabled={Boolean(uploadingKey)}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          void uploadZeroCropImage(f, "hero", (url) =>
                            setCms((prev) => ({ ...prev, hero: { ...prev.hero, imageUrl: url } })),
                          );
                        }}
                      />
                      {uploadingKey === "hero" ? "Optimizing…" : "Upload Hero Image"}
                    </label>
                  </div>
                  {cms.hero.imageUrl ? (
                    <div className="mt-3 flex items-center gap-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={cms.hero.imageUrl}
                        alt={cms.hero.imageAlt}
                        className="h-20 w-36 border border-[#e2e4e2] bg-[#f7f7f7] object-contain"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCms((prev) => ({ ...prev, hero: { ...prev.hero, imageUrl: "" } }))
                        }
                        className="text-xs text-red-400 underline"
                      >
                        Remove image
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {section === "departments" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">
                    03 · Shop by Department Tiles
                  </h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    Toggle, rename, or attach photography to each department filter card.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                {cms.departments.map((dept, idx) => (
                  <div key={dept.id} className="scms-cardItem">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="tv-mono text-xs font-bold text-[#4b5700]">
                        DEPT 0{idx + 1} · {dept.title}
                      </span>
                      <label className="flex items-center gap-2 text-xs text-[#333333]">
                        <input
                          type="checkbox"
                          checked={dept.enabled}
                          onChange={(e) => updateDept(idx, { enabled: e.target.checked })}
                        />
                        Enabled
                      </label>
                    </div>
                    <div className="scms-grid2">
                      <label className="scms-field">
                        <span>Title</span>
                        <input
                          className="scms-input"
                          value={dept.title}
                          onChange={(e) => updateDept(idx, { title: e.target.value })}
                        />
                      </label>
                      <label className="scms-field">
                        <span>Filter Keyword / Collection</span>
                        <input
                          className="scms-input"
                          value={dept.filterKey}
                          onChange={(e) => updateDept(idx, { filterKey: e.target.value })}
                        />
                      </label>
                    </div>
                    <label className="scms-field mt-3">
                      <span>Subtitle</span>
                      <input
                        className="scms-input"
                        value={dept.subtitle}
                        onChange={(e) => updateDept(idx, { subtitle: e.target.value })}
                      />
                    </label>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <label className="scms-tab cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          disabled={Boolean(uploadingKey)}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            void uploadZeroCropImage(f, dept.id, (url) =>
                              updateDept(idx, { imageUrl: url }),
                            );
                          }}
                        />
                        {uploadingKey === dept.id ? "Optimizing…" : "Upload Tile Photo"}
                      </label>
                      {dept.imageUrl ? (
                        <button
                          type="button"
                          onClick={() => updateDept(idx, { imageUrl: "" })}
                          className="text-xs text-red-400 underline"
                        >
                          Remove photo
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {section === "collabs" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">04 · TNGO Collabs Spotlight</h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    Editorial showcase for custom Cerakote builds, monthly kit boxes, and partner
                    drops.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-[#4b5700]">
                  <input
                    type="checkbox"
                    checked={cms.collabs.enabled}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        collabs: { ...prev.collabs, enabled: e.target.checked },
                      }))
                    }
                  />
                  Visible
                </label>
              </div>
              <div className="flex flex-col gap-4">
                <label className="scms-field">
                  <span>Eyebrow</span>
                  <input
                    className="scms-input"
                    value={cms.collabs.eyebrow}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        collabs: { ...prev.collabs, eyebrow: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="scms-field">
                  <span>Headline</span>
                  <input
                    className="scms-input"
                    value={cms.collabs.headline}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        collabs: { ...prev.collabs, headline: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="scms-field">
                  <span>Editorial Copy</span>
                  <textarea
                    rows={3}
                    className="scms-textarea"
                    value={cms.collabs.body}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        collabs: { ...prev.collabs, body: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="scms-field">
                  <span>Tags (comma separated)</span>
                  <input
                    className="scms-input"
                    value={cms.collabs.tags.join(", ")}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        collabs: {
                          ...prev.collabs,
                          tags: e.target.value
                            .split(",")
                            .map((t) => t.trim())
                            .filter(Boolean),
                        },
                      }))
                    }
                  />
                </label>
                <div className="scms-cardItem flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[#333333]">
                    TNGO Collabs Spotlight Image
                  </span>
                  <label className="scms-tab cursor-pointer" data-active="true">
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      disabled={Boolean(uploadingKey)}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        void uploadZeroCropImage(f, "collabs", (url) =>
                          setCms((prev) => ({
                            ...prev,
                            collabs: { ...prev.collabs, imageUrl: url },
                          })),
                        );
                      }}
                    />
                    {uploadingKey === "collabs" ? "Optimizing…" : "Upload Spotlight Photo"}
                  </label>
                </div>
              </div>
            </div>
          ) : null}

          {section === "featured" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">05 · Featured Drops Shelf</h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    Pin up to 4 flagship products at the top of the storefront. Leave empty to
                    auto-feature newest stock.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-[#4b5700]">
                  <input
                    type="checkbox"
                    checked={cms.featuredShelf.enabled}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        featuredShelf: { ...prev.featuredShelf, enabled: e.target.checked },
                      }))
                    }
                  />
                  Visible
                </label>
              </div>
              <div className="flex flex-col gap-4">
                <div className="scms-grid2">
                  <label className="scms-field">
                    <span>Shelf Eyebrow</span>
                    <input
                      className="scms-input"
                      value={cms.featuredShelf.eyebrow}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          featuredShelf: { ...prev.featuredShelf, eyebrow: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="scms-field">
                    <span>Shelf Title</span>
                    <input
                      className="scms-input"
                      value={cms.featuredShelf.title}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          featuredShelf: { ...prev.featuredShelf, title: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold text-[#525754]">
                    Pin Products ({cms.featuredShelf.productSlugs.length} selected)
                  </p>
                  {products.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          data-selected={
                            cms.featuredShelf.productSlugs.includes(p.slug) ? "true" : "false"
                          }
                          onClick={() =>
                            setCms((prev) => ({
                              ...prev,
                              featuredShelf: {
                                ...prev.featuredShelf,
                                productSlugs: toggleSlug(prev.featuredShelf.productSlugs, p.slug),
                              },
                            }))
                          }
                          className="scms-skuChip"
                        >
                          {cms.featuredShelf.productSlugs.includes(p.slug) ? "✓ " : "+ "}
                          {p.title}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#636965]">
                      Add products in the Products &amp; Inventory tab first to pin specific items.
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {section === "upsell" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">
                    06 · Upsell &amp; Cross-Sell Engine
                  </h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    Powers &ldquo;Complete Your Rig&rdquo; upsell cards on Product Detail pages,
                    Cart, and Homepage + the Free Express Shipping progress bar.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-[#4b5700]">
                  <input
                    type="checkbox"
                    checked={cms.upsell.enabled}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        upsell: { ...prev.upsell, enabled: e.target.checked },
                      }))
                    }
                  />
                  Enabled
                </label>
              </div>
              <div className="flex flex-col gap-4">
                <div className="scms-grid2">
                  <label className="scms-field">
                    <span>Upsell Section Headline</span>
                    <input
                      className="scms-input"
                      value={cms.upsell.headline}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          upsell: { ...prev.upsell, headline: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="scms-field">
                    <span>Free Shipping Threshold (USD $)</span>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      className="scms-input"
                      value={Math.round(cms.upsell.freeShippingThresholdMinor / 100)}
                      onChange={(e) =>
                        setCms((prev) => ({
                          ...prev,
                          upsell: {
                            ...prev.upsell,
                            freeShippingThresholdMinor: Math.max(
                              0,
                              Number(e.target.value || 0) * 100,
                            ),
                          },
                        }))
                      }
                    />
                  </label>
                </div>
                <label className="scms-field">
                  <span>Subheadline</span>
                  <input
                    className="scms-input"
                    value={cms.upsell.subheadline}
                    onChange={(e) =>
                      setCms((prev) => ({
                        ...prev,
                        upsell: { ...prev.upsell, subheadline: e.target.value },
                      }))
                    }
                  />
                </label>
                <div>
                  <p className="mb-2 text-xs font-bold text-[#525754]">
                    Pin Upsell Products ({cms.upsell.productSlugs.length} selected)
                  </p>
                  {products.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          data-selected={
                            cms.upsell.productSlugs.includes(p.slug) ? "true" : "false"
                          }
                          onClick={() =>
                            setCms((prev) => ({
                              ...prev,
                              upsell: {
                                ...prev.upsell,
                                productSlugs: toggleSlug(prev.upsell.productSlugs, p.slug),
                              },
                            }))
                          }
                          className="scms-skuChip"
                        >
                          {cms.upsell.productSlugs.includes(p.slug) ? "✓ " : "+ "}
                          {p.title}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#636965]">
                      Add products in Products &amp; Inventory to pin custom upsells (auto-fills
                      from in-stock catalogue when empty).
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {section === "standards" ? (
            <div>
              <div className="scms-panelHead">
                <div>
                  <h2 className="text-xl font-bold text-[#333333]">
                    07 · Storefront Trust Standards
                  </h2>
                  <p className="mt-1 text-xs text-[#525754]">
                    The 3 architectural value pillars displayed at the bottom of shop.tngo.tv.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                {cms.standards.map((std, idx) => (
                  <div key={std.number} className="scms-cardItem">
                    <div className="scms-grid2">
                      <label className="scms-field">
                        <span>Pillar {std.number} Title</span>
                        <input
                          className="scms-input"
                          value={std.title}
                          onChange={(e) =>
                            setCms((prev) => ({
                              ...prev,
                              standards: prev.standards.map((s, i) =>
                                i === idx ? { ...s, title: e.target.value } : s,
                              ),
                            }))
                          }
                        />
                      </label>
                      <label className="scms-field">
                        <span>Description</span>
                        <input
                          className="scms-input"
                          value={std.body}
                          onChange={(e) =>
                            setCms((prev) => ({
                              ...prev,
                              standards: prev.standards.map((s, i) =>
                                i === idx ? { ...s, body: e.target.value } : s,
                              ),
                            }))
                          }
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* LIVE STOREFRONT PREVIEW */}
      {showPreview ? (
        <div className="scms-previewFrame">
          <div className="border-b border-[#222824] bg-[#0e110f] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#4b5700]">
            LIVE DRAFT PREVIEW · SHOP.TNGO.TV
          </div>
          <StoreHomepage cms={cms} products={products} />
        </div>
      ) : null}
    </div>
  );
}
