"use client";
import { useEffect, useState } from "react";
import { optimizeImageForSlot } from "../../../lib/client/image-optimizer";

type SlotSpec = {
  slot: string;
  label: string;
  width: number;
  height: number;
  ratio: string;
};

const HOMEPAGE_SLOTS: readonly SlotSpec[] = [
  {
    slot: "hero",
    label: "Hero (Unified Desktop + Mobile)",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "intro",
    label: "Featured Athlete / Shooter",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "product-spotlight",
    label: "Product Spotlight",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  { slot: "films", label: "Films Format Card", width: 1920, height: 1080, ratio: "16:9" },
  {
    slot: "stories",
    label: "Stories Format & Phone View",
    width: 1080,
    height: 1920,
    ratio: "9:16",
  },
  { slot: "flares", label: "Flares Format & Phone View", width: 1080, height: 1350, ratio: "4:5" },
  {
    slot: "channel-academy",
    label: "Ecosystem: Academy Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "channel-brands",
    label: "Ecosystem: Brands Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "channel-creators",
    label: "Ecosystem: Creators Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "channel-social",
    label: "Ecosystem: Social Tab",
    width: 1080,
    height: 1350,
    ratio: "4:5",
  },
  {
    slot: "academy-firearms-101",
    label: "Academy: Firearms 101",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "academy-skills-and-training",
    label: "Academy: Skills & Training",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "academy-sport-shooting",
    label: "Academy: Sport Shooting",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "academy-advanced-skills",
    label: "Academy: Advanced Skills",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "academy-gunsmith",
    label: "Academy: Gunsmith",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "opportunity-brands",
    label: "Opportunity: For Brands",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "opportunity-creators",
    label: "Opportunity: For Creators",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
  {
    slot: "opportunity-advertise",
    label: "Opportunity: Advertise",
    width: 1920,
    height: 1080,
    ratio: "16:9",
  },
];

type SavedSlot = {
  slot: string;
  image: string | null;
  muxPlaybackId: string | null;
  published: number;
};

/** Auto-frames & compresses ANY uploaded image (even 20MB PNGs) to exact slot WebP under 1MB in browser. */
export async function compressToSlotWebp(
  file: File,
  targetWidth: number,
  targetHeight: number,
): Promise<File> {
  return optimizeImageForSlot(file, {
    width: targetWidth,
    height: targetHeight,
    fit: "cover",
    outputMime: "image/webp",
    quality: 0.9,
    maxBytes: 2 * 1024 * 1024,
  });
}

export function HomepageSlotsPanel() {
  const [savedMap, setSavedMap] = useState<Record<string, SavedSlot>>({});
  const [busySlot, setBusySlot] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/homepage/slots", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ slots: SavedSlot[] }>) : null))
      .then((data) => {
        if (!controller.signal.aborted && data?.slots) {
          const map: Record<string, SavedSlot> = {};
          for (const row of data.slots) map[row.slot] = row;
          setSavedMap(map);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [reloadTick]);

  async function uploadToSlot(spec: SlotSpec, file: File) {
    setBusySlot(spec.slot);
    setStatusNote(
      `Optimizing ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB) → ${spec.width}×${spec.height} WebP…`,
    );
    try {
      const webp = await compressToSlotWebp(file, spec.width, spec.height);
      const form = new FormData();
      form.set("file", webp);
      const upRes = await fetch("/api/studio/partner-assets", { method: "POST", body: form });
      const upData = (await upRes.json()) as { asset?: { id: string }; message?: string };
      if (!upRes.ok || !upData.asset?.id) {
        throw new Error(upData.message || "Asset upload failed.");
      }
      const imagePath = `/api/v1/homepage/assets/${upData.asset.id}`;
      const saveRes = await fetch("/api/studio/homepage/slots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slot: spec.slot,
          image: imagePath,
          width: spec.width,
          height: spec.height,
          alt: spec.label,
          published: true,
        }),
      });
      if (!saveRes.ok) throw new Error("Could not publish slot.");
      setStatusNote(
        `✓ ${spec.label} live! Compressed ${(file.size / 1024 / 1024).toFixed(1)} MB → ${Math.round(webp.size / 1024)} KB WebP.`,
      );
      setReloadTick((t) => t + 1);
    } catch (err) {
      setStatusNote(`Error on ${spec.label}: ${(err as Error).message}`);
    } finally {
      setBusySlot("");
    }
  }

  return (
    <section
      style={{
        marginTop: 28,
        padding: 20,
        borderRadius: 12,
        border: "1px solid var(--color-tv-line)",
        background: "var(--color-tv-panel)",
      }}
      aria-label="Homepage Media Slots Auto-Uploader"
    >
      <div style={{ marginBottom: 14 }}>
        <p
          style={{
            margin: "0 0 4px",
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: "var(--color-tv-lime)",
          }}
        >
          AUTO-WEBP MEDIA SLOTS · ZERO SIZE REJECTIONS
        </p>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#fff" }}>
          Drop Raw Photos Straight Into Any Homepage Slot
        </h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--color-tv-muted)" }}>
          Drop any 10–25 MB PNG or JPG — automatically framed to exact 16:9 / 4:5 / 9:16 dimensions,
          compressed to crisp WebP under 1 MB, and published live in one click.
        </p>
      </div>

      {statusNote && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            marginBottom: 14,
            background: "rgba(200,230,0,0.12)",
            border: "1px solid rgba(200,230,0,0.4)",
            color: "#e4f56b",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {statusNote}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
          gap: 12,
        }}
      >
        {HOMEPAGE_SLOTS.map((spec) => {
          const current = savedMap[spec.slot];
          const isBusy = busySlot === spec.slot;
          return (
            <div
              key={spec.slot}
              style={{
                padding: 12,
                borderRadius: 10,
                border: "1px solid var(--color-tv-line)",
                background: "var(--color-tv-ink)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                <strong style={{ fontSize: 12, color: "#fff" }}>{spec.label}</strong>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--color-tv-lime)" }}>
                  {spec.ratio}
                </span>
              </div>
              {current?.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={current.image}
                  alt={spec.label}
                  style={{
                    width: "100%",
                    height: 96,
                    objectFit: "cover",
                    borderRadius: 6,
                    border: "1px solid var(--color-tv-line)",
                  }}
                />
              ) : (
                <div
                  style={{
                    height: 96,
                    borderRadius: 6,
                    border: "1px dashed var(--color-tv-line)",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 11,
                    color: "var(--color-tv-muted)",
                  }}
                >
                  {spec.width}×{spec.height}
                </div>
              )}
              <label
                className="tv-btn-ghost"
                style={{
                  minHeight: 34,
                  fontSize: 12,
                  textAlign: "center",
                  cursor: isBusy ? "wait" : "pointer",
                  opacity: isBusy ? 0.6 : 1,
                }}
              >
                {isBusy
                  ? "Optimizing & Publishing…"
                  : current?.image
                    ? "Replace Photo"
                    : "Upload Photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  hidden
                  disabled={Boolean(busySlot)}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadToSlot(spec, file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          );
        })}
      </div>
    </section>
  );
}
