import Link from "next/link";
import type { MediaRecord } from "./studio-app";
import "./content-tools.css";

export default function MediaProcessingReceipt({
  media,
  canEdit,
  isOwner,
  busy,
  reconcile,
}: {
  media: MediaRecord;
  canEdit: boolean;
  isOwner: boolean;
  busy: boolean;
  reconcile: () => void;
}) {
  const archive =
    media.archiveStatus === "verified"
      ? "Original archive verified"
      : media.archiveStatus === "provider_managed"
        ? "Provider-managed source · keep your original"
        : "Original archive not yet verified";
  return (
    <section className="bsProcessingReceipt" aria-label={`${media.title} processing receipt`}>
      <dl>
        <div>
          <dt>Processing</dt>
          <dd>{media.processingStatus?.replaceAll("_", " ") || "Not yet queued"}</dd>
        </div>
        <div>
          <dt>Original custody</dt>
          <dd>{archive}</dd>
        </div>
      </dl>
      {media.processingErrorCode && (
        <p role="status">Last processing issue: {media.processingErrorCode}</p>
      )}
      {media.processingJobId && (
        <details>
          <summary>Processing reference</summary>
          <code>{media.processingJobId}</code>
        </details>
      )}
      {canEdit && Boolean(media.directStream && media.uploadId) && (
        <button type="button" onClick={reconcile} disabled={busy}>
          {busy ? "Checking…" : "Check provider status"}
        </button>
      )}
      {isOwner && <Link href="/studio/processing">Open processing recovery →</Link>}
    </section>
  );
}
