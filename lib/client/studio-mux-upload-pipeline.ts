import { retainOriginal } from "./original-upload-pipeline";
import {
  titleFromVideoFilename,
  type PrivateMediaMetadata,
  type UploadableVideo,
  type UploadProgress,
} from "./media-upload-pipeline";

export { titleFromVideoFilename };

export type StudioMuxMetadata = PrivateMediaMetadata & {
  format?: "film" | "story";
  channelSlug: string;
  durationSeconds: number;
  width: number | null;
  height: number | null;
  orientation: "landscape" | "portrait" | "square";
};

export type StudioMuxUploadResult = {
  uploadId: string;
  mediaId: string;
  assetId: string;
  title: string;
  status: "processing_private";
  metadataNotice?: string;
};

export type StudioMuxQueueResult =
  | { index: number; fileName: string; ok: true; result: StudioMuxUploadResult }
  | { index: number; fileName: string; ok: false; error: string; cancelled?: true };

export type StudioMuxPipelineOptions = {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  onFileProgress?: (index: number, progress: UploadProgress) => void;
};

/**
 * Brand Studio uploads: each original is retained in TNGO's R2 first (resumable), then Mux
 * ingests it from a short-lived signed source URL. Nothing is published by an upload.
 */
export async function uploadStudioMuxQueue(
  queue: Array<{ file: UploadableVideo; metadata: StudioMuxMetadata }>,
  options: StudioMuxPipelineOptions = {},
): Promise<StudioMuxQueueResult[]> {
  const results: StudioMuxQueueResult[] = [];
  const fetcher = options.fetcher ?? fetch;
  for (let index = 0; index < queue.length; index++) {
    const { file, metadata } = queue[index];
    try {
      if (options.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      const original = await retainOriginal(
        file,
        { kind: "channel", id: metadata.channelId },
        {
          fetcher,
          storage: options.storage,
          signal: options.signal,
          onProgress: (value) => options.onFileProgress?.(index, value),
        },
      );
      const storageKey = `tngo:mux:${metadata.channelSlug}:${original.originalId}`;
      let key: string | null = null;
      try {
        key = options.storage?.getItem(storageKey) ?? null;
      } catch {
        /* storage is optional */
      }
      if (!key) {
        key = `mux_${crypto.randomUUID()}`;
        try {
          options.storage?.setItem(storageKey, key);
        } catch {
          /* server still deduplicates originals */
        }
      }
      options.onFileProgress?.(index, { stage: "session", percent: 95, message: "Processing" });
      const response = await fetcher(
        `/api/brand-studio/channels/${encodeURIComponent(metadata.channelSlug)}/mux-uploads`,
        {
          method: "POST",
          signal: options.signal,
          headers: { "content-type": "application/json", "idempotency-key": key },
          body: JSON.stringify({
            ...metadata,
            originalId: original.originalId,
            filename: file.name,
            byteSize: file.size,
          }),
        },
      );
      const body = (await response.json()) as {
        upload?: { id: string; assetId: string; mediaId: string; status: string };
        message?: string;
      };
      if (!response.ok || !body.upload) throw new Error(body.message ?? "Upload unavailable.");
      options.onFileProgress?.(index, {
        stage: "complete",
        percent: 100,
        message: body.upload.status === "ready" ? "Ready" : "Processing",
      });
      results.push({
        ok: true,
        index,
        fileName: file.name,
        result: {
          uploadId: body.upload.id,
          assetId: body.upload.assetId,
          mediaId: body.upload.mediaId,
          title: metadata.title,
          status: "processing_private",
          metadataNotice: body.upload.status === "ready" ? "Ready" : "Processing",
        },
      });
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === "AbortError";
      results.push({
        ok: false,
        index,
        fileName: file.name,
        error: cancelled
          ? "Cancelled"
          : error instanceof Error
            ? error.message
            : "Upload unavailable.",
        ...(cancelled ? { cancelled: true as const } : {}),
      });
    }
  }
  return results;
}
