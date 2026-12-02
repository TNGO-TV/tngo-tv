export type UploadFormat = "film" | "story" | "flare";

function measuredSize(width: number | null, height: number | null) {
  return width && height ? `${width}×${height}` : "an unknown size";
}

/** Plain reason a file is refused, including the size that was exported. Null means it is accepted. */
export function uploadStandardProblem(
  format: UploadFormat,
  width: number | null,
  height: number | null,
  durationSeconds?: number | null,
): string | null {
  const size = measuredSize(width, height);
  const filmOk = Boolean(width && height && width * 9 === height * 16 && width >= 1920 && height >= 1080);
  const storyShape = Boolean(width && height && width * 16 === height * 9 && width >= 1080 && height >= 1920);
  const storyOk = storyShape && typeof durationSeconds === "number" && durationSeconds > 0 && durationSeconds <= 180;
  const flareOk = Boolean(width && height && width * 5 === height * 4 && width >= 1080 && height >= 1350);
  if (format === "film") {
    return filmOk ? null : `This file is ${size}. Films must be 16:9 and at least 1920×1080.`;
  }
  if (format === "story") {
    if (!storyShape) return `This file is ${size}. Stories must be 9:16 and at least 1080×1920.`;
    return storyOk ? null : `This file is ${size}. Stories must be 9:16 and at least 1080×1920, and no longer than 3 minutes.`;
  }
  return flareOk ? null : `This file is ${size}. Flares must be 4:5 photos and at least 1080×1350.`;
}

/** A video is a film or a Story, or it is refused with its measured size. */
export function videoUploadProblem(width: number | null, height: number | null, durationSeconds: number | null) {
  if (!uploadStandardProblem("film", width, height, durationSeconds)) return null;
  if (!uploadStandardProblem("story", width, height, durationSeconds)) return null;
  const size = measuredSize(width, height);
  return `This file is ${size}. Export a film at 16:9, at least 1920×1080, or a Story at 9:16, at least 1080×1920, no longer than 3 minutes.`;
}
