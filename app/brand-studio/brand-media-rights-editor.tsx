"use client";

import { useState } from "react";

type Props = {
  media: {
    uploadId?: string | null;
    rightsOwner?: string | null;
    rightsConfirmed?: boolean | number | null;
    musicRightsStatus?: string | null;
    publicReleaseConfirmed?: boolean | number | null;
    rightsDeclarationVersion?: number | null;
  };
  disclosure: string;
  onComplete: () => Promise<void> | void;
};

async function responseMessage(response: Response) {
  try {
    const payload = (await response.json()) as { message?: string };
    return payload.message || "The rights declaration could not be saved.";
  } catch {
    return "The rights declaration could not be saved.";
  }
}

export default function BrandMediaRightsEditor({ media, disclosure, onComplete }: Props) {
  const [rightsOwner, setRightsOwner] = useState(media.rightsOwner ?? "");
  const [musicRightsStatus, setMusicRightsStatus] = useState(
    media.musicRightsStatus ?? "unconfirmed",
  );
  const [rightsConfirmed, setRightsConfirmed] = useState(Boolean(media.rightsConfirmed));
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(
    Boolean(media.publicReleaseConfirmed),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!media.uploadId) return null;

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(media.uploadId!)}/rights`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: Number(media.rightsDeclarationVersion ?? 0),
            rightsOwner,
            rightsConfirmed,
            musicRightsStatus,
            publicReleaseConfirmed,
            commercialDisclosure: disclosure,
          }),
        },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      setMessage("Rights saved as a new immutable revision. Release state and syndication were not changed.");
      await onComplete();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The rights declaration could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="bsMediaRights">
      <summary>Review rights</summary>
      <p>The official-channel disclosure is controlled by TNGO. Saving does not change the film’s release state or syndicate it.</p>
      <label>Rights owner<input value={rightsOwner} maxLength={160} onChange={(event) => setRightsOwner(event.target.value)} /></label>
      <label>Canonical viewer disclosure<textarea value={disclosure} rows={2} readOnly /></label>
      <label>Music and audio rights<select value={musicRightsStatus} onChange={(event) => setMusicRightsStatus(event.target.value)}><option value="unconfirmed">Not yet confirmed</option><option value="none">No third-party music</option><option value="owned">Owned by rights holder</option><option value="licensed">Licensed for TNGO distribution</option></select></label>
      <label><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>Written authority covers TNGO hosting, transcoding and streaming.</span></label>
      <label><input type="checkbox" checked={publicReleaseConfirmed} onChange={(event) => setPublicReleaseConfirmed(event.target.checked)} /><span>The rights holder permits TNGO to consider this exact Stream asset for a separate public-release decision.</span></label>
      <button type="button" disabled={busy || rightsOwner.trim().length < 2} onClick={() => void save()}>{busy ? "Saving…" : "Save immutable rights revision"}</button>
      {message && <small>{message}</small>}
    </details>
  );
}
