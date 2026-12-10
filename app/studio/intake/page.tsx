"use client";
import { useState } from "react";
import { mediaProcessingMessage } from "../../../lib/client/media-processing-message";
import { type UploadSummary, type RightsDraft, errorMessage } from "./media-intake-model";
import Link from "next/link";
import { IntakeOverview } from "./intake-overview";
import { IntakeUploadForm } from "./intake-upload-form";
import { IntakeUploadQueue } from "./intake-upload-queue";
import { useMediaIntake } from "./use-media-intake";
export default function MediaIntakePage() {
  const [targetMediaId, setTargetMediaId] = useState("");
  const state = useMediaIntake(targetMediaId, setTargetMediaId, {
    canonicalMode: targetMediaId ? "existing" : "create",
  });
  const {
    error,
    message,
    working,
    setWorking,
    setError,
    setMessage,
    loadUploads,
    reconcileProcessing,
    reverifyArchive,
    approvePublicPreview,
    rightsDrafts,
  } = state;
  const submitToMux = async (upload: UploadSummary) => {
    if (!upload.processingJobId) return;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/studio/media-processing/${encodeURIComponent(upload.processingJobId)}/submit`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error((await errorMessage(response, "Mux did not accept the master.")).message);
      }
      setMessage(
        `${mediaProcessingMessage(upload.title, await response.json())} Processing does not publish or syndicate the film.`,
      );
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Mux did not accept the master.");
    } finally {
      setWorking(false);
    }
  };

  const rightsDraftFor = (upload: UploadSummary): RightsDraft =>
    rightsDrafts[upload.id] ?? {
      rightsOwner: upload.rightsOwner ?? upload.manufacturerName,
      rightsConfirmed: Boolean(upload.rightsConfirmed),
      musicRightsStatus: upload.musicRightsStatus ?? "unconfirmed",
      publicReleaseConfirmed: Boolean(upload.publicReleaseConfirmed),
      commercialDisclosure: upload.commercialDisclosure ?? "",
    };

  const renderPreviewApproval = (upload: UploadSummary) => {
    const isAlreadyPublic =
      upload.attachedInclusionStatus === "included_public" &&
      upload.attachedReleaseStatus === "public_preview";
    if (isAlreadyPublic) {
      return <small className="streamReady">PUBLIC PREVIEW LIVE</small>;
    }
    const canApprovePublic =
      Boolean(upload.attachedMediaId) &&
      upload.attachedInclusionStatus === "included_private" &&
      upload.attachedReleaseStatus === "draft_only" &&
      upload.processingStatus === "ready" &&
      upload.streamAccessPolicy === "signed_required";

    return canApprovePublic ? (
      <button
        className="streamSubmit"
        type="button"
        disabled={working}
        onClick={() => void approvePublicPreview(upload)}
      >
        Approve public preview
      </button>
    ) : null;
  };

  const renderPlayback = (upload: UploadSummary) => (
    <>
      {" "}
      {upload.processingStatus === "ready" && upload.streamAccessPolicy !== "signed_required" && (
        <div className="streamRefresh">
          <small>The rendition is ready. Confirm signed tngo.tv playback before public use.</small>
          <button
            type="button"
            disabled={working}
            onClick={() =>
              upload.muxUpload ? void loadUploads() : void reconcileProcessing(upload)
            }
          >
            Secure TNGO playback
          </button>
        </div>
      )}
      {upload.processingStatus === "ready" && upload.streamAccessPolicy === "signed_required" && (
        <small className="streamReady">TNGO PLAYER READY · SIGNED</small>
      )}
    </>
  );
  const renderRecovery = (upload: UploadSummary) => {
    const canReverifyArchive =
      upload.status === "integrity_quarantined" &&
      upload.failureCode === "archive_metadata_mismatch";
    if (!canReverifyArchive) return null;
    const button = {
      type: "button" as const,
      disabled: working,
      onClick: () => void reverifyArchive(upload),
    };
    return (
      <div className="queueActions">
        <small>The stored master can be checked again against its canonical R2 metadata.</small>
        <button {...button}>Re-verify archive</button>
      </div>
    );
  };
  return (
    <main className="intakeShell">
      <div className="intakeMain">
        <header className="intakeHeader">
          <div>
            <p>TNGO OPERATIONS ROOM · OWNED MEDIA</p>
            <h1>Official Channel Intake</h1>
          </div>
          <Link href="/studio">Return to control room</Link>
        </header>

        {error && (
          <div className="intakeAlert error" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className="intakeAlert success" role="status">
            {message}
          </div>
        )}

        <IntakeOverview
          brands={[...new Set(state.uploads.map((item) => item.manufacturerName).filter(Boolean))]}
        />

        <section className="intakeGrid">
          <IntakeUploadForm {...state} />

          <IntakeUploadQueue
            {...state}
            rightsDraftFor={rightsDraftFor}
            submitToMux={submitToMux}
            renderPreviewApproval={renderPreviewApproval}
            renderPlayback={renderPlayback}
            renderRecovery={renderRecovery}
          />
        </section>
      </div>
    </main>
  );
}
