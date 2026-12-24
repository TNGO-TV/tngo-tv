"use client";
import { useEffect, useState } from "react";
import { optimizeImageForSlot } from "../../../lib/client/image-optimizer";

type SlotSpec = {
  slot: string;
  label: string;
  width: number;
  height: number;
  ratio: string;
  acceptsVideo?: boolean;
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
  {
    slot: "live-broadcast-trailer",
    label: "Live Broadcasts Trailer (Homepage & Shooting Sports)",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
  },
  {
    slot: "live-shopping-explainer",
    label: "Live Shopping — Zin.Zan Explainer Video",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
  },
  {
    slot: "films",
    label: "Films Format Card",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
  },
  {
    slot: "stories",
    label: "Stories Format & Phone View",
    width: 1080,
    height: 1920,
    ratio: "9:16",
    acceptsVideo: true,
  },
  { slot: "flares", label: "Flares Format & Phone View", width: 1080, height: 1350, ratio: "4:5" },
  {
    slot: "channel-academy",
    label: "Ecosystem: Academy Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
  },
  {
    slot: "channel-brands",
    label: "Ecosystem: Brands Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
  },
  {
    slot: "channel-creators",
    label: "Ecosystem: Creators Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
  },
  {
    slot: "channel-social",
    label: "Ecosystem: Social + TV Interaction Tab",
    width: 1920,
    height: 1080,
    ratio: "16:9",
    acceptsVideo: true,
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

/** Auto-scales & compresses ANY uploaded image to exact slot WebP under 2MB in browser with zero cropping. */
export async function compressToSlotWebp(
  file: File,
  targetWidth: number,
  targetHeight: number,
): Promise<File> {
  return optimizeImageForSlot(file, {
    width: targetWidth,
    height: targetHeight,
    fit: "contain",
    outputMime: "image/webp",
    quality: 0.9,
    maxBytes: 2 * 1024 * 1024,
  });
}

export function HomepageSlotsPanel() {
  const [savedMap, setSavedMap] = useState<Record<string, SavedSlot>>({});
  const [videoDrafts, setVideoDrafts] = useState<Record<string, string>>({});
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

  async function saveVideoToSlot(spec: SlotSpec) {
    const raw = (videoDrafts[spec.slot] ?? "").trim();
    if (!raw) return;
    setBusySlot(spec.slot);
    setStatusNote(`Publishing video to ${spec.label}…`);
    try {
      const isUrl = raw.startsWith("/") || raw.startsWith("https://");
      const saveRes = await fetch("/api/studio/homepage/slots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slot: spec.slot,
          image: isUrl ? raw : undefined,
          muxPlaybackId: isUrl ? undefined : raw,
          width: spec.width,
          height: spec.height,
          alt: spec.label,
          published: true,
        }),
      });
      if (!saveRes.ok) throw new Error("Could not publish video to slot.");
      setStatusNote(`✓ ${spec.label} video is now live!`);
      setVideoDrafts((prev) => ({ ...prev, [spec.slot]: "" }));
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
            fontSize: "var(--text-xs)",
            fontWeight: 800,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: "#111315",
          }}
        >
          AUTO-WEBP &amp; VIDEO SLOTS · ZERO CROPPING
        </p>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#333333" }}>
          Publish Photos or Videos Straight Into Any Homepage Slot
        </h2>
        <p
          style={{ margin: "4px 0 0", fontSize: "var(--text-xs)", color: "var(--color-tv-muted)" }}
        >
          Upload photos (scaled proportionally with zero cropping) or paste a direct MP4 URL / Mux
          Playback ID into any video slot — live in one click.
        </p>
      </div>

      {statusNote && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            marginBottom: 14,
            background: "#f6f7f8",
            border: "1px solid #333333",
            color: "#111315",
            fontSize: "var(--text-xs)",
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
          const isVideoImage = Boolean(
            current?.image && /\.(?:mp4|webm|m4v)(?:\?.*)?$/i.test(current.image),
          );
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
                <strong style={{ fontSize: "var(--text-xs)", color: "#333333" }}>
                  {spec.label}
                </strong>
                <span style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "#111315" }}>
                  {spec.ratio}
                </span>
              </div>
              {current?.image && isVideoImage ? (
                <video
                  src={current.image}
                  muted
                  playsInline
                  preload="metadata"
                  style={{
                    width: "100%",
                    height: 96,
                    objectFit: "contain",
                    background: "#f6f7f8",
                    borderRadius: 6,
                    border: "1px solid var(--color-tv-line)",
                  }}
                />
              ) : current?.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={current.image}
                  alt={spec.label}
                  style={{
                    width: "100%",
                    height: 96,
                    objectFit: "contain",
                    background: "#f6f7f8",
                    borderRadius: 6,
                    border: "1px solid var(--color-tv-line)",
                  }}
                />
              ) : current?.muxPlaybackId ? (
                <div
                  style={{
                    height: 96,
                    borderRadius: 6,
                    border: "1px solid #333333",
                    background: "#f6f7f8",
                    display: "grid",
                    placeItems: "center",
                    fontSize: "var(--text-xs)",
                    fontWeight: 700,
                    color: "#111315",
                    padding: "0 8px",
                    textAlign: "center",
                  }}
                >
                  Mux Video Active
                </div>
              ) : (
                <div
                  style={{
                    height: 96,
                    borderRadius: 6,
                    border: "1px dashed var(--color-tv-line)",
                    display: "grid",
                    placeItems: "center",
                    fontSize: "var(--text-xs)",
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
                  fontSize: "var(--text-xs)",
                  textAlign: "center",
                  cursor: isBusy ? "wait" : "pointer",
                  opacity: isBusy ? 0.6 : 1,
                }}
              >
                {isBusy
                  ? "Optimizing & Publishing…"
                  : current?.image && !isVideoImage
                    ? "Replace Photo"
                    : spec.acceptsVideo
                      ? "Upload Poster Photo"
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
              {spec.acceptsVideo ? (
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="text"
                    placeholder="MP4 URL or Mux ID"
                    value={videoDrafts[spec.slot] ?? ""}
                    onChange={(e) =>
                      setVideoDrafts((prev) => ({ ...prev, [spec.slot]: e.target.value }))
                    }
                    disabled={Boolean(busySlot)}
                    aria-label={`Video URL or Mux ID for ${spec.label}`}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "6px 8px",
                      fontSize: "var(--text-xs)",
                      borderRadius: 6,
                      border: "1px solid var(--color-tv-line)",
                      background: "#f6f7f8",
                      color: "#333333",
                    }}
                  />
                  <button
                    type="button"
                    className="tv-btn-lime"
                    disabled={Boolean(busySlot) || !(videoDrafts[spec.slot] ?? "").trim()}
                    onClick={() => void saveVideoToSlot(spec)}
                    style={{ minHeight: 30, padding: "0 10px", fontSize: "var(--text-xs)" }}
                  >
                    Set Video
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
