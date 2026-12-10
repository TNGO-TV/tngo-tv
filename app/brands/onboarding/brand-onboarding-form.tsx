"use client";
import { useRef, useState } from "react";
import "./brand-onboarding.css";

type FeaturedDraft = {
  title: string;
  price: string;
  sku: string;
  description: string;
  productUrl: string;
  requiresFfl: boolean;
};

type PendingImage = {
  blob: Blob;
  previewUrl: string;
  name: string;
};

async function normaliseBanner16x9(file: File): Promise<PendingImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    const targetRatio = 16 / 9;
    const srcRatio = bitmap.width / bitmap.height;
    let sx = 0;
    let sy = 0;
    let sw = bitmap.width;
    let sh = bitmap.height;
    if (srcRatio > targetRatio) {
      sw = Math.round(bitmap.height * targetRatio);
      sx = Math.round((bitmap.width - sw) / 2);
    } else {
      sh = Math.round(bitmap.width / targetRatio);
      sy = Math.round((bitmap.height - sh) / 2);
    }
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, 1920, 1080);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.92),
    );
    if (!blob) throw new Error("Could not process banner image.");
    return { blob, previewUrl: URL.createObjectURL(blob), name: file.name };
  } finally {
    bitmap.close();
  }
}

function parsePriceToMinor(raw: string): number {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(cleaned)) return 0;
  const [major, frac = ""] = cleaned.split(".");
  return Number(major) * 100 + Number(frac.padEnd(2, "0"));
}

const BLANK_PRODUCT: FeaturedDraft = {
  title: "",
  price: "",
  sku: "",
  description: "",
  productUrl: "",
  requiresFfl: false,
};

export function BrandOnboardingForm() {
  const [brandName, setBrandName] = useState("");
  const [tagline, setTagline] = useState("");
  const [about, setAbout] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [storeUrl, setStoreUrl] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [instagram, setInstagram] = useState("");
  const [youtube, setYoutube] = useState("");
  const [xUrl, setXUrl] = useState("");
  const [facebook, setFacebook] = useState("");
  const [featuredVideoUrl, setFeaturedVideoUrl] = useState("");
  const [products, setProducts] = useState<FeaturedDraft[]>([{ ...BLANK_PRODUCT }]);

  const [banner, setBanner] = useState<PendingImage | null>(null);
  const [logo, setLogo] = useState<PendingImage | null>(null);
  const [mark, setMark] = useState<PendingImage | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState<{ id: string; slug: string } | null>(null);

  const bannerRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const markRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!brandName.trim()) {
      setError("Enter your Brand Name.");
      return;
    }
    if (!contactEmail.trim()) {
      setError("Enter a contact email so our team can confirm your launch.");
      return;
    }

    setBusy(true);
    try {
      const socialLinks = [
        instagram.trim() ? { label: "Instagram", url: instagram.trim() } : null,
        youtube.trim() ? { label: "YouTube", url: youtube.trim() } : null,
        xUrl.trim() ? { label: "X", url: xUrl.trim() } : null,
        facebook.trim() ? { label: "Facebook", url: facebook.trim() } : null,
      ].filter(Boolean);

      const featuredProducts = products
        .slice(0, 4)
        .map((p) => ({
          title: p.title.trim(),
          priceMinor: parsePriceToMinor(p.price),
          sku: p.sku.trim() || undefined,
          description: p.description.trim() || undefined,
          productUrl: p.productUrl.trim() || undefined,
          requiresFfl: p.requiresFfl,
        }))
        .filter((p) => p.title && p.priceMinor > 0);

      const res = await fetch("/api/brand-packs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          brandName: brandName.trim(),
          tagline: tagline.trim() || null,
          about: about.trim() || null,
          websiteUrl: websiteUrl.trim() || null,
          storeUrl: storeUrl.trim() || null,
          contactName: contactName.trim() || null,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim() || null,
          socialLinks,
          featuredVideoUrl: featuredVideoUrl.trim() || null,
          featuredProducts,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Could not submit your brand pack. Please retry.");
      }
      const created = (await res.json()) as { id: string; slug: string; uploadToken: string };

      const uploads: Array<["banner" | "logo" | "mark", PendingImage | null]> = [
        ["banner", banner],
        ["logo", logo],
        ["mark", mark],
      ];
      for (const [slot, img] of uploads) {
        if (!img) continue;
        const upRes = await fetch(
          `/api/brand-packs/${encodeURIComponent(created.id)}/media?slot=${slot}`,
          {
            method: "PUT",
            headers: {
              "content-type": img.blob.type || "image/webp",
              "x-tngo-pack-token": created.uploadToken,
            },
            body: img.blob,
          },
        );
        if (!upRes.ok) {
          throw new Error(`Brand details saved, but ${slot} image upload failed.`);
        }
      }

      setSubmitted({ id: created.id, slug: created.slug });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div className="bo-page">
        <div className="bo-wrap" style={{ maxWidth: 720 }}>
          <div className="bo-success">
            <p className="bo-eyebrow">BRAND PACK RECEIVED</p>
            <h1 className="bo-title" style={{ fontSize: 32 }}>
              {brandName} is queued for launch.
            </h1>
            <p className="bo-lede">
              Your banner, logo, story, links, and featured products are safely uploaded to TNGO
              Studio. Our team can publish your official brand page in minutes.
            </p>
            <p style={{ marginTop: 14, fontSize: 13, color: "#c5da20" }}>
              Reference ID: <strong>{submitted.id}</strong> · Planned URL:{" "}
              <strong>tngo.tv/brands/{submitted.slug}</strong>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bo-page">
      <div className="bo-wrap">
        <header className="bo-hero">
          <p className="bo-eyebrow">TNGO.TV · 5-MINUTE BRAND LAUNCH PACK</p>
          <h1 className="bo-title">Launch your official TNGO Brand Page.</h1>
          <p className="bo-lede">
            Click, paste, drop your artwork, and pick your top 4 flagship products for{" "}
            <strong>shop.tngo.tv</strong>. Takes 5 minutes — our team publishes your entire page
            straight from the cloud.
          </p>
        </header>

        <form className="bo-layout" onSubmit={(e) => void handleSubmit(e)}>
          <div className="bo-stack">
            {error && (
              <div className="bo-alert" role="alert">
                {error}
              </div>
            )}

            {/* 1. Identity & Links */}
            <section className="bo-card">
              <h2 className="bo-card-title">1. Brand Identity &amp; Contact</h2>
              <p className="bo-card-sub">
                Shown on your official TNGO channel header and About section.
              </p>

              <div className="bo-grid-2">
                <label className="bo-field">
                  <span className="bo-label">Brand Name *</span>
                  <input
                    className="bo-input"
                    required
                    placeholder="e.g. Hardy Rifle Engineering"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                  />
                </label>
                <label className="bo-field">
                  <span className="bo-label">One-Line Tagline</span>
                  <input
                    className="bo-input"
                    placeholder="e.g. Precision carbon-wrapped rifles & suppressors"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                  />
                </label>
              </div>

              <label className="bo-field">
                <span className="bo-label">Brand Story / About</span>
                <textarea
                  className="bo-textarea"
                  placeholder="Paste your brand bio — heritage, engineering focus, what shooters know you for…"
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                />
              </label>

              <div className="bo-grid-2">
                <label className="bo-field">
                  <span className="bo-label">Official Website URL</span>
                  <input
                    className="bo-input"
                    placeholder="https://yourbrand.com"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                  />
                </label>
                <label className="bo-field">
                  <span className="bo-label">Online Store / Catalogue URL</span>
                  <input
                    className="bo-input"
                    placeholder="https://yourbrand.com/shop"
                    value={storeUrl}
                    onChange={(e) => setStoreUrl(e.target.value)}
                  />
                </label>
              </div>

              <div className="bo-grid-2">
                <label className="bo-field">
                  <span className="bo-label">Contact Name</span>
                  <input
                    className="bo-input"
                    placeholder="Marketing / Brand Lead"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </label>
                <label className="bo-field">
                  <span className="bo-label">Contact Email *</span>
                  <input
                    className="bo-input"
                    type="email"
                    required
                    placeholder="team@yourbrand.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                </label>
              </div>

              <div className="bo-grid-2">
                <label className="bo-field">
                  <span className="bo-label">Phone (Optional)</span>
                  <input
                    className="bo-input"
                    placeholder="+1 (555) 000-0000"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </label>
                <label className="bo-field">
                  <span className="bo-label">Flagship Brand Film Link (YouTube/Vimeo/Drive)</span>
                  <input
                    className="bo-input"
                    placeholder="https://..."
                    value={featuredVideoUrl}
                    onChange={(e) => setFeaturedVideoUrl(e.target.value)}
                  />
                </label>
              </div>

              <div className="bo-grid-2">
                <label className="bo-field">
                  <span className="bo-label">Instagram URL</span>
                  <input
                    className="bo-input"
                    placeholder="https://instagram.com/..."
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                  />
                </label>
                <label className="bo-field">
                  <span className="bo-label">YouTube URL</span>
                  <input
                    className="bo-input"
                    placeholder="https://youtube.com/@..."
                    value={youtube}
                    onChange={(e) => setYoutube(e.target.value)}
                  />
                </label>
              </div>

              <div className="bo-grid-2">
                <label className="bo-field">
                  <span className="bo-label">X (Twitter) URL</span>
                  <input
                    className="bo-input"
                    placeholder="https://x.com/..."
                    value={xUrl}
                    onChange={(e) => setXUrl(e.target.value)}
                  />
                </label>
                <label className="bo-field">
                  <span className="bo-label">Facebook URL</span>
                  <input
                    className="bo-input"
                    placeholder="https://facebook.com/..."
                    value={facebook}
                    onChange={(e) => setFacebook(e.target.value)}
                  />
                </label>
              </div>
            </section>

            {/* 2. Artwork Dropzones */}
            <section className="bo-card">
              <h2 className="bo-card-title">2. Brand Artwork (Auto-Framed)</h2>
              <p className="bo-card-sub">
                Drop any landscape hero photo — we automatically frame it to 1920×1080 WebP for both
                desktop and mobile.
              </p>

              <div className="bo-grid-2">
                <div className="bo-dropzone" onClick={() => bannerRef.current?.click()}>
                  <input
                    ref={bannerRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        setBanner(await normaliseBanner16x9(file));
                      } catch (err) {
                        setError((err as Error).message);
                      }
                    }}
                  />
                  <strong>
                    {banner ? `✓ Banner: ${banner.name}` : "Upload Hero Banner (16:9)"}
                  </strong>
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "rgba(244,245,240,0.6)" }}>
                    Any landscape JPG/PNG/WebP
                  </p>
                </div>

                <div className="bo-dropzone" onClick={() => logoRef.current?.click()}>
                  <input
                    ref={logoRef}
                    type="file"
                    accept="image/png,image/webp"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setLogo({
                        blob: file,
                        previewUrl: URL.createObjectURL(file),
                        name: file.name,
                      });
                    }}
                  />
                  <strong>{logo ? `✓ Logo: ${logo.name}` : "Upload Horizontal Logo (PNG)"}</strong>
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "rgba(244,245,240,0.6)" }}>
                    Transparent PNG for dark background
                  </p>
                </div>
              </div>

              <div
                className="bo-dropzone"
                style={{ marginTop: 12 }}
                onClick={() => markRef.current?.click()}
              >
                <input
                  ref={markRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setMark({
                      blob: file,
                      previewUrl: URL.createObjectURL(file),
                      name: file.name,
                    });
                  }}
                />
                <strong>
                  {mark ? `✓ Mark: ${mark.name}` : "Optional: Square Avatar / Brand Mark"}
                </strong>
              </div>
            </section>

            {/* 3. 4 Featured Products */}
            <section className="bo-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <div>
                  <h2 className="bo-card-title">3. Top 4 Featured Products (Max 4)</h2>
                  <p className="bo-card-sub" style={{ marginBottom: 0 }}>
                    Featured right on your TNGO Brand Page to drive clicks straight into{" "}
                    <strong>shop.tngo.tv</strong>.
                  </p>
                </div>
                {products.length < 4 && (
                  <button
                    type="button"
                    className="bo-btn bo-btn-sm"
                    onClick={() => setProducts([...products, { ...BLANK_PRODUCT }])}
                  >
                    + Add Product ({products.length}/4)
                  </button>
                )}
              </div>

              {products.map((prod, idx) => (
                <div className="bo-product-box" key={idx}>
                  <div className="bo-product-head">
                    <span>FEATURED PRODUCT #{idx + 1}</span>
                    {products.length > 1 && (
                      <button
                        type="button"
                        className="bo-btn bo-btn-sm"
                        onClick={() => setProducts(products.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="bo-grid-2">
                    <label className="bo-field">
                      <span className="bo-label">Product Name</span>
                      <input
                        className="bo-input"
                        placeholder="e.g. Gen 6 Carbon Suppressor"
                        value={prod.title}
                        onChange={(e) => {
                          const next = [...products];
                          next[idx] = { ...prod, title: e.target.value };
                          setProducts(next);
                        }}
                      />
                    </label>
                    <label className="bo-field">
                      <span className="bo-label">Retail Price (USD)</span>
                      <input
                        className="bo-input"
                        inputMode="decimal"
                        placeholder="899.00"
                        value={prod.price}
                        onChange={(e) => {
                          const next = [...products];
                          next[idx] = { ...prod, price: e.target.value };
                          setProducts(next);
                        }}
                      />
                    </label>
                  </div>
                  <div className="bo-grid-2">
                    <label className="bo-field">
                      <span className="bo-label">SKU / Part #</span>
                      <input
                        className="bo-input"
                        placeholder="SKU-001"
                        value={prod.sku}
                        onChange={(e) => {
                          const next = [...products];
                          next[idx] = { ...prod, sku: e.target.value };
                          setProducts(next);
                        }}
                      />
                    </label>
                    <label className="bo-field">
                      <span className="bo-label">Product URL (for reference)</span>
                      <input
                        className="bo-input"
                        placeholder="https://yourbrand.com/product"
                        value={prod.productUrl}
                        onChange={(e) => {
                          const next = [...products];
                          next[idx] = { ...prod, productUrl: e.target.value };
                          setProducts(next);
                        }}
                      />
                    </label>
                  </div>
                  <label className="bo-field">
                    <span className="bo-label">Short Description</span>
                    <input
                      className="bo-input"
                      placeholder="Key specs & why shooters love it"
                      value={prod.description}
                      onChange={(e) => {
                        const next = [...products];
                        next[idx] = { ...prod, description: e.target.value };
                        setProducts(next);
                      }}
                    />
                  </label>
                  <label
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}
                  >
                    <input
                      type="checkbox"
                      checked={prod.requiresFfl}
                      onChange={(e) => {
                        const next = [...products];
                        next[idx] = { ...prod, requiresFfl: e.target.checked };
                        setProducts(next);
                      }}
                    />
                    <span>Requires FFL Transfer</span>
                  </label>
                </div>
              ))}
            </section>

            <div>
              <button
                type="submit"
                className="bo-btn bo-btn-primary"
                style={{ width: "100%", minHeight: 50, fontSize: 15 }}
                disabled={busy}
              >
                {busy ? "Uploading Brand Pack to TNGO Cloud…" : "Send Brand Pack to TNGO →"}
              </button>
            </div>
          </div>

          {/* Live Brand Page Preview */}
          <aside className="bo-preview-rail">
            <div className="bo-card">
              <p className="bo-eyebrow">LIVE BRAND PAGE PREVIEW</p>
              <div className="bo-preview-banner">
                {banner ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={banner.previewUrl} alt="Banner preview" />
                ) : (
                  <span style={{ fontSize: 12, color: "rgba(244,245,240,0.45)" }}>
                    16:9 Unified Brand Banner
                  </span>
                )}
              </div>
              {logo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="bo-preview-logo" src={logo.previewUrl} alt="Logo preview" />
              ) : null}
              <h3 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 800 }}>
                {brandName || "Your Brand Name"}
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: "rgba(244,245,240,0.68)" }}>
                {tagline || "Your one-line brand positioning appears right under your logo."}
              </p>

              <div className="bo-preview-shop">
                {products.slice(0, 4).map((p, i) => (
                  <div className="bo-preview-item" key={i}>
                    <div style={{ fontWeight: 800 }}>{p.title || `Featured Gear #${i + 1}`}</div>
                    <div style={{ marginTop: 4, fontWeight: 700, color: "#4f5b00" }}>
                      {p.price ? `$${p.price.replace(/^\$/, "")}` : "$0.00"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
