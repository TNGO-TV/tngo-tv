"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  launchManufacturerById,
  launchManufacturerChannels,
} from "../../../lib/domain/manufacturer-channels";
import {
  jitteredUploadBackoff,
  retryAfterMilliseconds,
} from "../../../lib/client/media-upload-pipeline";

type UploadSummary = {
  id: string;
  channelId: string;
  targetMediaId?: string | null;
  intakeSource?: string;
  assetId: string;
  manufacturerName: string;
  channelName?: string;
  channelVerification?: string;
  title: string;
  contentCategory: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  clientFingerprintSha256: string;
  uploadedBytes: number;
  partSize: number;
  totalParts: number;
  uploadedParts: number | Array<{ partNumber: number }>;
  status: string;
  failureCode?: string | null;
  archiveVerificationStatus?: string;
  archiveVerifiedAt?: string | null;
  rightsConfirmed?: number;
  rightsOwner?: string;
  musicRightsStatus?: string;
  publicReleaseConfirmed?: number;
  commercialDisclosure?: string;
  rightsDeclarationVersion?: number;
  assetStatus?: string;
  providerAssetId?: string | null;
  streamAccessPolicy?: string;
  processingJobId?: string | null;
  processingStatus?: string | null;
  processingProvider?: string | null;
  processingErrorCode?: string | null;
  directStream?: number;
  attachedMediaId?: string | null;
  attachedMediaTitle?: string | null;
  attachedInclusionStatus?: string | null;
  attachedReleaseStatus?: string | null;
  attachedReleaseVersion?: number | null;
  expiresAt?: string;
  createdAt?: string;
};

type OfficialMediaCandidate = {
  id: string;
  channelId: string;
  title: string;
  collection: string;
  mimeType: string;
  byteSize: number | null;
  archiveAssetId: string | null;
  inclusionStatus: string;
  releaseStatus: string;
  releaseVersion: number;
};

type UploadDetail = UploadSummary & {
  uploadedParts: Array<{ partNumber: number; byteSize: number; sha256: string }>;
};

type RightsDraft = {
  rightsOwner: string;
  rightsConfirmed: boolean;
  musicRightsStatus: string;
  publicReleaseConfirmed: boolean;
  commercialDisclosure: string;
};

const categories = [
  ["product_overview", "Product overview"],
  ["setup", "Setup and familiarisation"],
  ["cleaning", "Cleaning"],
  ["maintenance", "Maintenance"],
  ["safety_101", "Firearms 101 / Safety"],
  ["promotion", "Promotion"],
  ["event", "Event"],
  ["behind_the_scenes", "Behind the scenes"],
];

function display(value: string) {
  return value.replaceAll("_", " ");
}

function formatBytes(value: number) {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${value} bytes`;
}

function inferredMimeType(file: File) {
  if (file.type) return file.type;
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "mov") return "video/quicktime";
  if (extension === "m4v") return "video/x-m4v";
  if (extension === "webm") return "video/webm";
  if (extension === "mkv") return "video/x-matroska";
  return "video/mp4";
}

async function errorMessage(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as { error?: string; message?: string };
    return { code: payload.error ?? "", message: payload.message ?? fallback };
  } catch {
    return { code: "", message: fallback };
  }
}

async function fileResumeFingerprint(file: File) {
  const sampleSize = Math.min(1024 * 1024, file.size);
  const offsets = Array.from(
    new Set([
      0,
      Math.max(0, Math.floor((file.size - sampleSize) / 2)),
      Math.max(0, file.size - sampleSize),
    ]),
  );
  const chunks = await Promise.all(
    offsets.map(async (offset) =>
      new Uint8Array(await file.slice(offset, offset + sampleSize).arrayBuffer())),
  );
  const metadata = new TextEncoder().encode(`${file.size}:${offsets.join(",")}:`);
  const sample = new Uint8Array(
    metadata.byteLength + chunks.reduce((total, chunk) => total + chunk.byteLength, 0),
  );
  sample.set(metadata, 0);
  let cursor = metadata.byteLength;
  for (const chunk of chunks) {
    sample.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", sample));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function requestFingerprint(payload: string) {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload)),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function MediaIntakePage() {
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
  const [targetMediaId, setTargetMediaId] = useState("");
  const [channelId, setChannelId] = useState<string>(launchManufacturerChannels[0].id);
  const [title, setTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [contentCategory, setContentCategory] = useState("product_overview");
  const [modelNames, setModelNames] = useState("");
  const [rightsOwner, setRightsOwner] = useState<string>(launchManufacturerChannels[0].name);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [musicRightsStatus, setMusicRightsStatus] = useState("unconfirmed");
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(false);
  const [commercialDisclosure, setCommercialDisclosure] = useState<string>(
    launchManufacturerChannels[0].defaultDisclosure,
  );

  const selectedChannel =
    launchManufacturerById(channelId) ?? launchManufacturerChannels[0];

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
    const payload = (await response.json()) as { uploads: UploadSummary[]; candidates: OfficialMediaCandidate[] };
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

  const uploadPart = async (
    upload: UploadDetail,
    selectedFile: File,
    partNumber: number,
  ) => {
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
        response.status === 429 ||
        response.status >= 500 ||
        problem.code === "UPLOAD_PART_BUSY";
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
        const retryable = response.status === 429 || response.status >= 500 ||
          (response.status === 409 && problem.code === "ARCHIVE_VERIFICATION_BUSY");
        if (!retryable || pass === 499) throw new Error(problem.message);
        stallCount += 1;
        await new Promise((resolve) => window.setTimeout(
          resolve,
          retryAfterMilliseconds(response) ?? jitteredUploadBackoff(stallCount),
        ));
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
      await new Promise((resolve) => window.setTimeout(
        resolve,
        retryAfterMilliseconds(response) ?? jitteredUploadBackoff(stallCount),
      ));
    }
    throw new Error("Archive validation did not finish within the safe retry window.");
  };

  const continueUpload = async (summary: UploadSummary, selectedFile: File) => {
    if (selectedFile.size !== Number(summary.byteSize)) {
      throw new Error("Select the same original master: its file size does not match this session.");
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
      setProgress(Math.min(100, acceptedBytes / upload.byteSize * 100));

      setCanPause(true);
      for (let partNumber = 1; partNumber <= upload.totalParts; partNumber += 1) {
        if (accepted.has(partNumber)) continue;
        if (pauseRequested.current) {
          setMessage("Upload paused safely. Reselect the same file when you are ready to continue.");
          return "paused" as const;
        }
        setMessage(`Uploading part ${partNumber} of ${upload.totalParts}…`);
        await uploadPart(upload, selectedFile, partNumber);
        acceptedBytes += Math.min(
          upload.partSize,
          upload.byteSize - (partNumber - 1) * upload.partSize,
        );
        setProgress(Math.min(100, acceptedBytes / upload.byteSize * 100));
      }
      setCanPause(false);

      setMessage("Completing the private archive…");
      const completeResponse = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/complete`,
        { method: "POST" },
      );
      if (!completeResponse.ok) {
        throw new Error(
          (await errorMessage(completeResponse, "The media master could not be completed.")).message,
        );
      }
      await completeResponse.json();
      setMessage("Re-hashing every archived part against the immutable upload manifest…");
      const validated = await validateArchive({ ...summary, id: upload.id, totalParts: upload.totalParts });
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
          (await errorMessage(attachResponse, "The validated master could not be attached.")).message,
        );
      }
      const attached = (await attachResponse.json()) as {
        media?: { processingJobId?: string; processingStatus?: string };
      };
      if (
        validated.processingStatus !== "blocked_rights" &&
        attached.media?.processingJobId
      ) {
        setMessage("Submitting the private master to Cloudflare Stream…");
        const streamResponse = await fetch(
          `/api/studio/media-processing/${encodeURIComponent(attached.media.processingJobId)}/submit`,
          { method: "POST" },
        );
        if (!streamResponse.ok) {
          throw new Error(
            (await errorMessage(
              streamResponse,
              "The master is safe in R2, but private Stream processing could not start.",
            )).message,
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
        canonicalMode: targetMediaId ? "existing" : "create",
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
      (!file || (
        candidate.mimeType === inferredMimeType(file) &&
        (candidate.byteSize === null || Number(candidate.byteSize) === file.size)
      )),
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
    ) return;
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
      setMessage(`${upload.title} passed archive re-verification and is ready for its next private intake step.`);
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The archived master could not be re-verified.");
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
      setError(reason instanceof Error ? reason.message : "The archived master could not be validated.");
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
        throw new Error((await errorMessage(response, "The archived master could not be attached.")).message);
      }
      setMessage(`${upload.title} is attached to its canonical official-channel film. It remains draft-only.`);
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The archived master could not be attached.");
    } finally {
      setWorking(false);
    }
  };

  const approvePublicPreview = async (upload: UploadSummary) => {
    if (!upload.attachedMediaId || !upload.attachedReleaseVersion) return;
    if (!window.confirm(`Approve “${upload.title}” for the public TNGO brand-channel preview?`)) return;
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
      setMessage(`${upload.title} is explicitly approved for the public brand-channel preview. Its signed TNGO player was verified before release.`);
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
        throw new Error((await errorMessage(response, "Cloudflare Stream status could not be refreshed.")).message);
      }
      const payload = (await response.json()) as { job?: { status?: string } };
      setMessage(
        payload.job?.status === "ready"
          ? `${upload.title} is ready in the TNGO player.`
          : `${upload.title} is still being prepared by Cloudflare Stream.`,
      );
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Cloudflare Stream status could not be refreshed.");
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
        throw new Error((await errorMessage(response, "The rights declaration could not be saved.")).message);
      }
      setRightsDrafts((current) => {
        const next = { ...current };
        delete next[upload.id];
        return next;
      });
      setMessage(`${upload.title} has a new immutable rights declaration. Its master remains draft-only until you explicitly process it for the public founding preview.`);
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The rights declaration could not be saved.");
    } finally {
      setWorking(false);
    }
  };

  const submitToStream = async (upload: UploadSummary) => {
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
        throw new Error((await errorMessage(response, "Cloudflare Stream did not accept the master.")).message);
      }
      setMessage(`${upload.title} was handed to private Cloudflare Stream processing. It remains unpublished and unsyndicated until a later owner approval.`);
      await loadUploads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Cloudflare Stream did not accept the master.");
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

  return (
    <main className="intakeShell">
      <aside className="intakeRail">
        <Link className="studioBrand" href="/" aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>STUDIO</span>
        </Link>
        <nav className="intakeNav" aria-label="Studio navigation">
          <Link href="/studio">Control room</Link>
          <Link href="/studio/migration">Cloud migration</Link>
          <Link href="/studio/media-review">Media review</Link>
          <Link className="current" href="/studio/intake">Media intake</Link>
          <Link href="/studio/enquiries">Brand enquiries</Link>
          <Link href="/tv">Living-room test</Link>
        </nav>
        <div className="intakeRailNote">
          <b>OWNER-ASSISTED INTAKE</b>
          <span>Brand access remains closed until official-channel identity is verified.</span>
        </div>
      </aside>

      <div className="intakeMain">
        <header className="intakeHeader">
          <div>
            <p>TNGO OPERATIONS ROOM · OWNED MEDIA</p>
            <h1>Official Channel Intake</h1>
          </div>
          <Link href="/studio">Return to control room</Link>
        </header>

        {error && <div className="intakeAlert error" role="alert">{error}</div>}
        {message && <div className="intakeAlert success" role="status">{message}</div>}

        <section className="intakeLead">
          <div>
            <p className="intakeKicker">POF USA · HARDY RIFLES · ARCHON FIREARMS · GRAYBOE RIFLE STOCKS</p>
            <h2>Original files in.<br />Owned archive first.</h2>
          </div>
          <div className="intakePrinciples">
            <article><b>01</b><span>Original MP4, MOV, M4V, WebM or MKV masters—never social-media downloads.</span></article>
            <article><b>02</b><span>Uploads resume in 8 MiB verified parts and remain private inside TNGO&apos;s R2 archive.</span></article>
            <article><b>03</b><span>Upload, processing and publication are separate approval tracks.</span></article>
          </div>
        </section>

        <section className="intakeGrid">
          <form className="intakePanel intakeForm" onSubmit={beginUpload}>
            <div className="intakePanelHead">
              <div><p className="intakeKicker">NEW MASTER</p><h2>Video and metadata</h2></div>
              <span>Maximum 20 GiB</span>
            </div>

            <div className="launchChannels" aria-label="Launch manufacturer channel">
              {launchManufacturerChannels.map((channel) => (
                <button
                  className={channel.id === channelId ? "selected" : ""}
                  type="button"
                  key={channel.id}
                  onClick={() => selectChannel(channel.id)}
                  disabled={working}
                  aria-pressed={channel.id === channelId}
                >
                  <span className={`launchLogo ${channel.logo.surface}`}><img src={channel.logo.compact} alt={channel.logo.alt} /></span>
                  <span><b>{channel.name}</b><small>{channel.pilotLabel}</small></span>
                </button>
              ))}
            </div>

            <label className="fileDrop">
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska,.mp4,.mov,.m4v,.webm,.mkv"
                onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
                disabled={working}
              />
              <b>{file ? file.name : "Choose original video master"}</b>
              <span>{file ? formatBytes(file.size) : "MP4 · MOV · M4V · WEBM · MKV"}</span>
            </label>

            <label>
              Canonical record
              <select
                value={targetMediaId}
                onChange={(event) => chooseTarget(event.target.value)}
                disabled={working || !file}
              >
                <option value="">
                  {!file
                    ? "Choose the original file first"
                    : "Create a new private official-channel film"}
                </option>
                {matchingTargetCandidates.map((candidate) => (
                  <option value={candidate.id} key={candidate.id}>
                    {candidate.collection} · {candidate.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="fieldPair">
              <label>Official channel<select value={channelId} onChange={(event) => selectChannel(event.target.value)}>{launchManufacturerChannels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select></label>
              <label>Rights owner<input value={rightsOwner} onChange={(event) => setRightsOwner(event.target.value)} maxLength={160} required /></label>
            </div>
            <label>Viewer title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required /></label>
            <label>Synopsis<textarea value={synopsis} onChange={(event) => setSynopsis(event.target.value)} rows={4} maxLength={4000} /></label>
            <div className="fieldPair">
              <label>Subject category<select value={contentCategory} onChange={(event) => setContentCategory(event.target.value)}>{categories.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
              <label>Product/models<input value={modelNames} onChange={(event) => setModelNames(event.target.value)} placeholder="Model names, separated by commas" /></label>
            </div>

            <div className="lockedOrigin">
              <span>VIEWER IDENTITY PREVIEW</span>
              <div className="brandIdentity"><span className={`brandIdentityLogo ${selectedChannel.logo.surface}`}><img src={selectedChannel.logo.compact} alt={selectedChannel.logo.alt} /></span><b>{selectedChannel.name}</b><em>✓ TNGO VERIFIED BRAND</em></div>
              <p>The authentic brand mark stays separate from the TNGO Verified Brand badge. The brand name and official-channel authorship remain visible on every item.</p>
            </div>

            {selectedChannel.relationshipDisclosure && (
              <div className="relationshipDisclosure">
                <span>RELATED-PARTY DISCLOSURE</span>
                <p>{selectedChannel.relationshipDisclosure}</p>
                <small>Recorded separately from official-channel authorship and TNGO editorial coverage.</small>
              </div>
            )}

            <label>Viewer-facing disclosure<textarea value={commercialDisclosure} onChange={(event) => setCommercialDisclosure(event.target.value)} rows={3} maxLength={2000} required /></label>
            <label>Music and audio rights<select value={musicRightsStatus} onChange={(event) => setMusicRightsStatus(event.target.value)}><option value="unconfirmed">Not yet confirmed</option><option value="none">No third-party music</option><option value="owned">Owned by rights holder</option><option value="licensed">Licensed for TNGO distribution</option></select></label>

            <label className="checkRow"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>Written authority covers TNGO hosting, transcoding and streaming.</span></label>
            <label className="checkRow"><input type="checkbox" checked={publicReleaseConfirmed} onChange={(event) => setPublicReleaseConfirmed(event.target.checked)} /><span>The rights holder confirms this version is approved for public release.</span></label>

            {working && <div className="uploadProgress" role="progressbar" aria-label="Master upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /><b>{progress.toFixed(0)}%</b></div>}
            <div className="formActions">
              <button type="submit" disabled={!file || !title.trim() || working}>{working ? "Uploading verified parts…" : "Start secure upload"}</button>
              {working && canPause && <button className="pauseButton" type="button" onClick={() => { pauseRequested.current = true; setMessage("Pausing after the current verified part…"); }}>Pause safely</button>}
            </div>
            <p className="intakeFoot">Rights selections are written to an immutable declaration. Internal provenance never replaces the viewer-facing brand name, official-channel authorship or separate TNGO Verified Brand badge.</p>
          </form>

          <div className="intakePanel queuePanel">
            <div className="intakePanelHead">
              <div><p className="intakeKicker">DURABLE QUEUE</p><h2>Master archive</h2></div>
              <span>{loading ? "—" : uploads.length} records</span>
            </div>
            {loading ? (
              <div className="queueEmpty" role="status"><b>Loading the durable queue…</b><span>Checking archived masters, rights declarations and Stream processing state.</span></div>
            ) : uploads.length ? (
              <div className="uploadQueue">
                {uploads.map((upload) => {
                  const uploadedPartCount = Array.isArray(upload.uploadedParts)
                    ? upload.uploadedParts.length
                    : Number(upload.uploadedParts ?? 0);
                  const percent = Math.min(100, Number(upload.uploadedBytes) / Math.max(1, Number(upload.byteSize)) * 100);
                  const resumable = new Set(["initiated", "uploading", "completing"]).has(upload.status);
                  const canReverifyArchive =
                    upload.status === "integrity_quarantined" &&
                    upload.failureCode === "archive_metadata_mismatch";
                  const selectedCandidate = upload.targetMediaId ?? "";
                  const canSubmit =
                    !upload.directStream &&
                    Boolean(upload.attachedMediaId) &&
                    Boolean(upload.processingJobId) &&
                    new Set(["awaiting_provider", "awaiting_public_approval", "provider_error", "failed"]).has(upload.processingStatus ?? "");
                  const canApprovePublic =
                    Boolean(upload.attachedMediaId) &&
                    ((upload.attachedInclusionStatus === "included_private" &&
                      upload.attachedReleaseStatus === "draft_only") ||
                      (upload.attachedInclusionStatus === "included_public" &&
                        upload.attachedReleaseStatus === "public_preview")) &&
                    upload.processingStatus === "ready" &&
                    upload.streamAccessPolicy === "signed_required";
                  const rightsDraft = rightsDraftFor(upload);
                  const rightsDraftValid =
                    new Set(["unconfirmed", "none", "owned", "licensed"]).has(rightsDraft.musicRightsStatus) &&
                    rightsDraft.rightsOwner.trim().length >= 2 &&
                    rightsDraft.commercialDisclosure.trim().length >= 2;
                  const canReviewRights =
                    new Set(["blocked_rights", "awaiting_archive_verification", "awaiting_provider", "awaiting_public_approval"]).has(upload.processingStatus ?? "") ||
                    (Boolean(upload.directStream) &&
                      upload.archiveVerificationStatus === "provider_managed" &&
                      upload.attachedInclusionStatus === "included_private" &&
                      upload.attachedReleaseStatus === "draft_only" &&
                      new Set(["processing", "ready", "provider_error"]).has(upload.processingStatus ?? ""));
                  return (
                    <article key={upload.id} className={activeUploadId === upload.id ? "active" : ""}>
                      <div className="queueTop"><span>{upload.manufacturerName} · {upload.channelVerification === "verified" ? "✓ verified brand" : "verification pending"}</span><i className={upload.status}>{display(upload.status)}</i></div>
                      <h3>{upload.title}</h3>
                      <p>{display(upload.contentCategory)} · {formatBytes(Number(upload.byteSize))}</p>
                      <div className="queueProgress"><i style={{ width: `${percent}%` }} /></div>
                      <small>{uploadedPartCount} / {upload.totalParts} verified parts</small>
                      {upload.processingStatus && <div className="processingState"><b>PROCESSING</b><span>{display(upload.processingStatus)}</span></div>}
                      {upload.processingErrorCode && <small className="queueErrorCode">Safe retry code: {upload.processingErrorCode}</small>}
                      {canReviewRights && (
                        <details className="rightsRevision">
                          <summary>Review rights declaration</summary>
                          <p>Confirm, correct or revoke these declarations while the film remains a private draft. Every save creates a new immutable revision.</p>
                          <label>Rights owner<input value={rightsDraft.rightsOwner} maxLength={160} onChange={(event) => updateRightsDraft(upload, { rightsOwner: event.target.value })} /></label>
                          <label>Canonical viewer disclosure<textarea value={rightsDraft.commercialDisclosure} maxLength={2000} rows={3} readOnly /></label>
                          <label>Music and audio rights<select value={rightsDraft.musicRightsStatus} onChange={(event) => updateRightsDraft(upload, { musicRightsStatus: event.target.value })}><option value="unconfirmed">Not yet confirmed</option><option value="none">No third-party music</option><option value="owned">Owned by rights holder</option><option value="licensed">Licensed for TNGO distribution</option></select></label>
                          <label className="checkRow"><input type="checkbox" checked={rightsDraft.rightsConfirmed} onChange={(event) => updateRightsDraft(upload, { rightsConfirmed: event.target.checked })} /><span>Written authority covers TNGO hosting, transcoding and streaming.</span></label>
                          <label className="checkRow"><input type="checkbox" checked={rightsDraft.publicReleaseConfirmed} onChange={(event) => updateRightsDraft(upload, { publicReleaseConfirmed: event.target.checked })} /><span>The rights holder confirms this exact version for the public founding preview.</span></label>
                          <button type="button" disabled={working || !rightsDraftValid} onClick={() => void saveRightsRevision(upload, rightsDraft)}>Save immutable declaration</button>
                        </details>
                      )}
                      {upload.attachedMediaId ? (
                        <div className="mediaAttachmentState">
                          <b>ATTACHED TO CANONICAL FILM</b>
                          <span>{upload.attachedMediaTitle}</span>
                        </div>
                      ) : upload.status === "archive_validated" && selectedCandidate ? (
                        <div className="mediaAttachmentControls">
                          <p>This master is locked to one canonical film. No filename or size guessing is used.</p>
                          <button type="button" disabled={working} onClick={() => void attachUpload(upload, selectedCandidate)}>Attach exact master</button>
                        </div>
                      ) : null}
                      {upload.status === "uploaded_unverified" && (
                        <button className="streamSubmit" type="button" disabled={working} onClick={() => void validateArchiveFromQueue(upload)}>
                          Validate archived parts
                        </button>
                      )}
                      {canApprovePublic && (
                        <button className="streamSubmit" type="button" disabled={working} onClick={() => void approvePublicPreview(upload)}>
                          Approve public preview
                        </button>
                      )}
                      {canSubmit && (
                        <button className="streamSubmit" type="button" disabled={working} onClick={() => void submitToStream(upload)}>
                          {upload.processingStatus === "provider_error" ? "Retry private Stream processing" : "Process privately in Stream"}
                        </button>
                      )}
                      {new Set(["submitting", "processing"]).has(upload.processingStatus ?? "") && (
                        <div className="streamRefresh"><small>{upload.processingStatus === "submitting" ? "The handoff is being confirmed. A stale submission is recovered after 15 minutes." : "Cloudflare Stream is preparing the adaptive TNGO rendition."} Status refreshes about every 90 seconds.</small><button type="button" disabled={working} onClick={() => upload.directStream ? void loadUploads() : void reconcileStream(upload)}>Refresh Stream status</button></div>
                      )}
                      {upload.processingStatus === "ready" && upload.streamAccessPolicy !== "signed_required" && (
                        <div className="streamRefresh">
                          <small>The rendition is ready. Confirm signed tngotv.com playback before public use.</small>
                          <button type="button" disabled={working} onClick={() => upload.directStream ? void loadUploads() : void reconcileStream(upload)}>Secure TNGO playback</button>
                        </div>
                      )}
                      {upload.processingStatus === "ready" && upload.streamAccessPolicy === "signed_required" && <small className="streamReady">TNGO PLAYER READY · SIGNED</small>}
                      {upload.directStream && upload.processingStatus === "provider_error" && <small className="queueErrorCode">Cloudflare could not prepare this film. Re-upload the original to open a fresh private Stream session.</small>}
                      {canReverifyArchive && (
                        <div className="queueActions">
                          <small>The stored master can be checked again against its canonical R2 metadata.</small>
                          <button type="button" disabled={working} onClick={() => void reverifyArchive(upload)}>Re-verify archive</button>
                        </div>
                      )}
                      {resumable && (
                        <div className="queueActions">
                          <label>Resume with original<input type="file" accept="video/*,.mkv" disabled={working} onChange={(event) => { const selected = event.target.files?.[0]; if (selected) void resumeFromRow(upload, selected); }} /></label>
                          <button type="button" disabled={working} onClick={() => void abortUpload(upload)}>Cancel</button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="queueEmpty"><b>No official-channel masters yet.</b><span>The first verified POF, Hardy, Archon or Grayboe upload will appear here and survive an interrupted browser session.</span></div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
