"use client";
import { OutboundLink } from "../../outbound-link";
import { useEffect, useState } from "react";
import type { BrandOnboardingPackView } from "../../../lib/server/brand-onboarding-packs";
import { shopMoney } from "../../../lib/domain/shop-money";

export function BrandPacksClient() {
  const [packs, setPacks] = useState<BrandOnboardingPackView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/brand-packs", { cache: "no-store", signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Could not load brand packs.");
        return res.json() as Promise<{ packs: BrandOnboardingPackView[] }>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setPacks(data.packs ?? []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError((err as Error).message);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [reloadVersion]);

  function copyShareLink() {
    const url = `${window.location.origin}/brands/onboarding`;
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  }

  function downloadPackJson(pack: BrandOnboardingPackView) {
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tngo-brand-pack-${pack.slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function publishPack(pack: BrandOnboardingPackView, publishProducts: boolean) {
    setBusyId(pack.id);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/studio/brand-packs/${encodeURIComponent(pack.id)}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publishProducts }),
      });
      if (!res.ok) throw new Error("Publish failed. Retry.");
      const data = (await res.json()) as {
        brandName: string;
        productsCreated: number;
        productsUpdated: number;
      };
      setMessage(
        `${data.brandName} launched: ${data.productsCreated} featured products created, ${data.productsUpdated} updated (${publishProducts ? "published live" : "saved as draft"} in TNGO Store).`,
      );
      setReloadVersion((v) => v + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <main
      id="main-content"
      className="tv-surface tv-surface-light"
      style={{ padding: "24px 20px 64px" }}
    >
      <div className="tv-container">
        <header
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 16,
            paddingBottom: 20,
            borderBottom: "1px solid var(--color-tv-line)",
            marginBottom: 24,
          }}
        >
          <div>
            <p
              style={{
                margin: "0 0 6px",
                fontSize: "var(--text-xs)",
                fontWeight: 800,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "#111315",
              }}
            >
              OPERATIONS · 3-MINUTE CLOUD LAUNCHPAD
            </p>
            <h1 className="tv-h1" style={{ margin: 0 }}>
              Brand Onboarding Packs
            </h1>
            <p style={{ margin: "6px 0 0", color: "var(--color-tv-muted)", fontSize: 14 }}>
              Send the 5-minute onboarding link to any brand, download their cloud assets, and seed
              their 4 featured store products in one click.
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="tv-btn-lime" onClick={copyShareLink}>
              {copied ? "✓ Link Copied!" : "Copy Shareable Form Link"}
            </button>
            <a
              href="/brands/onboarding"
              target="_blank"
              rel="noopener noreferrer"
              className="tv-btn-ghost"
            >
              Open Form ↗
            </a>
          </div>
        </header>

        {message && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 10,
              marginBottom: 16,
              background: "#f6f7f8",
              border: "1px solid #333333",
              color: "#111315",
              fontSize: "var(--text-xs)",
              fontWeight: 600,
            }}
          >
            {message}
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              padding: "12px 16px",
              borderRadius: 10,
              marginBottom: 16,
              background: "#fef2f2",
              border: "1px solid rgba(239,68,68,0.45)",
              color: "#991b1b",
              fontSize: "var(--text-xs)",
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <p style={{ color: "var(--color-tv-muted)" }}>Loading submitted brand packs…</p>
        ) : packs.length === 0 ? (
          <div className="tv-panel" style={{ textAlign: "center", padding: "40px 20px" }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>No brand packs submitted yet</h2>
            <p style={{ margin: "0 0 18px", color: "var(--color-tv-muted)", fontSize: 14 }}>
              Click &ldquo;Copy Shareable Form Link&rdquo; above and send it to a brand — as soon as
              they hit submit, their banner, logo, story, and 4 featured products appear right here.
            </p>
            <button type="button" className="tv-btn-lime" onClick={copyShareLink}>
              Copy https://tngo.tv/brands/onboarding
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 18 }}>
            {packs.map((pack) => (
              <article key={pack.id} className="tv-panel" style={{ padding: 20 }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: 14,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <span
                      style={{
                        display: "inline-block",
                        fontSize: "var(--text-xs)",
                        fontWeight: 800,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                        padding: "3px 9px",
                        borderRadius: 999,
                        background:
                          pack.status === "published" ? "#f6f7f8" : "rgba(255,255,255,0.1)",
                        color: pack.status === "published" ? "#111315" : "#333333",
                        marginBottom: 6,
                      }}
                    >
                      {pack.status}
                    </span>
                    <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>{pack.brandName}</h2>
                    {pack.tagline && (
                      <p
                        style={{ margin: "4px 0 0", color: "var(--color-tv-muted)", fontSize: 14 }}
                      >
                        {pack.tagline}
                      </p>
                    )}
                    <p
                      style={{
                        margin: "6px 0 0",
                        fontSize: "var(--text-xs)",
                        color: "var(--color-tv-muted)",
                      }}
                    >
                      Contact: {pack.contactName ? `${pack.contactName} · ` : ""}
                      {pack.contactEmail}
                      {pack.websiteUrl ? ` · ${pack.websiteUrl}` : ""}
                    </p>
                  </div>

                  <div
                    style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}
                  >
                    <button
                      type="button"
                      className="tv-btn-ghost"
                      onClick={() => downloadPackJson(pack)}
                    >
                      Download JSON
                    </button>
                    {pack.bannerUrl && (
                      <a href={`${pack.bannerUrl}?download=1`} className="tv-btn-ghost">
                        Download Banner
                      </a>
                    )}
                    {pack.logoUrl && (
                      <a href={`${pack.logoUrl}?download=1`} className="tv-btn-ghost">
                        Download Logo
                      </a>
                    )}
                    <button
                      type="button"
                      className="tv-btn-ghost"
                      disabled={busyId === pack.id}
                      onClick={() => void publishPack(pack, false)}
                    >
                      Seed 4 Products (Draft)
                    </button>
                    <button
                      type="button"
                      className="tv-btn-lime"
                      disabled={busyId === pack.id}
                      onClick={() => void publishPack(pack, true)}
                    >
                      {busyId === pack.id ? "Publishing…" : "Launch 4 Products Live →"}
                    </button>
                  </div>
                </div>

                {(pack.bannerUrl || pack.logoUrl) && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 320px) minmax(0, 1fr)",
                      gap: 16,
                      marginBottom: 14,
                      alignItems: "center",
                    }}
                  >
                    {pack.bannerUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={pack.bannerUrl}
                        alt={`${pack.brandName} banner`}
                        style={{
                          width: "100%",
                          aspectRatio: "16 / 9",
                          objectFit: "cover",
                          borderRadius: 8,
                          border: "1px solid var(--color-tv-line)",
                        }}
                      />
                    ) : null}
                    <div>
                      {pack.logoUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={pack.logoUrl}
                          alt={`${pack.brandName} logo`}
                          style={{
                            height: 44,
                            maxWidth: 200,
                            objectFit: "contain",
                            marginBottom: 8,
                          }}
                        />
                      ) : null}
                      {pack.about && (
                        <p
                          style={{
                            margin: 0,
                            fontSize: "var(--text-xs)",
                            color: "var(--color-tv-muted)",
                          }}
                        >
                          {pack.about.slice(0, 280)}
                          {pack.about.length > 280 ? "…" : ""}
                        </p>
                      )}
                      {pack.featuredVideoUrl && (
                        <p style={{ margin: "8px 0 0", fontSize: "var(--text-xs)" }}>
                          Film link:{" "}
                          <OutboundLink
                            section="brand_studio"
                            href={pack.featuredVideoUrl}
                            target="_blank"

                            style={{ color: "#111315" }}
                          >
                            {pack.featuredVideoUrl}
                          </OutboundLink>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {pack.featuredProducts.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {pack.featuredProducts.map((prod, i) => (
                      <div
                        key={i}
                        style={{
                          padding: 12,
                          borderRadius: 8,
                          background: "#f6f7f8",
                          border: "1px solid var(--color-tv-line)",
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "var(--text-xs)" }}>
                          {prod.title}
                        </div>
                        <div style={{ fontSize: "var(--text-xs)", color: "#111315", marginTop: 4 }}>
                          {shopMoney(prod.priceMinor)}
                          {prod.sku ? ` · ${prod.sku}` : ""}
                          {prod.requiresFfl ? " · FFL" : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
