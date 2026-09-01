import officialMediaManifest from "../../data/official-channel-media.json";
import { isPermanentlyExcludedDriveItem } from "./drive-intake";

export const FOUNDING_DRIVE_MANIFEST_SHA256 =
  "578979dac311364adb2ba322292270aded39dbe8200adfdb9246fae922d0af2c";
export const FOUNDING_DRIVE_RUN_ID =
  `drive_transfer_${FOUNDING_DRIVE_MANIFEST_SHA256.slice(0, 24)}`;
export const FOUNDING_DRIVE_CANONICAL_COUNT = 40;
export const FOUNDING_DRIVE_CANONICAL_BYTES = 5_007_016_635;
export const FOUNDING_DRIVE_PENDING_COUNT = 37;
export const FOUNDING_DRIVE_PENDING_BYTES = 4_969_533_398;
export const FOUNDING_DRIVE_CONNECTION_ID = "drive_connection_founding_library_v1";

type ManifestItem = (typeof officialMediaManifest.items)[number];

export type FoundingDriveCanonicalItem = Pick<
  ManifestItem,
  | "id"
  | "channelId"
  | "channelSlug"
  | "brandName"
  | "sourceFileId"
  | "sourcePath"
  | "title"
  | "mimeType"
  | "byteSize"
  | "collection"
  | "inclusionStatus"
  | "releaseStatus"
>;

export const foundingDriveCanonicalItems: readonly FoundingDriveCanonicalItem[] =
  officialMediaManifest.items
    .filter(
      (item) =>
        item.mediaKind === "video" &&
        (item.inclusionStatus === "included_private" ||
          item.inclusionStatus === "included_public"),
    )
    .map((item) => ({
      id: item.id,
      channelId: item.channelId,
      channelSlug: item.channelSlug,
      brandName: item.brandName,
      sourceFileId: item.sourceFileId,
      sourcePath: item.sourcePath,
      title: item.title,
      mimeType: item.mimeType,
      byteSize: item.byteSize,
      collection: item.collection,
      inclusionStatus: item.inclusionStatus,
      releaseStatus: item.releaseStatus,
    }));

if (
  foundingDriveCanonicalItems.length !== FOUNDING_DRIVE_CANONICAL_COUNT ||
  foundingDriveCanonicalItems.reduce((total, item) => total + Number(item.byteSize), 0) !==
    FOUNDING_DRIVE_CANONICAL_BYTES ||
  new Set(foundingDriveCanonicalItems.map((item) => item.id)).size !==
    FOUNDING_DRIVE_CANONICAL_COUNT ||
  new Set(foundingDriveCanonicalItems.map((item) => item.sourceFileId)).size !==
    FOUNDING_DRIVE_CANONICAL_COUNT ||
  foundingDriveCanonicalItems.some((item) => isPermanentlyExcludedDriveItem({
    sourceFileId: item.sourceFileId,
    path: item.sourcePath,
    title: item.title,
  }))
) {
  throw new Error("FOUNDING_DRIVE_MANIFEST_INVALID");
}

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
