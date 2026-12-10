import type { ReactNode } from "react";
import type { UploadSummary, RightsDraft } from "./media-intake-model";
import type { useMediaIntake } from "./use-media-intake";
import { display, formatBytes } from "./media-intake-model";
export function IntakeUploadQueue({
  loading,
  uploads,
  rightsDraftFor,
  activeUploadId,
  updateRightsDraft,
  working,
  saveRightsRevision,
  attachUpload,
  validateArchiveFromQueue,
  renderPreviewApproval,
  submitToMux,
  loadUploads,
  reconcileProcessing,
  renderPlayback,
  renderRecovery,
  resumeFromRow,
  abortUpload,
}: Pick<
  ReturnType<typeof useMediaIntake>,
  | "loading"
  | "uploads"
  | "activeUploadId"
  | "updateRightsDraft"
  | "working"
  | "saveRightsRevision"
  | "attachUpload"
  | "validateArchiveFromQueue"
  | "loadUploads"
  | "reconcileProcessing"
  | "resumeFromRow"
  | "abortUpload"
> & {
  renderPreviewApproval: (upload: UploadSummary) => ReactNode;
  renderPlayback: (upload: UploadSummary) => ReactNode;
  renderRecovery: (upload: UploadSummary) => ReactNode;
  submitToMux: (upload: UploadSummary) => Promise<void>;
  rightsDraftFor: (upload: UploadSummary) => RightsDraft;
}) {
  return (
    <div className="intakePanel queuePanel">
      <div className="intakePanelHead">
        <div>
          <p className="intakeKicker">DURABLE QUEUE</p>
          <h2>Master archive</h2>
        </div>
        <span>{loading ? "—" : uploads.length} records</span>
      </div>
      {loading ? (
        <div className="queueEmpty" role="status">
          <b>Loading the durable queue…</b>
          <span>Checking archived masters, rights declarations and Mux processing state.</span>
        </div>
      ) : uploads.length ? (
        <div className="uploadQueue">
          {uploads.map((upload) => {
            const uploadedPartCount = Array.isArray(upload.uploadedParts)
              ? upload.uploadedParts.length
              : Number(upload.uploadedParts ?? 0);
            const percent = Math.min(
              100,
              (Number(upload.uploadedBytes) / Math.max(1, Number(upload.byteSize))) * 100,
            );
            const resumable = new Set(["initiated", "uploading", "completing"]).has(upload.status);
            const selectedCandidate = upload.targetMediaId ?? "";
            const canSubmit =
              !upload.muxUpload &&
              Boolean(upload.attachedMediaId) &&
              Boolean(upload.processingJobId) &&
              new Set([
                "awaiting_provider",
                "awaiting_public_approval",
                "provider_error",
                "failed",
              ]).has(upload.processingStatus ?? "");
            const rightsDraft = rightsDraftFor(upload);
            const rightsDraftValid =
              new Set(["unconfirmed", "none", "owned", "licensed"]).has(
                rightsDraft.musicRightsStatus,
              ) &&
              rightsDraft.rightsOwner.trim().length >= 2 &&
              rightsDraft.commercialDisclosure.trim().length >= 2;
            const canReviewRights =
              new Set([
                "blocked_rights",
                "awaiting_archive_verification",
                "awaiting_provider",
                "awaiting_public_approval",
              ]).has(upload.processingStatus ?? "") ||
              (Boolean(upload.muxUpload) &&
                upload.archiveVerificationStatus === "verified" &&
                upload.attachedInclusionStatus === "included_private" &&
                upload.attachedReleaseStatus === "draft_only" &&
                new Set(["processing", "ready", "provider_error"]).has(
                  upload.processingStatus ?? "",
                ));
            return (
              <article key={upload.id} className={activeUploadId === upload.id ? "active" : ""}>
                <div className="queueTop">
                  <span>
                    {upload.manufacturerName} ·{" "}
                    {upload.channelVerification === "verified"
                      ? "✓ verified brand"
                      : "verification pending"}
                  </span>
                  <i className={upload.status}>{display(upload.status)}</i>
                </div>
                <h3>{upload.title}</h3>
                <p>
                  {display(upload.contentCategory)} · {formatBytes(Number(upload.byteSize))}
                </p>
                <div className="queueProgress">
                  <i style={{ width: `${percent}%` }} />
                </div>
                <small>
                  {upload.status === "archive_validated" ||
                  upload.archiveVerificationStatus === "verified"
                    ? `${upload.totalParts} / ${upload.totalParts} verified parts`
                    : `${uploadedPartCount} / ${upload.totalParts} verified parts`}
                </small>
                {upload.processingStatus && (
                  <div className="processingState">
                    <b>PROCESSING</b>
                    <span>{display(upload.processingStatus)}</span>
                  </div>
                )}
                {upload.processingErrorCode && (
                  <small className="queueErrorCode">
                    Safe retry code: {upload.processingErrorCode}
                  </small>
                )}
                {canReviewRights && (
                  <details className="rightsRevision">
                    <summary>Review rights declaration</summary>
                    <p>
                      Confirm, correct or revoke these declarations while the film remains a private
                      draft. Every save creates a new immutable revision.
                    </p>
                    <label>
                      Rights owner
                      <input
                        value={rightsDraft.rightsOwner}
                        maxLength={160}
                        onChange={(event) =>
                          updateRightsDraft(upload, { rightsOwner: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      Canonical viewer disclosure
                      <textarea
                        value={rightsDraft.commercialDisclosure}
                        maxLength={2000}
                        rows={3}
                        readOnly
                      />
                    </label>
                    <label>
                      Music and audio rights
                      <select
                        value={rightsDraft.musicRightsStatus}
                        onChange={(event) =>
                          updateRightsDraft(upload, { musicRightsStatus: event.target.value })
                        }
                      >
                        <option value="unconfirmed">Not yet confirmed</option>
                        <option value="none">No third-party music</option>
                        <option value="owned">Owned by rights holder</option>
                        <option value="licensed">Licensed for TNGO distribution</option>
                      </select>
                    </label>
                    <label className="checkRow">
                      <input
                        type="checkbox"
                        checked={rightsDraft.rightsConfirmed}
                        onChange={(event) =>
                          updateRightsDraft(upload, { rightsConfirmed: event.target.checked })
                        }
                      />
                      <span>Written authority covers TNGO hosting, transcoding and streaming.</span>
                    </label>
                    <label className="checkRow">
                      <input
                        type="checkbox"
                        checked={rightsDraft.publicReleaseConfirmed}
                        onChange={(event) =>
                          updateRightsDraft(upload, {
                            publicReleaseConfirmed: event.target.checked,
                          })
                        }
                      />
                      <span>
                        The rights holder confirms this exact version for the public founding
                        preview.
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={working || !rightsDraftValid}
                      onClick={() => void saveRightsRevision(upload, rightsDraft)}
                    >
                      Save immutable declaration
                    </button>
                  </details>
                )}
                {upload.attachedMediaId ? (
                  <div className="mediaAttachmentState">
                    <b>ATTACHED TO CANONICAL FILM</b>
                    <span>{upload.attachedMediaTitle}</span>
                  </div>
                ) : upload.status === "archive_validated" && selectedCandidate ? (
                  <div className="mediaAttachmentControls">
                    <p>
                      This master is locked to one canonical film. No filename or size guessing is
                      used.
                    </p>
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void attachUpload(upload, selectedCandidate)}
                    >
                      Attach exact master
                    </button>
                  </div>
                ) : null}
                {upload.status === "uploaded_unverified" && (
                  <button
                    className="streamSubmit"
                    type="button"
                    disabled={working}
                    onClick={() => void validateArchiveFromQueue(upload)}
                  >
                    Validate archived parts
                  </button>
                )}
                {renderPreviewApproval(upload)}
                {canSubmit && (
                  <button
                    className="streamSubmit"
                    type="button"
                    disabled={working}
                    onClick={() => void submitToMux(upload)}
                  >
                    {["provider_error", "failed"].includes(upload.processingStatus ?? "")
                      ? "Retry private Mux processing"
                      : "Process privately in Mux"}
                  </button>
                )}
                {new Set(["submitting", "processing"]).has(upload.processingStatus ?? "") && (
                  <div className="streamRefresh">
                    <small>
                      {upload.processingStatus === "submitting"
                        ? "The handoff is being confirmed. A stale submission can be checked after 15 minutes; an unconfirmed provider outcome stays on hold."
                        : "Mux is preparing the adaptive TNGO rendition."}{" "}
                      Status refreshes about every 90 seconds.
                    </small>
                    <button
                      type="button"
                      disabled={working}
                      onClick={() =>
                        upload.muxUpload ? void loadUploads() : void reconcileProcessing(upload)
                      }
                    >
                      Refresh Mux status
                    </button>
                  </div>
                )}
                {renderPlayback(upload)}
                {upload.muxUpload && upload.processingStatus === "provider_error" && (
                  <small className="queueErrorCode">
                    Mux could not prepare this film. Upload the original again from Brand Studio to
                    start a fresh private processing attempt.
                  </small>
                )}
                {renderRecovery(upload)}
                {resumable && (
                  <div className="queueActions">
                    <label>
                      Resume with original
                      <input
                        type="file"
                        accept="video/*,.mkv"
                        disabled={working}
                        onChange={(event) => {
                          const selected = event.target.files?.[0];
                          if (selected) void resumeFromRow(upload, selected);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void abortUpload(upload)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="queueEmpty">
          <b>No official-channel masters yet.</b>
          <span>
            Verified official-channel uploads will appear here and survive an interrupted browser
            session.
          </span>
        </div>
      )}
    </div>
  );
}
