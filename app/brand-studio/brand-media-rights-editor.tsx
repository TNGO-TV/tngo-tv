"use client";

import { useState } from "react";
import "./content-tools.css";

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

export default function BrandMediaRightsEditor(props: Props) {
  return (
    <RightsRevision
      key={`${props.media.uploadId}:${props.media.rightsDeclarationVersion}`}
      {...props}
    />
  );
}

function RightsRevision({ media, disclosure, onComplete }: Props) {
  const [rightsOwner, setRightsOwner] = useState(media.rightsOwner ?? "");
  const [musicRightsStatus, setMusicRightsStatus] = useState(
    media.musicRightsStatus ?? "unconfirmed",
  );
  const [rightsConfirmed, setRightsConfirmed] = useState(Boolean(media.rightsConfirmed));
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(
    Boolean(media.publicReleaseConfirmed),
  );
  const [reviewedAsset, setReviewedAsset] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!media.uploadId) return null;

  const save = async () => {
    if (!reviewedAsset || saved || busy) return;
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
      const result = (await response.json()) as {
        upload?: { id?: string; declarationVersion?: number };
      };
      if (
        result.upload?.id !== media.uploadId ||
        result.upload?.declarationVersion !== Number(media.rightsDeclarationVersion ?? 0) + 1
      )
        throw new Error(
          "The saved revision could not be confirmed. Refresh the film before retrying.",
        );
      setSaved(true);
      setMessage(
        "Rights saved as a new immutable revision. Publication approval remains separate.",
      );
      try {
        await onComplete();
      } catch {
        setMessage(
          "Rights saved, but the film could not refresh. Refresh its status before making another declaration.",
        );
      }
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : "The rights declaration could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="bsMediaRights">
      <summary>Review rights</summary>
      <p>
        The official-channel disclosure is controlled by TNGO. Saving does not change the film’s
        release state or syndicate it.
      </p>
      <p>
        Upload {media.uploadId} · declaration version {Number(media.rightsDeclarationVersion ?? 0)}.
        These asset permissions are separate from creator agreement acceptance.
      </p>
      <fieldset disabled={busy || saved}>
        <legend>Permissions for this asset</legend>
        <label>
          Rights owner
          <input
            value={rightsOwner}
            maxLength={160}
            onChange={(event) => {
              setRightsOwner(event.target.value);
              setReviewedAsset(false);
            }}
          />
        </label>
        <label>
          Canonical viewer disclosure
          <textarea value={disclosure} rows={2} readOnly />
        </label>
        <label>
          Music and audio rights
          <select
            value={musicRightsStatus}
            onChange={(event) => {
              setMusicRightsStatus(event.target.value);
              setReviewedAsset(false);
            }}
          >
            <option value="unconfirmed">Not yet confirmed</option>
            <option value="none">No third-party music</option>
            <option value="owned">Owned by rights holder</option>
            <option value="licensed">Licensed for TNGO distribution</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={rightsConfirmed}
            onChange={(event) => {
              setRightsConfirmed(event.target.checked);
              setReviewedAsset(false);
            }}
          />
          <span>Written authority covers TNGO hosting, transcoding and streaming.</span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={publicReleaseConfirmed}
            onChange={(event) => {
              setPublicReleaseConfirmed(event.target.checked);
              setReviewedAsset(false);
            }}
          />
          <span>
            The rights holder permits TNGO to consider this exact Stream asset for a separate
            public-release decision.
          </span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={reviewedAsset}
            onChange={(event) => setReviewedAsset(event.target.checked)}
          />
          <span>
            I have reviewed these permissions for this exact uploaded asset and declaration version.
          </span>
        </label>
        <button
          type="button"
          disabled={busy || saved || !reviewedAsset || rightsOwner.trim().length < 2}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save immutable rights revision"}
        </button>
      </fieldset>
      {message && <small role="status">{message}</small>}
    </details>
  );
}
