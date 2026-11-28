import { retainOriginal } from "./original-upload-pipeline";
import { Upload } from "tus-js-client";
import {
  inferredVideoMimeType,
  isUploadAbortError,
  titleFromVideoFilename,
  type PrivateMediaMetadata,
  type UploadProgress,
  type UploadableVideo,
} from "./media-upload-pipeline";

export { titleFromVideoFilename };

export type DirectStreamMetadata = PrivateMediaMetadata & {
  format?: "film" | "story";
  channelSlug: string;
  durationSeconds: number;
  width: number | null;
  height: number | null;
  orientation: "landscape" | "portrait" | "square";
};

export type DirectStreamUploadResult = {
  uploadId: string;
  mediaId: string;
  assetId: string;
  providerAssetId: string;
  title: string;
  status: "processing_private";
  metadataNotice?: string;
};

export type DirectStreamQueueResult =
  | { index: number; fileName: string; ok: true; result: DirectStreamUploadResult }
  | { index: number; fileName: string; ok: false; error: string; cancelled?: true };

export type DirectStreamPipelineOptions = {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  onProgress?: (progress: UploadProgress) => void;
  onSession?: (session: DirectUploadSession) => void;
  transfer?: (
    file: UploadableVideo,
    session: DirectUploadSession,
    options: DirectStreamPipelineOptions,
  ) => Promise<void>;
};

export type DirectUploadSession = {
  id: string;
  assetId: string;
  mediaId: string;
  title: string;
  filename: string;
  byteSize: number;
  clientFingerprintSha256: string;
  status: string;
  providerAssetId: string;
  uploadUrl: string;
  expiresAt: string;
  chunkSize: number;
  transferComplete: boolean;
  canonicalMetadataReused?: boolean;
};

const DEFAULT_CHUNK_SIZE = 52_428_800;
const DEFAULT_CONCURRENCY = 3;
const RETRY_DELAYS = [0, 1_000, 3_000, 5_000, 10_000, 20_000];

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("The upload was cancelled.", "AbortError");
}

function safeStorageGet(storage: DirectStreamPipelineOptions["storage"], key: string) {
  try {
    return storage?.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function safeStorageSet(
  storage: DirectStreamPipelineOptions["storage"],
  key: string,
  value: string,
) {
  try {
    storage?.setItem(key, value);
  } catch {
    // The server-side idempotency record still protects this upload when storage is unavailable.
  }
}

function safeStorageRemove(storage: DirectStreamPipelineOptions["storage"], key: string) {
  try {
    storage?.removeItem(key);
  } catch {
    // A stale local key is harmless because the server validates its request digest.
  }
}

async function apiProblemDetails(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as {
      code?: string;
      error?: string | { message?: string };
      message?: string;
    };
    const stringError = typeof payload.error === "string" ? payload.error : "";
    return {
      code: payload.code ?? stringError,
      message:
        (typeof payload.error === "object" ? payload.error?.message : "") ||
        payload.message ||
        stringError ||
        fallback,
    };
  } catch {
    return { code: "", message: fallback };
  }
}

function safeCloudflareUploadUrl(value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Cloudflare returned an invalid private upload address.");
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    !(
      hostname === "api.cloudflare.com" ||
      hostname === "upload.videodelivery.net" ||
      hostname.endsWith(".videodelivery.net")
    )
  ) {
    throw new Error("Cloudflare returned an invalid private upload address.");
  }
  return parsed.toString();
}

function transferWithTus(
  file: UploadableVideo,
  session: DirectUploadSession,
  options: DirectStreamPipelineOptions,
) {
  const chunkSize =
    Number.isSafeInteger(session.chunkSize) && session.chunkSize >= 5_242_880
      ? session.chunkSize
      : DEFAULT_CHUNK_SIZE;
  const uploadUrl = safeCloudflareUploadUrl(session.uploadUrl);
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const upload = new Upload(file as File, {
      uploadUrl,
      uploadSize: file.size,
      chunkSize,
      retryDelays: RETRY_DELAYS,
      removeFingerprintOnSuccess: true,
      onError: () => {
        if (settled) return;
        settled = true;
        options.signal?.removeEventListener("abort", abort);
        reject(
          new Error(
            "The private Cloudflare transfer was interrupted. Retry this file to resume from its last confirmed byte.",
          ),
        );
      },
      onProgress: (uploaded, total) => {
        const percent = total > 0 ? Math.min(99, Math.round((uploaded / total) * 100)) : 0;
        options.onProgress?.({
          stage: "uploading",
          percent,
          message: `${percent}% transferred directly to private Cloudflare Stream`,
        });
      },
      onSuccess: () => {
        if (settled) return;
        settled = true;
        options.signal?.removeEventListener("abort", abort);
        resolve();
      },
    });
    const abort = () => {
      if (settled) return;
      settled = true;
      void upload
        .abort()
        .finally(() => reject(new DOMException("The upload was cancelled.", "AbortError")));
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) abort();
    else upload.start();
  });
}

export async function uploadOneDirectStreamMedia(
  file: UploadableVideo,
  metadata: DirectStreamMetadata,
  options: DirectStreamPipelineOptions = {},
): Promise<DirectStreamUploadResult> {
  const fetcher = options.fetcher ?? fetch;
  const progress = (value: UploadProgress) => options.onProgress?.(value);
  throwIfAborted(options.signal);
  progress({
    stage: "fingerprint",
    percent: 0,
    message: "Matching this original to a resumable session…",
  });
  const retained = await retainOriginal(
    file,
    { kind: "channel", id: metadata.channelId },
    {
      fetcher,
      storage: options.storage,
      signal: options.signal,
      onProgress: (value) =>
        progress(
          value.stage === "complete" ? { ...value, stage: "verifying", percent: 95 } : value,
        ),
    },
  );
  const clientFingerprintSha256 = retained.clientFingerprintSha256;
  const requestBody = JSON.stringify({
    originalId: retained.originalId,
    channelId: metadata.channelId,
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
    durationSeconds: metadata.durationSeconds,
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    orientation: metadata.orientation,
  });
  const storageKey = `tngo:stream-upload:${metadata.channelSlug}:${file.size}:${encodeURIComponent(file.name)}:${clientFingerprintSha256}`;
  let idempotencyKey = safeStorageGet(options.storage, storageKey);
  if (!idempotencyKey) {
    idempotencyKey = crypto.randomUUID();
    safeStorageSet(options.storage, storageKey, idempotencyKey);
  }

  progress({
    stage: "session",
    percent: 95,
    message: "Preparing private playback from the retained original…",
  });
  const openSession = (key: string) =>
    fetcher(
      `/api/brand-studio/channels/${encodeURIComponent(metadata.channelSlug)}/stream-uploads`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: requestBody,
        signal: options.signal,
      },
    );
  let sessionResponse = await openSession(idempotencyKey);
  if (!sessionResponse.ok) {
    const problem = await apiProblemDetails(sessionResponse, "The private upload could not start.");
    if (problem.code === "DIRECT_UPLOAD_EXPIRED" || problem.code === "DIRECT_PROCESSING_FAILED") {
      safeStorageRemove(options.storage, storageKey);
      idempotencyKey = crypto.randomUUID();
      safeStorageSet(options.storage, storageKey, idempotencyKey);
      sessionResponse = await openSession(idempotencyKey);
      if (!sessionResponse.ok) {
        const retryProblem = await apiProblemDetails(
          sessionResponse,
          "The private upload could not start.",
        );
        throw new Error(retryProblem.message);
      }
    } else {
      throw new Error(problem.message);
    }
  }
  const sessionPayload = (await sessionResponse.json()) as { upload?: DirectUploadSession };
  const session = sessionPayload.upload;
  if (
    !session ||
    Number(session.byteSize) !== file.size ||
    session.clientFingerprintSha256 !== clientFingerprintSha256 ||
    !/^[a-f0-9]{32}$/i.test(session.providerAssetId)
  ) {
    throw new Error("The private upload session does not match the selected original.");
  }
  options.onSession?.(session);
  if (session.canonicalMetadataReused) {
    progress({
      stage: "session",
      percent: 0,
      message: `Resuming the saved private transfer and its existing metadata: “${session.title}”.`,
    });
  }

  if (!session.transferComplete) {
    try {
      await (options.transfer ?? transferWithTus)(file, session, options);
    } catch (reason) {
      if (isUploadAbortError(reason)) {
        try {
          const cancelled = await fetcher(
            `/api/brand-studio/channels/${encodeURIComponent(metadata.channelSlug)}/stream-uploads/${encodeURIComponent(session.id)}`,
            { method: "DELETE", headers: { accept: "application/json" } },
          );
          if (cancelled.ok) safeStorageRemove(options.storage, storageKey);
        } catch {
          // Retain the resumable key when server-side cleanup cannot be confirmed.
        }
      }
      throw reason;
    }
  }
  throwIfAborted(options.signal);
  progress({
    stage: "processing",
    percent: 100,
    message: "Transfer reached 100%. Confirming it with TNGO…",
  });

  let completionResponse: Response;
  try {
    completionResponse = await fetcher(
      `/api/brand-studio/channels/${encodeURIComponent(metadata.channelSlug)}/stream-uploads/${encodeURIComponent(session.id)}/complete`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerAssetId: session.providerAssetId }),
        signal: options.signal,
      },
    );
  } catch (reason) {
    if (isUploadAbortError(reason)) throw reason;
    throw new Error(
      "Cloudflare received the transfer, but TNGO could not confirm it yet. Retry this file; the completed bytes will not be sent again.",
    );
  }
  if (!completionResponse.ok) {
    const problem = await apiProblemDetails(
      completionResponse,
      "Cloudflare received the transfer, but TNGO could not confirm it yet. Retry this file; the completed bytes will not be sent again.",
    );
    throw new Error(problem.message);
  }

  let completion: {
    upload?: { id?: unknown; providerAssetId?: unknown; status?: unknown; safeToClose?: unknown };
  };
  try {
    completion = (await completionResponse.json()) as typeof completion;
  } catch {
    throw new Error(
      "Cloudflare received the transfer, but TNGO could not verify the acknowledgement. Retry this file; the completed bytes will not be sent again.",
    );
  }
  const completedUpload = completion.upload;
  if (
    completedUpload?.id !== session.id ||
    completedUpload.providerAssetId !== session.providerAssetId ||
    completedUpload.safeToClose !== true ||
    !new Set(["processing", "ready"]).has(String(completedUpload.status ?? ""))
  ) {
    if (new Set(["provider_error", "failed"]).has(String(completedUpload?.status ?? ""))) {
      safeStorageRemove(options.storage, storageKey);
      throw new Error(
        "Cloudflare received the film but could not prepare it. Start the original again to create a fresh private transfer.",
      );
    }
    throw new Error(
      "Cloudflare received the transfer, but TNGO could not verify the acknowledgement. Retry this file; the completed bytes will not be sent again.",
    );
  }

  safeStorageRemove(options.storage, storageKey);
  progress({
    stage: "complete",
    percent: 100,
    message: "Original retained. Private encoding continues in the background.",
  });
  return {
    uploadId: session.id,
    mediaId: session.mediaId,
    assetId: session.assetId,
    providerAssetId: session.providerAssetId,
    title: session.title,
    status: "processing_private",
    metadataNotice: session.canonicalMetadataReused
      ? `Resumed the existing private record “${session.title}”. Review or revise its metadata and rights in Studio after processing.`
      : undefined,
  };
}

export async function uploadDirectStreamQueue(
  queue: Array<{ file: UploadableVideo; metadata: DirectStreamMetadata }>,
  options: DirectStreamPipelineOptions & {
    concurrency?: number;
    onFileProgress?: (index: number, progress: UploadProgress) => void;
    onFileSession?: (index: number, session: DirectUploadSession) => void;
    uploadOne?: typeof uploadOneDirectStreamMedia;
  } = {},
) {
  const results = new Array<DirectStreamQueueResult>(queue.length);
  const concurrency = Math.max(
    1,
    Math.min(
      DEFAULT_CONCURRENCY,
      Math.floor(options.concurrency ?? DEFAULT_CONCURRENCY),
      queue.length,
    ),
  );
  let cursor = 0;
  const uploadOne = options.uploadOne ?? uploadOneDirectStreamMedia;
  const worker = async () => {
    while (cursor < queue.length) {
      if (options.signal?.aborted) return;
      const index = cursor;
      cursor += 1;
      const entry = queue[index];
      try {
        const result = await uploadOne(entry.file, entry.metadata, {
          ...options,
          onProgress: (value) => options.onFileProgress?.(index, value),
          onSession: (session) => options.onFileSession?.(index, session),
        });
        results[index] = { index, fileName: entry.file.name, ok: true, result };
      } catch (reason) {
        if (isUploadAbortError(reason)) {
          results[index] = {
            index,
            fileName: entry.file.name,
            ok: false,
            error: "Cancelled before private processing was acknowledged.",
            cancelled: true,
          };
          return;
        }
        results[index] = {
          index,
          fileName: entry.file.name,
          ok: false,
          error: reason instanceof Error ? reason.message : "The private transfer failed.",
        };
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  for (let index = 0; index < queue.length; index += 1) {
    if (!results[index]) {
      results[index] = {
        index,
        fileName: queue[index].file.name,
        ok: false,
        error: "Cancelled before this private transfer started.",
        cancelled: true,
      };
    }
  }
  return results;
}
