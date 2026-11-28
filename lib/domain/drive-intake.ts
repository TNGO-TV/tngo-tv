export const TNGO_SHARED_DRIVE_ROOT_ID = "1lG0tzoeyAXsrDmp1sZrSwLZ-Hd6uv3Fk";
export const HARDY_DRIVE_ROOT_ID = "1CcWxhw2Mr8wtxKY_aCUlElWdBbgGWo_L";
export const HARDY_DRIVE_ROOT_PATH = "Hardy Rifles";
export const PERMANENT_EXCLUDED_FOLDER = "01. Strategy";
export const GRAYBOE_LEGAL_DEMAND_BASE_TITLE = "Letter of Demand Edco Services (Pty) Ltd .pdf";
export const GRAYBOE_LEGAL_DEMAND_FILE_IDS = [
  "1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg",
  "1P1t548M8ASIHRFt36XA9TXbQ4MLfES-z",
] as const;

export type DriveIntakePolicy = {
  accessMode: "read_only";
  oneWayCopy: true;
  archiveVisibility: "private";
  importedContentStatus: "draft_only";
  automaticPublish: false;
  automaticSyndication: false;
};

export const sharedDrivePolicy: DriveIntakePolicy = {
  accessMode: "read_only",
  oneWayCopy: true,
  archiveVisibility: "private",
  importedContentStatus: "draft_only",
  automaticPublish: false,
  automaticSyndication: false,
};

// Hardy remains a nested, allowlisted intake source under the shared TNGO root.
export const hardyDrivePolicy: DriveIntakePolicy = sharedDrivePolicy;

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

type DriveExclusionCandidate = {
  sourceFileId?: string | null;
  path?: string | null;
  title?: string | null;
};

function normalizedDriveTitle(value: string) {
  return value.normalize("NFKC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}

function hasExcludedStrategySegment(path: string) {
  const excluded = PERMANENT_EXCLUDED_FOLDER.toLowerCase();
  return path
    .split(/[\\/]+/)
    .map((part) => part.trim().toLowerCase())
    .includes(excluded);
}

function hasExcludedGrayboeLegalTitle(value: string) {
  const title = normalizedDriveTitle(value);
  const baseTitle = normalizedDriveTitle(GRAYBOE_LEGAL_DEMAND_BASE_TITLE);
  return (
    title === baseTitle || (title.startsWith(baseTitle) && title.includes("jonathan's macbook pro"))
  );
}

export function isPermanentlyExcludedDriveItem(candidate: DriveExclusionCandidate) {
  if (
    candidate.sourceFileId &&
    (GRAYBOE_LEGAL_DEMAND_FILE_IDS as readonly string[]).includes(candidate.sourceFileId)
  ) {
    return true;
  }

  if (candidate.path && hasExcludedStrategySegment(candidate.path)) return true;

  const titleFromPath = candidate.path?.split(/[\\/]+/).at(-1);
  return [candidate.title, titleFromPath].some(
    (value) => typeof value === "string" && hasExcludedGrayboeLegalTitle(value),
  );
}

export type MediaOrientation = "portrait" | "landscape" | "square" | "unknown";

export function mediaOrientation(
  width: number | null | undefined,
  height: number | null | undefined,
): MediaOrientation {
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return "unknown";
  }
  if (width === height) return "square";
  return width < height ? "portrait" : "landscape";
}

export function isAllowlistedHardyPath(path: string) {
  const parts = path.split("/").map((part) => part.trim());
  return parts[0] === HARDY_DRIVE_ROOT_PATH && !isPermanentlyExcludedDriveItem({ path });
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
  if (/journey of a receiver|in the factory|meet dan hardy|meet kaytie/.test(normalized))
    collection = "Inside Hardy";
  else if (/class hardy|advanced primary extraction|lefties/.test(normalized))
    collection = "Class Hardy";
  else if (/unboxing|walk through|lineup|introducing hardy/.test(normalized))
    collection = "Find Your Hardy";
  else if (/in the field|hunter|yule|matthews|schulpen/.test(normalized))
    collection = "Hardy in the Wild";
  else if (/tailor-made/.test(normalized)) collection = "Tailor-Made";

  const modelTags: string[] = [];
  if (normalized.includes("hybrid")) modelTags.push("Hybrid");
  if (normalized.includes("project x carbon hunter") || normalized.includes("carbon hunter"))
    modelTags.push("Carbon Hunter");
  else if (normalized.includes("project x hunter") || normalized.includes("project x  hunter"))
    modelTags.push("Project X Hunter");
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
    if (!isAllowlistedHardyPath(item.path) || isPermanentlyExcludedDriveItem(item)) continue;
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
    automaticSyndication: false as const,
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
