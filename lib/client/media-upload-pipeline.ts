export type UploadableVideo = Pick<File, "name" | "size" | "type" | "slice">;

export type PrivateMediaMetadata = {
  channelId: string;
  title: string;
  synopsis?: string;
  contentCategory: string;
  modelNames?: string[];
  rightsOwner: string;
  rightsConfirmed: boolean;
  musicRightsStatus: "unconfirmed" | "none" | "owned" | "licensed";
  publicReleaseConfirmed: boolean;
  commercialDisclosure: string;
  processPrivately?: boolean;
};

export type UploadProgress = {
  stage:
    | "fingerprint"
    | "session"
    | "uploading"
    | "completing"
    | "verifying"
    | "attaching"
    | "processing"
    | "complete";
  percent: number;
  message: string;
};

type UploadDetail = {
  id: string;
  assetId: string;
  targetMediaId: string;
  byteSize: number;
  partSize: number;
  totalParts: number;
  clientFingerprintSha256: string;
  uploadedParts: Array<{ partNumber: number; byteSize: number }>;
};

export type PrivateUploadResult = {
  uploadId: string;
  mediaId: string;
  assetId: string;
  title: string;
  status: "processing_private" | "archived_private" | "awaiting_rights";
};

export type QueueUploadResult =
  | { fileName: string; ok: true; result: PrivateUploadResult }
  | { fileName: string; ok: false; error: string };

type PipelineOptions = {
  fetcher?: typeof fetch;
  wait?: (milliseconds: number) => Promise<void>;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  onProgress?: (progress: UploadProgress) => void;
};

export function inferredVideoMimeType(file: Pick<UploadableVideo, "name" | "type">) {
  if (file.type) return file.type.toLowerCase();
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "mov") return "video/quicktime";
  if (extension === "m4v") return "video/x-m4v";
  if (extension === "webm") return "video/webm";
  if (extension === "mkv") return "video/x-matroska";
  return "video/mp4";
}

export function titleFromVideoFilename(filename: string) {
  const title = filename
    .replace(/\.(?:mp4|mov|m4v|webm|mkv)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return title || "Official channel film";
}

async function sha256Hex(bytes: BufferSource) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function fileResumeFingerprint(file: UploadableVideo) {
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
      new Uint8Array(await file.slice(offset, offset + sampleSize).arrayBuffer()),
    ),
  );
  const metadata = new TextEncoder().encode(`${file.size}:${offsets.join(",")}:`);
  const sample = new Uint8Array(
    metadata.byteLength + chunks.reduce((total, chunk) => total + chunk.byteLength, 0),
  );
  sample.set(metadata);
  let cursor = metadata.byteLength;
  for (const chunk of chunks) {
    sample.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return sha256Hex(sample);
}

async function apiProblem(response: Response, fallback: string) {
  return (await apiProblemDetails(response, fallback)).message;
}

async function apiProblemDetails(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as {
      code?: string;
      error?: string | { message?: string };
      message?: string;
    };
    const message = typeof payload.error === "object" && payload.error?.message
      ? payload.error.message
      : payload.message || fallback;
    return { code: payload.code ?? "", message };
  } catch {
    return { code: "", message: fallback };
  }
}

async function requireJson<T>(response: Response, fallback: string) {
  if (!response.ok) throw new Error(await apiProblem(response, fallback));
  return (await response.json()) as T;
}

export async function uploadOnePrivateMedia(
  file: UploadableVideo,
  metadata: PrivateMediaMetadata,
  options: PipelineOptions = {},
): Promise<PrivateUploadResult> {
  const fetcher = options.fetcher ?? fetch;
  const wait = options.wait ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const progress = (value: UploadProgress) => options.onProgress?.(value);
  progress({ stage: "fingerprint", percent: 0, message: "Checking the original file…" });
  const clientFingerprintSha256 = await fileResumeFingerprint(file);
  const requestBody = JSON.stringify({
    channelId: metadata.channelId,
    canonicalMode: "create",
    title: metadata.title.trim(),
    synopsis: metadata.synopsis?.trim() ?? "",
    contentCategory: metadata.contentCategory,
    modelNames: metadata.modelNames ?? [],
    language: "en",
    rightsOwner: metadata.rightsOwner.trim(),
    rightsConfirmed: metadata.rightsConfirmed,
    musicRightsStatus: metadata.musicRightsStatus,
    publicReleaseConfirmed: metadata.publicReleaseConfirmed,
    territory: "worldwide",
    commercialDisclosure: metadata.commercialDisclosure.trim(),
    filename: file.name,
    mimeType: inferredVideoMimeType(file),
    byteSize: file.size,
    clientFingerprintSha256,
  });
  const requestSha256 = await sha256Hex(new TextEncoder().encode(requestBody));
  const storageKey = `tngo:brand-upload:create:${requestSha256}`;
  let idempotencyKey = options.storage?.getItem(storageKey) ?? "";
  if (!idempotencyKey) {
    idempotencyKey = crypto.randomUUID();
    options.storage?.setItem(storageKey, idempotencyKey);
  }

  progress({ stage: "session", percent: 0, message: "Opening a private upload session…" });
  const created = await requireJson<{ upload: UploadDetail }>(
    await fetcher("/api/studio/media-uploads", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: requestBody,
    }),
    "The private upload could not start.",
  );
  const detail = await requireJson<{ upload: UploadDetail }>(
    await fetcher(`/api/studio/media-uploads/${encodeURIComponent(created.upload.id)}`, {
      cache: "no-store",
    }),
    "The private upload session could not be opened.",
  );
  const upload = detail.upload;
  if (
    Number(upload.byteSize) !== file.size ||
    upload.clientFingerprintSha256 !== clientFingerprintSha256
  ) {
    throw new Error("The selected file does not match this resumable upload session.");
  }

  const accepted = new Set(upload.uploadedParts.map((part) => Number(part.partNumber)));
  let uploadedBytes = upload.uploadedParts.reduce(
    (total, part) => total + Number(part.byteSize),
    0,
  );
  for (let partNumber = 1; partNumber <= upload.totalParts; partNumber += 1) {
    if (accepted.has(partNumber)) continue;
    const start = (partNumber - 1) * upload.partSize;
    const end = Math.min(start + upload.partSize, file.size);
    const chunk = file.slice(start, end);
    let response: Response | null = null;
    let partError = `Part ${partNumber} could not be uploaded.`;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      response = await fetcher(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/parts/${partNumber}`,
        {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body: chunk,
        },
      );
      if (response.ok) break;
      const problem = await apiProblemDetails(response.clone(), partError);
      partError = problem.message;
      const retryable = response.status === 429 || response.status >= 500 || problem.code === "UPLOAD_PART_BUSY";
      if (!retryable) break;
      await wait(500 * 2 ** attempt);
    }
    if (!response?.ok) {
      throw new Error(partError);
    }
    uploadedBytes += end - start;
    progress({
      stage: "uploading",
      percent: Math.min(95, (uploadedBytes / file.size) * 95),
      message: `Uploading verified part ${partNumber} of ${upload.totalParts}…`,
    });
  }

  progress({ stage: "completing", percent: 96, message: "Completing the private R2 archive…" });
  await requireJson(
    await fetcher(`/api/studio/media-uploads/${encodeURIComponent(upload.id)}/complete`, {
      method: "POST",
    }),
    "The private archive could not be completed.",
  );

  let processingStatus = "";
  for (let pass = 0; pass < 500; pass += 1) {
    const verified = await requireJson<{
      upload: { status: string };
      verification?: { complete?: boolean; verifiedParts?: number; totalParts?: number };
      processingStatus?: string;
    }>(
      await fetcher(`/api/studio/media-uploads/${encodeURIComponent(upload.id)}/verify-archive`, {
        method: "POST",
      }),
      "The private archive could not be validated.",
    );
    processingStatus = verified.processingStatus ?? processingStatus;
    if (verified.upload.status === "archive_validated" || verified.verification?.complete) break;
    progress({
      stage: "verifying",
      percent: 97,
      message: `Validating archived part ${verified.verification?.verifiedParts ?? 0} of ${verified.verification?.totalParts ?? upload.totalParts}…`,
    });
    if (pass === 499) throw new Error("Archive validation did not finish safely.");
  }

  progress({ stage: "attaching", percent: 98, message: "Attaching the verified private master…" });
  const attached = await requireJson<{
    media: { id: string; assetId: string; processingJobId?: string };
  }>(
    await fetcher(
      `/api/studio/official-channel-media/${encodeURIComponent(upload.targetMediaId)}/attach-upload`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ uploadId: upload.id }),
      },
    ),
    "The verified master could not be attached.",
  );

  const rightsReady = processingStatus !== "blocked_rights";
  if (metadata.processPrivately && rightsReady && attached.media.processingJobId) {
    progress({ stage: "processing", percent: 99, message: "Starting private Stream processing…" });
    await requireJson(
      await fetcher(
        `/api/studio/media-processing/${encodeURIComponent(attached.media.processingJobId)}/submit`,
        { method: "POST" },
      ),
      "The master is safe in R2, but private Stream processing could not start.",
    );
  }

  options.storage?.removeItem(storageKey);
  progress({
    stage: "complete",
    percent: 100,
    message: metadata.processPrivately && rightsReady
      ? "Private Stream processing started. Nothing was published or syndicated."
      : "Private archive complete. TNGO Operations can review the next step.",
  });
  const status = metadata.processPrivately && rightsReady
    ? "processing_private"
    : rightsReady
      ? "archived_private"
      : "awaiting_rights";
  return {
    uploadId: upload.id,
    mediaId: upload.targetMediaId,
    assetId: attached.media.assetId,
    title: metadata.title,
    status,
  };
}

export async function uploadPrivateMediaQueue(
  entries: Array<{ file: UploadableVideo; metadata: PrivateMediaMetadata }>,
  options: PipelineOptions & { onFileProgress?: (index: number, progress: UploadProgress) => void } = {},
) {
  const results: QueueUploadResult[] = [];
  for (const [index, entry] of entries.entries()) {
    try {
      const result = await uploadOnePrivateMedia(entry.file, entry.metadata, {
        ...options,
        onProgress: (value) => options.onFileProgress?.(index, value),
      });
      results.push({ fileName: entry.file.name, ok: true, result });
    } catch (reason) {
      results.push({
        fileName: entry.file.name,
        ok: false,
        error: reason instanceof Error ? reason.message : "The upload failed.",
      });
    }
  }
  return results;
}
