export const MEDIA_UPLOAD_PART_SIZE = 8 * 1024 * 1024;
export const MEDIA_UPLOAD_MAX_BYTES = 20 * 1024 * 1024 * 1024;
export const MEDIA_UPLOAD_MAX_PARTS = 10_000;

export const mediaContentCategories = [
  "product_overview",
  "setup",
  "cleaning",
  "maintenance",
  "safety_101",
  "promotion",
  "event",
  "behind_the_scenes",
] as const;

export type MediaContentCategory = (typeof mediaContentCategories)[number];

const acceptedMimeTypes = new Set([
  "video/mp4",
  "video/quicktime",
  "video/x-m4v",
  "video/webm",
  "video/x-matroska",
]);

const acceptedExtensions = new Set(["mp4", "mov", "m4v", "webm", "mkv"]);

export function isMediaContentCategory(value: string): value is MediaContentCategory {
  return mediaContentCategories.includes(value as MediaContentCategory);
}

export function isAcceptedVideo(filename: string, mimeType: string) {
  const extension = filename.toLowerCase().split(".").pop() ?? "";
  return acceptedMimeTypes.has(mimeType.toLowerCase()) && acceptedExtensions.has(extension);
}

export function safeFilename(filename: string) {
  const cleaned = filename
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 180);
  return cleaned || "video-master.mp4";
}

export function parseModelNames(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => item.slice(0, 80)),
    ),
  ).slice(0, 20);
}

export function uploadPartLength(byteSize: number, partSize: number, partNumber: number) {
  const offset = (partNumber - 1) * partSize;
  return Math.min(partSize, Math.max(0, byteSize - offset));
}
