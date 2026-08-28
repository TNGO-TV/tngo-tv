export const HARDY_DRIVE_ROOT_ID = "1CcWxhw2Mr8wtxKY_aCUlElWdBbgGWo_L";
export const HARDY_DRIVE_ROOT_PATH = "Hardy Rifles";
export const PERMANENT_EXCLUDED_FOLDER = "01. Strategy";

export type DriveIntakePolicy = {
  accessMode: "read_only";
  oneWayCopy: true;
  archiveVisibility: "private";
  importedContentStatus: "draft_only";
  automaticPublish: false;
  automaticSyndication: false;
};

export const hardyDrivePolicy: DriveIntakePolicy = {
  accessMode: "read_only",
  oneWayCopy: true,
  archiveVisibility: "private",
  importedContentStatus: "draft_only",
  automaticPublish: false,
  automaticSyndication: false,
};

export type DriveManifestItem = {
  sourceFileId: string;
  path: string;
  title: string;
  mimeType: string | null;
  byteSize: number | null;
  modifiedTime: string | null;
  classification: string;
  collection: string;
  modelTags: string[];
  dedupKey: string;
};

export function isAllowlistedHardyPath(path: string) {
  const parts = path.split("/").map((part) => part.trim());
  return parts[0] === HARDY_DRIVE_ROOT_PATH && !parts.includes(PERMANENT_EXCLUDED_FOLDER);
}

export function classifyHardyDriveItem(path: string, mimeType: string) {
  if (!isAllowlistedHardyPath(path)) throw new Error("DRIVE_PATH_NOT_ALLOWLISTED");
  const normalized = path.toLowerCase();
  const classification = mimeType.startsWith("video/")
    ? "episode_video"
    : mimeType.startsWith("image/") && /story|graphic|lineup|introducing/.test(normalized)
      ? "branded_artwork"
      : mimeType.startsWith("image/")
        ? "photography"
        : "supporting_file";

  let collection = "The Hardy Standard";
  if (/journey of a receiver|in the factory|meet dan hardy|meet kaytie/.test(normalized)) collection = "Inside Hardy";
  else if (/class hardy|advanced primary extraction|lefties/.test(normalized)) collection = "Class Hardy";
  else if (/unboxing|walk through|lineup|introducing hardy/.test(normalized)) collection = "Find Your Hardy";
  else if (/in the field|hunter|yule|matthews|schulpen/.test(normalized)) collection = "Hardy in the Wild";
  else if (/tailor-made/.test(normalized)) collection = "Tailor-Made";

  const modelTags: string[] = [];
  if (normalized.includes("hybrid")) modelTags.push("Hybrid");
  if (normalized.includes("project x carbon hunter") || normalized.includes("carbon hunter")) modelTags.push("Carbon Hunter");
  else if (normalized.includes("project x hunter") || normalized.includes("project x  hunter")) modelTags.push("Project X Hunter");
  else if (normalized.includes("project x")) modelTags.push("Project X");

  return { classification, collection, modelTags };
}

export function buildResumableCopyPlan(
  items: readonly DriveManifestItem[],
  cursor: number,
  completedDedupKeys: ReadonlySet<string>,
  batchSize = 25,
) {
  const safeCursor = Math.max(0, Math.min(Math.floor(cursor), items.length));
  const batch: DriveManifestItem[] = [];
  let nextCursor = safeCursor;
  let deduplicated = 0;

  while (nextCursor < items.length && batch.length < batchSize) {
    const item = items[nextCursor++];
    if (!isAllowlistedHardyPath(item.path)) continue;
    if (completedDedupKeys.has(item.dedupKey)) {
      deduplicated += 1;
      continue;
    }
    batch.push(item);
  }

  return {
    batch,
    nextCursor,
    deduplicated,
    complete: nextCursor >= items.length,
    outputStatus: "draft_only" as const,
    sourceMutation: false as const,
    automaticPublish: false as const,
  };
}

export function intakeRunTransition(
  current: "queued" | "running" | "paused" | "failed" | "completed",
  action: "start" | "pause" | "resume" | "retry" | "complete",
) {
  const transitions = {
    queued: { start: "running" },
    running: { pause: "paused", complete: "completed" },
    paused: { resume: "running" },
    failed: { retry: "running" },
    completed: {},
  } as const;
  const next = (transitions[current] as Partial<Record<typeof action, typeof current>>)[action];
  if (!next) throw new Error("INVALID_INTAKE_TRANSITION");
  return next;
}
