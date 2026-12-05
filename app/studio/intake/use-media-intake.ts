import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  launchManufacturerById,
  launchManufacturerChannels,
} from "../../../lib/domain/manufacturer-channels";
import {
  jitteredUploadBackoff,
  retryAfterMilliseconds,
} from "../../../lib/client/media-upload-pipeline";
import { mediaProcessingMessage } from "../../../lib/client/media-processing-message";
import {
  type UploadSummary,
  type OfficialMediaCandidate,
  type UploadDetail,
  type RightsDraft,
  inferredMimeType,
  errorMessage,
  fileResumeFingerprint,
  requestFingerprint,
} from "./media-intake-model";
export function useMediaIntake(
  targetMediaId: string,
  setTargetMediaId: (value: string) => void,
  target: { canonicalMode: "existing" | "create" },
) {
  const pauseRequested = useRef(false);
  const [uploads, setUploads] = useState<UploadSummary[]>([]);
  const [candidates, setCandidates] = useState<OfficialMediaCandidate[]>([]);
  const [rightsDrafts, setRightsDrafts] = useState<Record<string, RightsDraft>>({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [canPause, setCanPause] = useState(false);
  const [activeUploadId, setActiveUploadId] = useState("");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [channelId, setChannelId] = useState<string>(launchManufacturerChannels[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [contentCategory, setContentCategory] = useState("product_overview");
  const [modelNames, setModelNames] = useState("");
  const [rightsOwner, setRightsOwner] = useState<string>(launchManufacturerChannels[0]?.name ?? "");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [musicRightsStatus, setMusicRightsStatus] = useState("unconfirmed");
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(false);
  const [commercialDisclosure, setCommercialDisclosure] = useState<string>(
    launchManufacturerChannels[0]?.defaultDisclosure ?? "",
  );

  const selectedChannel = launchManufacturerById(channelId) ?? launchManufacturerChannels[0];

  const selectChannel = (nextChannelId: string) => {
    const next = launchManufacturerById(nextChannelId);
    if (!next) return;
    setChannelId(next.id);
    setTargetMediaId("");
    setRightsOwner(next.name);
    setCommercialDisclosure(next.defaultDisclosure);
    setRightsConfirmed(false);
    setPublicReleaseConfirmed(false);
    setMusicRightsStatus("unconfirmed");
  };

  const loadUploads = useCallback(async () => {
    const response = await fetch("/api/studio/media-uploads", { cache: "no-store" });
    if (!response.ok) {
      throw new Error((await errorMessage(response, "Media intake could not be loaded.")).message);
    }
    const payload = (await response.json()) as {
      uploads: UploadSummary[];
      candidates: OfficialMediaCandidate[];
    };
    setUploads(payload.uploads);
    setCandidates(payload.candidates);
  }, []);

  useEffect(() => {
    // The state update occurs after the request resolves, not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadUploads()
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Media intake could not be loaded."),
      )
      .finally(() => setLoading(false));
  }, [loadUploads]);

  const processingJobKey = uploads
    .filter((upload) => new Set(["submitting", "processing"]).has(upload.processingStatus ?? ""))
    .map((upload) =>
      upload.processingJobId
        ? `${upload.directStream ? "direct" : "legacy"}:${upload.processingStatus}:${upload.processingJobId}`
        : "",
    )
    .filter(Boolean)
    .join("|");

  useEffect(() => {
    if (!processingJobKey) return;
    const jobs = processingJobKey.split("|");
    const refresh = async () => {
      await Promise.allSettled(
        jobs.map((entry) => {
          const [source, status, jobId] = entry.split(":", 3);
          if (source === "direct") return Promise.resolve();
          const action = status === "submitting" ? "submit" : "reconcile";
          return fetch(`/api/studio/media-processing/${encodeURIComponent(jobId)}/${action}`, {
            method: "POST",
          });
        }),
      );
      await loadUploads().catch(() => undefined);
    };
    const interval = window.setInterval(
      () => void refresh(),
      90_000 + Math.floor(Math.random() * 20_000),
    );
    return () => window.clearInterval(interval);
  }, [loadUploads, processingJobKey]);

  const uploadPart = async (upload: UploadDetail, selectedFile: File, partNumber: number) => {
    const start = (partNumber - 1) * upload.partSize;
    const end = Math.min(start + upload.partSize, selectedFile.size);
    const chunk = selectedFile.slice(start, end);
    let lastError = "The upload part failed.";

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/parts/${partNumber}`,
        {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body: chunk,
        },
      );
      if (response.ok) return;
      const problem = await errorMessage(response, lastError);
      lastError = problem.message;
      const retryable =
        response.status === 429 || response.status >= 500 || problem.code === "UPLOAD_PART_BUSY";
      if (!retryable || attempt === 3) break;
      await new Promise((resolve) =>
        window.setTimeout(
          resolve,
          retryAfterMilliseconds(response) ?? jitteredUploadBackoff(attempt),
        ),
      );
    }
    throw new Error(lastError);
  };

  const validateArchive = async (upload: UploadSummary) => {
    let stallCount = 0;
    let lastVerifiedParts = -1;
    for (let pass = 0; pass < 500; pass += 1) {
      const response = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/verify-archive`,
        { method: "POST" },
      );
      if (!response.ok) {
        const problem = await errorMessage(response, "The private archive could not be validated.");
        const retryable =
          response.status === 429 ||
          response.status >= 500 ||
          (response.status === 409 && problem.code === "ARCHIVE_VERIFICATION_BUSY");
        if (!retryable || pass === 499) throw new Error(problem.message);
        stallCount += 1;
        await new Promise((resolve) =>
          window.setTimeout(
            resolve,
            retryAfterMilliseconds(response) ?? jitteredUploadBackoff(stallCount),
          ),
        );
        continue;
      }
      const payload = (await response.json()) as {
        upload: { status: string };
        verification?: { verifiedParts: number; totalParts: number; complete: boolean };
        processingStatus?: string;
      };
      if (payload.upload.status === "archive_validated" || payload.verification?.complete) {
        return payload;
      }
      const verifiedParts = payload.verification?.verifiedParts ?? 0;
      const totalParts = payload.verification?.totalParts ?? upload.totalParts;
      setMessage(`Validating archived video parts ${verifiedParts} of ${totalParts}…`);
      if (verifiedParts > lastVerifiedParts) {
        lastVerifiedParts = verifiedParts;
        stallCount = 0;
      } else {
        stallCount += 1;
      }
      if (pass === 499) break;
      await new Promise((resolve) =>
        window.setTimeout(
          resolve,
          retryAfterMilliseconds(response) ?? jitteredUploadBackoff(stallCount),
        ),
      );
    }
    throw new Error("Archive validation did not finish within the safe retry window.");
  };

  const continueUpload = async (summary: UploadSummary, selectedFile: File) => {
    if (selectedFile.size !== Number(summary.byteSize)) {
      throw new Error(
        "Select the same original master: its file size does not match this session.",
      );
    }
    setWorking(true);
    setActiveUploadId(summary.id);
    setError("");
    setMessage(`Checking accepted parts for ${summary.title}…`);
    pauseRequested.current = false;

    try {
      const detailResponse = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(summary.id)}`,
        { cache: "no-store" },
      );
      if (!detailResponse.ok) {
        throw new Error(
          (await errorMessage(detailResponse, "The upload session could not be opened.")).message,
        );
      }
      const detailPayload = (await detailResponse.json()) as { upload: UploadDetail };
      const upload = detailPayload.upload;
      const selectedFingerprint = await fileResumeFingerprint(selectedFile);
      if (selectedFingerprint !== upload.clientFingerprintSha256) {
        throw new Error(
          "Select the same original master: its resume fingerprint does not match this session.",
        );
      }
      const accepted = new Set(upload.uploadedParts.map((part) => Number(part.partNumber)));
      let acceptedBytes = upload.uploadedParts.reduce(
        (total, part) => total + Number(part.byteSize),
        0,
      );
      setProgress(Math.min(100, (acceptedBytes / upload.byteSize) * 100));

      setCanPause(true);
      for (let partNumber = 1; partNumber <= upload.totalParts; partNumber += 1) {
        if (accepted.has(partNumber)) continue;
        if (pauseRequested.current) {
          setMessage(
            "Upload paused safely. Reselect the same file when you are ready to continue.",
          );
          return "paused" as const;
        }
        setMessage(`Uploading part ${partNumber} of ${upload.totalParts}…`);
        await uploadPart(upload, selectedFile, partNumber);
        acceptedBytes += Math.min(
          upload.partSize,
          upload.byteSize - (partNumber - 1) * upload.partSize,
        );
        setProgress(Math.min(100, (acceptedBytes / upload.byteSize) * 100));
      }
      setCanPause(false);

      setMessage("Completing the private archive…");
      const completeResponse = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/complete`,
        { method: "POST" },
      );
      if (!completeResponse.ok) {
        throw new Error(
          (await errorMessage(completeResponse, "The media master could not be completed."))
            .message,
        );
      }
      await completeResponse.json();
      setMessage("Re-hashing every archived part against the immutable upload manifest…");
      const validated = await validateArchive({
        ...summary,
        id: upload.id,
        totalParts: upload.totalParts,
      });
      if (!upload.targetMediaId) {
        throw new Error("This upload does not have an exact canonical-film binding.");
      }
      setMessage("Attaching the validated master to its exact official-channel film…");
      const attachResponse = await fetch(
        `/api/studio/official-channel-media/${encodeURIComponent(upload.targetMediaId)}/attach-upload`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ uploadId: upload.id }),
        },
      );
      if (!attachResponse.ok) {
        throw new Error(
          (await errorMessage(attachResponse, "The validated master could not be attached."))
            .message,
        );
      }
      const attached = (await attachResponse.json()) as {
        media?: { processingJobId?: string; processingStatus?: string };
      };
      if (validated.processingStatus !== "blocked_rights" && attached.media?.processingJobId) {
        setMessage("Submitting the private master to Cloudflare Stream…");
        const streamResponse = await fetch(
          `/api/studio/media-processing/${encodeURIComponent(attached.media.processingJobId)}/submit`,
          { method: "POST" },
        );
        if (!streamResponse.ok) {
          throw new Error(
            (
              await errorMessage(
                streamResponse,
                "The master is safe in R2, but private Stream processing could not start.",
              )
            ).message,
          );
        }
      }
      setProgress(100);
      setMessage(
        validated.processingStatus === "blocked_rights"
          ? "Master validated and attached privately. Rights remain incomplete, so Stream processing is paused."
          : "Master validated, attached and handed to private Stream processing. Nothing has been published or syndicated.",
      );
      await loadUploads();
      return "completed" as const;
    } finally {
      setWorking(false);
      setActiveUploadId("");
    }
  };

  const beginUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    setWorking(true);
    setError("");
    setMessage("Creating a private resumable upload session…");
    try {
      const clientFingerprintSha256 = await fileResumeFingerprint(file);
      const requestBody = JSON.stringify({
        channelId,
        ...target,
        ...(targetMediaId ? { targetMediaId } : {}),
        title,
        synopsis,
        contentCategory,
        modelNames: modelNames.split(","),
        language: "en",
        rightsOwner,
        rightsConfirmed,
        musicRightsStatus,
        publicReleaseConfirmed,
        territory: "worldwide",
        commercialDisclosure,
        filename: file.name,
        mimeType: inferredMimeType(file),
        byteSize: file.size,
        clientFingerprintSha256,
      });
      const requestSha256 = await requestFingerprint(requestBody);
      const idempotencyStorageKey = `tngo:intake:create:${requestSha256}`;
      let idempotencyKey = "";
      try {
        idempotencyKey = window.localStorage.getItem(idempotencyStorageKey) ?? "";
        if (!idempotencyKey) {
          idempotencyKey = crypto.randomUUID();
          window.localStorage.setItem(idempotencyStorageKey, idempotencyKey);
        }
      } catch {
        idempotencyKey = crypto.randomUUID();
      }
      const response = await fetch("/api/studio/media-uploads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: requestBody,
      });
      if (!response.ok) {
        throw new Error((await errorMessage(response, "The upload could not start.")).message);
      }
      const payload = (await response.json()) as { upload: UploadSummary };
      setUploads((current) => [payload.upload, ...current]);
      const result = await continueUpload(payload.upload, file);
      if (result === "completed") {
        try {
          window.localStorage.removeItem(idempotencyStorageKey);
        } catch {
          // Storage can be unavailable in hardened browser modes; upload completion is unaffected.
        }
        setTitle("");
        setSynopsis("");
        setModelNames("");
        chooseFile(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The media upload failed.");
    } finally {
      setWorking(false);
    }
  };

  const resumeFromRow = async (upload: UploadSummary, selectedFile: File) => {
    try {
      await continueUpload(upload, selectedFile);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The media upload could not resume.");
    }
  };

  const abortUpload = async (upload: UploadSummary) => {
    if (!window.confirm(`Cancel the unfinished upload for “${upload.title}”?`)) return;
    setError("");
    const response = await fetch(`/api/studio/media-uploads/${encodeURIComponent(upload.id)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      setError((await errorMessage(response, "The upload could not be cancelled.")).message);
      return;
    }
    setMessage(`${upload.title} was cancelled. Its incomplete R2 parts were discarded.`);
    await loadUploads();
  };

  const matchingTargetCandidates = candidates.filter(
    (candidate) =>
      candidate.channelId === channelId &&
      !candidate.archiveAssetId &&
      (!file ||
        (candidate.mimeType === inferredMimeType(file) &&
          (candidate.byteSize === null || Number(candidate.byteSize) === file.size))),
  );

  const chooseFile = (nextFile: File | null) => {
    setFile(nextFile);
    if (!nextFile) {
      setTargetMediaId("");
      return;
    }
    const exact = candidates.filter(
      (candidate) =>
        candidate.channelId === channelId &&
        !candidate.archiveAssetId &&
        candidate.mimeType === inferredMimeType(nextFile) &&
        (candidate.byteSize === null || Number(candidate.byteSize) === nextFile.size),
    );
    const selected = exact.length === 1 ? exact[0] : null;
    setTargetMediaId(selected?.id ?? "");
    if (selected && !title.trim()) {
      setTitle(selected.title.replace(/\.(?:mp4|mov|m4v|webm|mkv)$/i, "").replaceAll("_", " "));
    } else if (!selected && !title.trim()) {
      setTitle(nextFile.name.replace(/\.(?:mp4|mov|m4v|webm|mkv)$/i, "").replaceAll(/[_-]+/g, " "));
    }
  };

  const chooseTarget = (nextMediaId: string) => {
    setTargetMediaId(nextMediaId);
    const target = candidates.find((candidate) => candidate.id === nextMediaId);
    if (target && !title.trim()) {
      setTitle(target.title.replace(/\.(?:mp4|mov|m4v|webm|mkv)$/i, "").replaceAll("_", " "));
    }
  };

  const reverifyArchive = async (upload: UploadSummary) => {
    if (
      upload.status !== "integrity_quarantined" ||
      upload.failureCode !== "archive_metadata_mismatch"
    )
      return;
    setWorking(true);
    setActiveUploadId(upload.id);
    setError("");
    setMessage(`Re-verifying the archived identity for ${upload.title}…`);
    try {
      const response = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/complete`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          (await errorMessage(response, "The archived master could not be re-verified.")).message,
        );
      }
      setMessage(
        `${upload.title} passed archive re-verification and is ready for its next private intake step.`,
      );
      await loadUploads();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The archived master could not be re-verified.",
      );
    } finally {
      setCanPause(false);
      setWorking(false);
      setActiveUploadId("");
    }
  };

  const validateArchiveFromQueue = async (upload: UploadSummary) => {
    setWorking(true);
    setActiveUploadId(upload.id);
    setError("");
    setMessage(`Validating every archived part for ${upload.title}…`);
    try {
      await validateArchive(upload);
      setMessage(`${upload.title} passed complete archived-part validation.`);
      await loadUploads();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The archived master could not be validated.",
      );
    } finally {
      setWorking(false);
      setActiveUploadId("");
    }
  };

  const attachUpload = async (upload: UploadSummary, mediaId: string) => {
    if (!mediaId) return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/official-channel-media/${encodeURIComponent(mediaId)}/attach-upload`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ uploadId: upload.id }),
        },
      );
      if (!response.ok) {
        throw new Error(
          (await errorMessage(response, "The archived master could not be attached.")).message,
        );
      }
      setMessage(
        `${upload.title} is attached to its canonical official-channel film. It remains draft-only.`,
      );
      await loadUploads();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The archived master could not be attached.",
      );
    } finally {
      setWorking(false);
    }
  };

  const approvePublicPreview = async (upload: UploadSummary) => {
    if (!upload.attachedMediaId || !upload.attachedReleaseVersion) return;
    if (!window.confirm(`Approve “${upload.title}” for the public TNGO brand-channel preview?`))
      return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/official-channel-media/${encodeURIComponent(upload.attachedMediaId)}/release`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "approve_public",
            expectedVersion: Number(upload.attachedReleaseVersion),
          }),
        },
      );
      if (!response.ok) {
        throw new Error((await errorMessage(response, "The film could not be approved.")).message);
      }
      setMessage(
        `${upload.title} is explicitly approved for the public brand-channel preview. Its signed TNGO player was verified before release.`,
      );
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The film could not be approved.");
    } finally {
      setWorking(false);
    }
  };

  const reconcileStream = async (upload: UploadSummary) => {
    if (!upload.processingJobId) return;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const action = upload.processingStatus === "submitting" ? "submit" : "reconcile";
      const response = await fetch(
        `/api/studio/media-processing/${encodeURIComponent(upload.processingJobId)}/${action}`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          (await errorMessage(response, "Cloudflare Stream status could not be refreshed."))
            .message,
        );
      }
      setMessage(mediaProcessingMessage(upload.title, await response.json()));
      await loadUploads();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Cloudflare Stream status could not be refreshed.",
      );
    } finally {
      setWorking(false);
    }
  };

  const saveRightsRevision = async (upload: UploadSummary, draft: RightsDraft) => {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/rights`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: Number(upload.rightsDeclarationVersion ?? 1),
            ...draft,
          }),
        },
      );
      if (!response.ok) {
        throw new Error(
          (await errorMessage(response, "The rights declaration could not be saved.")).message,
        );
      }
      setRightsDrafts((current) => {
        const next = { ...current };
        delete next[upload.id];
        return next;
      });
      setMessage(
        `${upload.title} has a new immutable rights declaration. Its master remains draft-only until you explicitly process it for the public founding preview.`,
      );
      await loadUploads();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The rights declaration could not be saved.",
      );
    } finally {
      setWorking(false);
    }
  };

  const updateRightsDraft = (upload: UploadSummary, change: Partial<RightsDraft>) => {
    const fallback: RightsDraft = {
      rightsOwner: upload.rightsOwner ?? upload.manufacturerName,
      rightsConfirmed: Boolean(upload.rightsConfirmed),
      musicRightsStatus: upload.musicRightsStatus ?? "unconfirmed",
      publicReleaseConfirmed: Boolean(upload.publicReleaseConfirmed),
      commercialDisclosure: upload.commercialDisclosure ?? "",
    };
    setRightsDrafts((current) => ({
      ...current,
      [upload.id]: { ...fallback, ...current[upload.id], ...change },
    }));
  };
  function requestPause() {
    pauseRequested.current = true;
    setMessage("Pausing after the current verified part…");
  }

  return {
    error,
    message,
    beginUpload,
    channelId,
    selectChannel,
    working,
    chooseFile,
    file,
    targetMediaId,
    chooseTarget,
    matchingTargetCandidates,
    rightsOwner,
    setRightsOwner,
    title,
    setTitle,
    synopsis,
    setSynopsis,
    contentCategory,
    setContentCategory,
    modelNames,
    setModelNames,
    selectedChannel,
    commercialDisclosure,
    setCommercialDisclosure,
    musicRightsStatus,
    setMusicRightsStatus,
    rightsConfirmed,
    setRightsConfirmed,
    publicReleaseConfirmed,
    setPublicReleaseConfirmed,
    progress,
    canPause,
    requestPause,
    setMessage,
    loading,
    uploads,
    rightsDrafts,
    setWorking,
    setError,
    activeUploadId,
    updateRightsDraft,
    saveRightsRevision,
    attachUpload,
    validateArchiveFromQueue,
    approvePublicPreview,

    loadUploads,
    reconcileStream,
    reverifyArchive,
    resumeFromRow,
    abortUpload,
  };
}
