"use client";

import "./studio-tools.css";
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CHANNEL_ARTWORK_SPECS,
  channelArtworkTemplatePath,
  type ChannelArtworkSlot,
} from "../../lib/domain/channel-studio";
import "./appearance-tools.css";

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
  return (
    <span className="studioTag" data-state={good ? "good" : caution ? "caution" : undefined}>
      {status.replaceAll("_", " ")}
    </span>
  );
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

class ArtworkRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export default function ChannelAppearance({
  channelSlug,
  canEdit,
  isOwner,
  onAccessLost,
}: {
  channelSlug: string;
  canEdit: boolean;
  isOwner: boolean;
  onAccessLost?: () => void;
}) {
  const [specs, setSpecs] = useState<ArtworkSpec[]>(fallbackSpecs);
  const [artwork, setArtwork] = useState<ArtworkRecord[]>([]);
  const [altText, setAltText] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busySlot, setBusySlot] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const requestSequence = useRef(0);
  const mounted = useRef(true);
  const dirtySlots = useRef(new Set<string>());
  const [accessDenied, setAccessDenied] = useState(false);

  const failRequest = useCallback(
    (reason: unknown, fallback: string) => {
      if (
        reason instanceof ArtworkRequestError &&
        (reason.status === 401 || reason.status === 403)
      ) {
        requestSequence.current += 1;
        dirtySlots.current.clear();
        setArtwork([]);
        setAltText({});
        setSpecs(fallbackSpecs);
        setNotice("");
        setBusySlot("");
        setLoading(false);
        setAccessDenied(true);
        onAccessLost?.();
      }
      setError(reason instanceof Error ? reason.message : fallback);
    },
    [onAccessLost],
  );

  const load = useCallback(async () => {
    if (!channelSlug) return 0;
    const sequence = ++requestSequence.current;
    const current = () => mounted.current && sequence === requestSequence.current;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/artwork`,
        {
          cache: "no-store",
          headers: { accept: "application/json" },
        },
      );
      const payload = (await response.json().catch(() => ({}))) as ArtworkPayload;
      if (!response.ok)
        throw new ArtworkRequestError(
          payload.message || payload.error?.message || "Channel artwork could not be loaded.",
          response.status,
        );
      if (!current()) return 0;
      const records = Array.isArray(payload.artwork) ? payload.artwork : [];
      setArtwork(records);
      setAccessDenied(false);
      if (Array.isArray(payload.specs) && payload.specs.length) setSpecs(payload.specs);
      setAltText((previous) => ({
        ...Object.fromEntries(records.map((record) => [record.slot, record.altText || ""])),
        ...Object.fromEntries(
          Object.entries(previous).filter(([slot]) => dirtySlots.current.has(slot)),
        ),
      }));
      return sequence;
    } catch (reason) {
      if (current()) failRequest(reason, "Channel artwork could not be loaded.");
      return 0;
    } finally {
      if (current()) setLoading(false);
    }
  }, [channelSlug, failRequest]);

  useEffect(() => {
    mounted.current = true;
    // The loader owns its request lifecycle; cleanup invalidates all late reads and writes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => {
      mounted.current = false;
      requestSequence.current += 1;
    };
  }, [load]);
  const bySlot = useMemo(() => new Map(artwork.map((record) => [record.slot, record])), [artwork]);
  const requiredReady = specs.filter(
    (spec) => spec.required && bySlot.get(spec.slot)?.status === "approved",
  ).length;
  const requiredTotal = specs.filter((spec) => spec.required).length;

  const upload = async (spec: ArtworkSpec, event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || !canEdit || accessDenied || busySlot) return;
    const sequence = ++requestSequence.current;
    const current = () => mounted.current && sequence === requestSequence.current;
    const submittedDescription = altText[spec.slot] || "";
    setBusySlot(spec.slot);
    setError("");
    setNotice("");
    try {
      if (!spec.mimeTypes.includes(file.type))
        throw new Error(`${spec.title} must be ${spec.formatLabel}.`);
      if (file.size > spec.maxBytes)
        throw new Error(`${spec.title} must be no larger than ${readableBytes(spec.maxBytes)}.`);
      const dimensions = await readImageSize(file);
      if (dimensions.width !== spec.width || dimensions.height !== spec.height) {
        throw new Error(
          `${spec.title} must be exactly ${spec.width} × ${spec.height}px. This file is ${dimensions.width} × ${dimensions.height}px.`,
        );
      }

      if (!current()) return;
      const body = new FormData();
      body.set("slot", spec.slot);
      body.set("expectedVersion", String(bySlot.get(spec.slot)?.version ?? 0));
      body.set("file", file);
      const description = submittedDescription.trim();
      if (description) body.set("altText", description);
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/artwork`,
        {
          method: "POST",
          headers: { accept: "application/json" },
          body,
        },
      );
      const payload = (await response.json().catch(() => ({}))) as ArtworkUploadPayload;
      if (!response.ok || !payload.artwork)
        throw new ArtworkRequestError(
          payload.message || payload.error?.message || "The artwork could not be saved.",
          response.status,
        );
      if (!current()) return;
      setArtwork((current) => [
        ...current.filter((record) => record.slot !== payload.artwork?.slot),
        payload.artwork as ArtworkRecord,
      ]);
      setAltText((previous) => {
        if ((previous[spec.slot] || "") !== submittedDescription) return previous;
        dirtySlots.current.delete(spec.slot);
        return { ...previous, [spec.slot]: payload.artwork?.altText || submittedDescription };
      });
      setNotice(`${spec.title} was archived privately for channel review.`);
    } catch (reason) {
      if (current()) failRequest(reason, "The artwork could not be saved.");
    } finally {
      input.value = "";
      if (current()) setBusySlot("");
    }
  };

  const review = async (record: ArtworkRecord, status: "approved" | "hidden") => {
    if (!isOwner || accessDenied || busySlot) return;
    const sequence = ++requestSequence.current;
    const current = () => mounted.current && sequence === requestSequence.current;
    setBusySlot(`review:${record.slot}`);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/artwork/${encodeURIComponent(record.slot)}`,
        {
          method: "PATCH",
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify({ status, expectedVersion: record.version }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as ArtworkUploadPayload;
      if (!response.ok)
        throw new ArtworkRequestError(
          payload.message || payload.error?.message || "The artwork review could not be recorded.",
          response.status,
        );
      if (!current()) return;
      setBusySlot("");
      const loaded = await load();
      if (loaded && mounted.current && loaded === requestSequence.current) {
        setNotice(
          status === "approved"
            ? "The exact artwork version was approved. Publication remains separate."
            : "The artwork was hidden from channel use.",
        );
      }
    } catch (reason) {
      if (current()) failRequest(reason, "The artwork review could not be recorded.");
    } finally {
      if (current()) setBusySlot("");
    }
  };

  return (
    <section className="bsArtwork" aria-labelledby="channel-artwork-heading">
      <div className="studioActions">
        <h2 id="channel-artwork-heading">
          Channel artwork ·{" "}
          {loading ? "checking…" : `${requiredReady}/${requiredTotal} required ready`}
        </h2>
        <button
          className="isQuiet"
          type="button"
          disabled={loading || Boolean(busySlot)}
          onClick={() => void load()}
        >
          Refresh artwork
        </button>
      </div>
      <div className="bsArtworkIntro">
        <p>
          Use these exact canvases once. TNGO keeps the interface, verified badge and play icon
          separate from supplied artwork.
        </p>
        <a href="/brand-channel-guide">Channel setup guide and specifications</a>
        <a href={channelArtworkTemplatePath("channel_hero")} download>
          Download safe-zone template
        </a>
      </div>
      {error && (
        <div role="alert">
          <b>{error.includes("must be exactly") ? "Wrong shape rejected" : "Artwork"}</b>
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status">
          <b>Saved</b>
          <span>{notice}</span>
        </div>
      )}
      <div className="bsArtworkGrid">
        {specs.map((spec) => {
          const record = bySlot.get(spec.slot);
          const preview = safePreviewUrl(record?.previewUrl);
          const isLogo = spec.slot.startsWith("logo_") || spec.slot === "compact_mark";
          return (
            <article className="bsArtworkCard" key={spec.slot}>
              <div data-logo-preview={isLogo ? spec.slot : undefined}>
                <div
                  className={`bsArtworkPreview ${isLogo ? "isLogo" : ""} ${spec.slot === "logo_on_light" ? "isLight" : ""}`}
                >
                  {preview ? (
                    <img src={preview} alt={record?.altText || `${spec.title} preview`} />
                  ) : (
                    <span>
                      {spec.width} × {spec.height}
                    </span>
                  )}
                  {!isLogo && (
                    <i>{record ? "Supplied" : spec.required ? "Required" : "Optional"}</i>
                  )}
                </div>
                {isLogo && (
                  <span className="studioTag">
                    {record ? "Supplied" : spec.required ? "Required" : "Optional"}
                  </span>
                )}
              </div>
              <div className="bsArtworkCopy">
                <div>
                  <h3>{spec.title}</h3>
                  {record && <ArtworkStatus status={record.status || "submitted"} />}
                </div>
                <p>{spec.description}</p>
                <dl>
                  <div>
                    <dt>Canvas</dt>
                    <dd>
                      {spec.width} × {spec.height}px
                    </dd>
                  </div>
                  <div>
                    <dt>Safe area</dt>
                    <dd>
                      {spec.safeWidth} × {spec.safeHeight}px
                    </dd>
                  </div>
                  <div>
                    <dt>File</dt>
                    <dd>
                      {spec.formatLabel} · ≤ {readableBytes(spec.maxBytes)}
                    </dd>
                  </div>
                </dl>
                {record?.filename && <small>{record.filename}</small>}
                {isOwner && !accessDenied && record && (
                  <div className="bsArtworkReview">
                    <button
                      type="button"
                      disabled={Boolean(busySlot) || record.status === "approved"}
                      onClick={() => void review(record, "approved")}
                    >
                      {busySlot === `review:${record.slot}`
                        ? "Recording…"
                        : "Approve exact artwork"}
                    </button>
                    <button
                      className="isQuiet"
                      type="button"
                      disabled={Boolean(busySlot) || record.status === "hidden"}
                      onClick={() => void review(record, "hidden")}
                    >
                      Hide
                    </button>
                  </div>
                )}
                {canEdit && !accessDenied ? (
                  <>
                    <label>
                      Accessible description
                      <input
                        value={altText[spec.slot] || ""}
                        onChange={(event) => {
                          dirtySlots.current.add(spec.slot);
                          setAltText((current) => ({
                            ...current,
                            [spec.slot]: event.target.value,
                          }));
                        }}
                        maxLength={240}
                        placeholder={isLogo ? "Official channel logo" : "Describe the photograph"}
                      />
                    </label>
                    <label className="bsArtworkUpload">
                      <input
                        type="file"
                        accept={spec.mimeTypes.join(",")}
                        disabled={Boolean(busySlot)}
                        onChange={(event) => void upload(spec, event)}
                      />
                      <span>
                        {busySlot === spec.slot
                          ? "Validating and saving…"
                          : record
                            ? "Replace exact artwork"
                            : "Choose exact artwork"}
                      </span>
                    </label>
                  </>
                ) : (
                  <p>Viewer access can inspect this artwork but cannot replace it.</p>
                )}
                <a
                  className="bsTemplateLink"
                  href={
                    spec.templateUrl || channelArtworkTemplatePath(spec.slot as ChannelArtworkSlot)
                  }
                  download
                >
                  Safe-zone template
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
