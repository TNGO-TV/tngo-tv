"use client";

import { useState } from "react";
import { BRAND_VIDEO_CATEGORIES, brandVideoCategory } from "../../lib/domain/brand-video-library";
import { FreePreviewToggle } from "./free-preview-toggle";
import "./content-tools.css";

export function BrandVideoCategoryEditor({
  channelSlug,
  mediaId,
  category,
  videoFormat,
  shortFormEligible,
  shortFormSelectionReady,
  refreshMuxUploads,
  version,
  showOnChannel,
  canFeature,
  canEdit,
  onSaved,
}: {
  channelSlug: string;
  mediaId: string;
  category?: string;
  videoFormat?: "standard" | "short_form";
  shortFormEligible?: boolean;
  shortFormSelectionReady?: boolean;
  refreshMuxUploads?: boolean;
  version?: number;
  showOnChannel?: boolean | number;
  canFeature: boolean;
  canEdit: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const [value, setValue] = useState(brandVideoCategory(category));
  const [format, setFormat] = useState(videoFormat ?? "standard");
  const [eligible, setEligible] = useState(Boolean(shortFormEligible));
  const [selected, setSelected] = useState(Boolean(showOnChannel));
  const [savedVersion, setSavedVersion] = useState(version ?? 0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/official-media/${encodeURIComponent(mediaId)}/library`;
  const [standardReady, setStandardReady] = useState(canFeature);
  const [shortReady, setShortReady] = useState(Boolean(shortFormSelectionReady));
  const selectionReady = format === "short_form" ? shortReady : standardReady;
  async function refresh() {
    setBusy(true);
    try {
      if (refreshMuxUploads && canEdit) {
        const refreshed = await fetch(
          `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/mux-uploads`,
          { cache: "no-store", headers: { accept: "application/json" } },
        );
        if (!refreshed.ok)
          throw new Error("Processing details could not be refreshed. Try again shortly.");
      }
      const response = await fetch(endpoint, { cache: "no-store" });
      const payload = (await response.json()) as {
        videoDetails?: {
          version: number;
          category: string;
          showOnChannel: boolean;
          selectionReady: boolean;
          standardSelectionReady?: boolean;
          shortFormSelectionReady?: boolean;
          shortFormEligible?: boolean;
          videoFormat?: string;
        };
        message?: string;
        error?: string;
      };
      if (!response.ok || !payload.videoDetails)
        throw new Error(payload.message || "Could not refresh. Try again.");
      const saved = payload.videoDetails;
      setEligible(Boolean(saved.shortFormEligible));
      setSavedVersion(saved.version);
      setStandardReady(saved.standardSelectionReady ?? saved.selectionReady);
      setShortReady(Boolean(saved.shortFormSelectionReady));
      setConflict(false);
      setMessage(
        `Refreshed. Saved format: ${saved.videoFormat === "short_form" ? "Short-form video" : "Standard video"}. Saved type: ${BRAND_VIDEO_CATEGORIES.find((item) => item.value === saved.category)?.label ?? "General videos"}; ${saved.showOnChannel ? "shown on channel" : "library only"}. Your choices are retained; review them before saving.`,
      );
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not refresh. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy || !canEdit || conflict) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category: value,
          videoFormat: format,
          showOnChannel: selected,
          expectedVersion: savedVersion,
        }),
      });
      const payload = (await response.json()) as {
        videoDetails?: { version: number };
        message?: string;
        error?: string;
      };
      if (!response.ok || !payload.videoDetails) {
        if (payload.error === "VIDEO_VERSION_CONFLICT") setConflict(true);
        if (payload.error === "VIDEO_SELECTION_NOT_READY") {
          if (format === "short_form") setShortReady(false);
          else setStandardReady(false);
        }
        throw new Error(
          payload.error === "VIDEO_VERSION_CONFLICT"
            ? "This video or its section changed. Refresh its details before saving again."
            : payload.message || "The video settings could not be saved.",
        );
      }
      setSavedVersion(payload.videoDetails.version);
      setMessage("Video settings saved. Publication status is unchanged.");
      await Promise.resolve(onSaved()).catch(() =>
        setMessage("Video settings saved. Refresh the channel to see the latest selections."),
      );
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The video type could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="bsVideoCategory">
      <label>
        Video format
        <select
          value={format}
          disabled={!canEdit || busy || conflict}
          onChange={(event) => setFormat(event.target.value as "standard" | "short_form")}
        >
          <option value="standard">Standard video</option>
          <option value="short_form" disabled={!eligible && format !== "short_form"}>
            Short-form video · 9:16
          </option>
        </select>
      </label>
      {!eligible && (
        <p>
          Short-form requires a processed 9:16 video, up to 3 minutes. After processing, refresh its
          details to check eligibility.
        </p>
      )}
      <label>
        Video type
        <select
          value={value}
          disabled={!canEdit || busy || conflict}
          onChange={(event) => setValue(brandVideoCategory(event.target.value))}
        >
          {BRAND_VIDEO_CATEGORIES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="bsVideoCategorySelection">
        <input
          type="checkbox"
          checked={selected}
          disabled={!canEdit || busy || conflict || (!selectionReady && !selected)}
          onChange={(event) => setSelected(event.target.checked)}
        />
        Show in{" "}
        {format === "short_form"
          ? "Short-form videos"
          : value === "instructional"
            ? "Instructional Videos"
            : value === "product"
              ? "Product Videos"
              : "Featured Videos"}
      </label>
      {!selectionReady && (
        <p>
          {format === "short_form"
            ? "Approve the public title, channel disclosure, rights and playback before selecting this video."
            : "Public approval and playable video are required before featuring it."}
        </p>
      )}
      <FreePreviewToggle channelSlug={channelSlug} mediaId={mediaId} canEdit={canEdit} />
      {canEdit && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (conflict) void refresh();
            else void save();
          }}
        >
          {busy ? "Saving…" : conflict ? "Refresh video details" : "Save video settings"}
        </button>
      )}
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        Refresh processing details
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
