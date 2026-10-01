"use client";

import { useState } from "react";
import { BRAND_VIDEO_CATEGORIES, brandVideoCategory } from "../../lib/domain/brand-video-library";

export function BrandVideoCategoryEditor({ channelSlug, mediaId, category, version, showOnChannel, canFeature, canEdit, onSaved }: {
  channelSlug: string; mediaId: string; category?: string; version?: number; showOnChannel?: boolean | number; canFeature: boolean; canEdit: boolean; onSaved: () => Promise<void> | void;
}) {
  const [value, setValue] = useState(brandVideoCategory(category));
  const [selected, setSelected] = useState(Boolean(showOnChannel));
  const [savedVersion, setSavedVersion] = useState(version ?? 0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/official-media/${encodeURIComponent(mediaId)}/library`;
  const [selectionReady, setSelectionReady] = useState(canFeature);
  async function refresh() {
    setBusy(true);
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const payload = await response.json() as { videoDetails?: { version: number; category: string; showOnChannel: boolean; selectionReady: boolean }; message?: string; error?: string };
      if (!response.ok || !payload.videoDetails) throw new Error(payload.message || "Could not refresh. Try again.");
      const saved = payload.videoDetails;
      setSavedVersion(saved.version); setSelectionReady(saved.selectionReady); setConflict(false);
      setMessage(`Refreshed. Saved type: ${BRAND_VIDEO_CATEGORIES.find(item => item.value === saved.category)?.label ?? "General videos"}; ${saved.showOnChannel ? "shown on channel" : "library only"}. Your choices are retained; review them before saving.`);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Could not refresh. Try again."); }
    finally { setBusy(false); }
  }
  async function save() {
    if (busy || !canEdit || conflict) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ category: value, showOnChannel: selected, expectedVersion: savedVersion }),
      });
      const payload = await response.json() as { videoDetails?: { version: number }; message?: string; error?: string };
      if (!response.ok || !payload.videoDetails) {
        if (payload.error === "VIDEO_VERSION_CONFLICT") setConflict(true);
        if (payload.error === "VIDEO_SELECTION_NOT_READY") setSelectionReady(false);
        throw new Error(payload.error === "VIDEO_VERSION_CONFLICT" ? "This video or its section changed. Refresh its details before saving again." : payload.message || "The video settings could not be saved.");
      }
      setSavedVersion(payload.videoDetails.version);
      setMessage("Video settings saved. Publication status is unchanged.");
      await Promise.resolve(onSaved()).catch(() => setMessage("Video settings saved. Refresh the channel to see the latest selections."));
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "The video type could not be saved."); }
    finally { setBusy(false); }
  }
  return <div className="bsVideoCategory">
    <label>Video type<select value={value} disabled={!canEdit || busy || conflict} onChange={event => setValue(brandVideoCategory(event.target.value))}>{BRAND_VIDEO_CATEGORIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
    <label className="bsVideoCategorySelection"><input type="checkbox" checked={selected} disabled={!canEdit || busy || conflict || (!selectionReady && !selected)} onChange={event => setSelected(event.target.checked)} />Show in {value === "instructional" ? "Instructional Videos" : "Featured Videos"}</label>
    {!selectionReady && <p>Public approval and playable video are required before featuring it.</p>}
    {canEdit && <button type="button" disabled={busy} onClick={() => { if (conflict) void refresh(); else void save(); }}>{busy ? "Saving…" : conflict ? "Refresh video details" : "Save video settings"}</button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
