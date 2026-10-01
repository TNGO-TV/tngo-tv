"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  CHANNEL_ARTWORK_SPECS,
  channelArtworkTemplatePath,
  type ChannelArtworkSlot,
} from "../../lib/domain/channel-studio";

type ArtworkSpec = {
  slot: string;
  title: string;
  description: string;
  width: number;
  height: number;
  safeWidth: number;
  safeHeight: number;
  required: boolean;
  mimeTypes: readonly string[];
  formatLabel: string;
  maxBytes: number;
  templateUrl?: string;
};

type ArtworkRecord = {
  id: string;
  slot: string;
  width: number;
  height: number;
  altText?: string | null;
  status: string;
  version: number;
  filename?: string | null;
  mimeType?: string | null;
  byteSize?: number | null;
  updatedAt?: string | null;
  previewUrl?: string | null;
};

type ArtworkPayload = {
  specs?: ArtworkSpec[];
  artwork?: ArtworkRecord[];
  message?: string;
  error?: { message?: string };
};

type ArtworkUploadPayload = {
  artwork?: ArtworkRecord;
  replayed?: boolean;
  message?: string;
  error?: { message?: string };
};

const fallbackSpecs: ArtworkSpec[] = CHANNEL_ARTWORK_SPECS.map((spec) => ({
  ...spec,
  templateUrl: channelArtworkTemplatePath(spec.slot as ChannelArtworkSlot),
}));

function readableBytes(value: number) {
  if (value >= 1024 * 1024) return `${Math.round(value / (1024 * 1024))} MiB`;
  return `${Math.max(1, Math.round(value / 1024))} KiB`;
}

function safePreviewUrl(value: string | null | undefined) {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function ArtworkStatus({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const good = ["ready", "approved", "active", "verified"].includes(normalized);
  const caution = ["pending_review", "submitted", "draft"].includes(normalized);
  return <span className={`bsStatus ${good ? "isGood" : caution ? "isCaution" : ""}`}>{status.replaceAll("_", " ")}</span>;
}

function readImageSize(file: File) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The selected artwork could not be read as an image."));
    };
    image.src = url;
  });
}

export default function ChannelAppearance({ channelSlug, canEdit, isOwner }: { channelSlug: string; canEdit: boolean; isOwner: boolean }) {
  const [specs, setSpecs] = useState<ArtworkSpec[]>(fallbackSpecs);
  const [artwork, setArtwork] = useState<ArtworkRecord[]>([]);
  const [altText, setAltText] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busySlot, setBusySlot] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!channelSlug) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/artwork`, {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload = (await response.json()) as ArtworkPayload;
      if (!response.ok) throw new Error(payload.message || payload.error?.message || "Channel artwork could not be loaded.");
      const records = Array.isArray(payload.artwork) ? payload.artwork : [];
      setArtwork(records);
      if (Array.isArray(payload.specs) && payload.specs.length) setSpecs(payload.specs);
      setAltText(Object.fromEntries(records.map((record) => [record.slot, record.altText || ""])));
    } catch (reason) {
      setArtwork([]);
      setError(reason instanceof Error ? reason.message : "Channel artwork could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [channelSlug]);

  useEffect(() => {
    // The loader owns its request lifecycle and updates after the channel route changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const bySlot = useMemo(() => new Map(artwork.map((record) => [record.slot, record])), [artwork]);
  const requiredReady = specs.filter((spec) => spec.required && bySlot.get(spec.slot)?.status === "approved").length;
  const requiredTotal = specs.filter((spec) => spec.required).length;

  const upload = async (spec: ArtworkSpec, event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || !canEdit) return;
    setBusySlot(spec.slot);
    setError("");
    setNotice("");
    try {
      if (!spec.mimeTypes.includes(file.type)) throw new Error(`${spec.title} must be ${spec.formatLabel}.`);
      if (file.size > spec.maxBytes) throw new Error(`${spec.title} must be no larger than ${readableBytes(spec.maxBytes)}.`);
      const dimensions = await readImageSize(file);
      if (dimensions.width !== spec.width || dimensions.height !== spec.height) {
        throw new Error(`${spec.title} must be exactly ${spec.width} × ${spec.height}px. This file is ${dimensions.width} × ${dimensions.height}px.`);
      }

      const body = new FormData();
      body.set("slot", spec.slot);
      body.set("file", file);
      const description = altText[spec.slot]?.trim();
      if (description) body.set("altText", description);
      const response = await fetch(`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/artwork`, {
        method: "POST",
        headers: { accept: "application/json" },
        body,
      });
      const payload = (await response.json()) as ArtworkUploadPayload;
      if (!response.ok || !payload.artwork) throw new Error(payload.message || payload.error?.message || "The artwork could not be saved.");
      setArtwork((current) => [...current.filter((record) => record.slot !== payload.artwork?.slot), payload.artwork as ArtworkRecord]);
      setNotice(`${spec.title} was archived privately for channel review.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The artwork could not be saved.");
    } finally {
      input.value = "";
      setBusySlot("");
    }
  };

  const review = async (record: ArtworkRecord, status: "approved" | "hidden") => {
    setBusySlot(`review:${record.slot}`);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/artwork/${encodeURIComponent(record.slot)}`, {
        method: "PATCH",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ status, expectedVersion: record.version }),
      });
      const payload = (await response.json()) as ArtworkUploadPayload;
      if (!response.ok) throw new Error(payload.message || payload.error?.message || "The artwork review could not be recorded.");
      await load();
      setNotice(status === "approved" ? "The exact artwork version was approved. Publication remains separate." : "The artwork was hidden from channel use.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The artwork review could not be recorded.");
    } finally {
      setBusySlot("");
    }
  };

  return (
    <section className="bsPanel bsArtwork" aria-labelledby="channel-artwork-heading">
      <div className="bsPanelHead">
        <div><p>STANDARD CHANNEL KIT</p><h2 id="channel-artwork-heading">Artwork that fits everywhere.</h2></div>
        <button type="button" disabled={loading || Boolean(busySlot)} onClick={() => void load()}>Refresh artwork</button>
        <span>{loading ? "Checking…" : `${requiredReady}/${requiredTotal} required ready`}</span>
      </div>
      <div className="bsArtworkIntro">
        <p>Use these exact canvases once. TNGO keeps the interface, verified badge and play icon separate from supplied artwork.</p>
        <a href="/brand-channel-guide">Channel setup guide and specifications</a>
        <a href={channelArtworkTemplatePath("channel_hero")} download>Download safe-zone template</a>
      </div>
      {error && <div className="bsAlert isError" role="alert"><b>Artwork</b><span>{error}</span></div>}
      {notice && <div className="bsAlert isSuccess" role="status"><b>Saved</b><span>{notice}</span></div>}
      <div className="bsArtworkGrid">
        {specs.map((spec) => {
          const record = bySlot.get(spec.slot);
          const preview = safePreviewUrl(record?.previewUrl);
          const isLogo = spec.slot.startsWith("logo_") || spec.slot === "compact_mark";
          return (
            <article className="bsArtworkCard" key={spec.slot}>
              <div className={`bsArtworkPreview ${isLogo ? "isLogo" : ""} ${spec.slot === "logo_on_light" ? "isLight" : ""}`}>
                {preview ? <img src={preview} alt={record?.altText || `${spec.title} preview`} /> : <span>{spec.width} × {spec.height}</span>}
                <i>{record ? "Supplied" : spec.required ? "Required" : "Optional"}</i>
              </div>
              <div className="bsArtworkCopy">
                <div><h3>{spec.title}</h3>{record && <ArtworkStatus status={record.status || "submitted"} />}</div>
                <p>{spec.description}</p>
                <dl>
                  <div><dt>Canvas</dt><dd>{spec.width} × {spec.height}px</dd></div>
                  <div><dt>Safe area</dt><dd>{spec.safeWidth} × {spec.safeHeight}px</dd></div>
                  <div><dt>File</dt><dd>{spec.formatLabel} · ≤ {readableBytes(spec.maxBytes)}</dd></div>
                </dl>
                {record?.filename && <small>{record.filename}</small>}
                {isOwner && record && <div className="bsArtworkReview"><button type="button" disabled={Boolean(busySlot) || record.status === "approved"} onClick={() => void review(record, "approved")}>{busySlot === `review:${record.slot}` ? "Recording…" : "Approve exact artwork"}</button><button className="isQuiet" type="button" disabled={Boolean(busySlot) || record.status === "hidden"} onClick={() => void review(record, "hidden")}>Hide</button></div>}
                {canEdit ? (
                  <>
                    <label>Accessible description<input value={altText[spec.slot] || ""} onChange={(event) => setAltText((current) => ({ ...current, [spec.slot]: event.target.value }))} maxLength={240} placeholder={isLogo ? "Official channel logo" : "Describe the photograph"} /></label>
                    <label className="bsArtworkUpload"><input type="file" accept={spec.mimeTypes.join(",")} disabled={Boolean(busySlot)} onChange={(event) => void upload(spec, event)} /><span>{busySlot === spec.slot ? "Validating and saving…" : record ? "Replace exact artwork" : "Choose exact artwork"}</span></label>
                  </>
                ) : <p className="bsFootnote">Viewer access can inspect this artwork but cannot replace it.</p>}
                <a className="bsTemplateLink" href={spec.templateUrl || channelArtworkTemplatePath(spec.slot as ChannelArtworkSlot)} download>Safe-zone template</a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
