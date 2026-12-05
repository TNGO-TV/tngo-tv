export const FOUNDING_DRIVE_MANIFEST_SHA256 = "";
export const FOUNDING_DRIVE_RUN_ID = "retired";
export const FOUNDING_DRIVE_CANONICAL_COUNT = 0;
export const FOUNDING_DRIVE_CANONICAL_BYTES = 0;
export const FOUNDING_DRIVE_PENDING_COUNT = 0;
export const FOUNDING_DRIVE_PENDING_BYTES = 0;
export const FOUNDING_DRIVE_CONNECTION_ID = "drive_connection_founding_library_v1";

export type FoundingDriveCanonicalItem = {
  id: string;
  channelId: string;
  channelSlug: string;
  brandName: string;
  sourceFileId: string;
  sourcePath: string;
  title: string;
  mimeType: string;
  byteSize: number;
  collection: string;
  inclusionStatus: string;
  releaseStatus: string;
};

export const foundingDriveCanonicalItems: readonly FoundingDriveCanonicalItem[] = [];

const itemById = new Map(foundingDriveCanonicalItems.map((item) => [item.id, item]));

export function foundingDriveItemById(mediaId: string) {
  return itemById.get(mediaId) ?? null;
}

export function driveTransferContentCategory(collection: string) {
  const normalized = collection.trim().toLowerCase();
  if (normalized.includes("made") || normalized.includes("class hardy")) {
    return "behind_the_scenes" as const;
  }
  if (normalized.includes("event")) return "event" as const;
  return "product_overview" as const;
}

export function safeDriveSourceFilename(value: string) {
  return value.replaceAll("\\", "/").split("/").at(-1)?.trim() || "video-master.mp4";
}
