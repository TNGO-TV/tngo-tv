export type UploadFormat = "film" | "story" | "flare";

/** TNGO's sizes. A file must have exactly this shape, at this size or a larger exact multiple of the shape. */
export const UPLOAD_SIZES: Record<UploadFormat, { width: number; height: number }> = {
  film: { width: 1920, height: 1080 },
  story: { width: 1080, height: 1920 },
  flare: { width: 1080, height: 1350 },
};

/** Exactly TNGO's shape (no rounding) and at least TNGO's size: 3840×2160 is a film, 1919×1080 is not. */
export function exactUploadShape(
  format: UploadFormat,
  width: number | null,
  height: number | null,
) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) return false;
  const w = width as number,
    h = height as number,
    size = UPLOAD_SIZES[format];
  return w >= size.width && h >= size.height && w * size.height === h * size.width;
}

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
  const filmOk = exactUploadShape("film", width, height);
  const storyShape = exactUploadShape("story", width, height);
  const storyOk =
    storyShape &&
    typeof durationSeconds === "number" &&
    durationSeconds > 0 &&
    durationSeconds <= 180;
  const flareOk = exactUploadShape("flare", width, height);
  if (format === "film") {
    return filmOk ? null : `This file is ${size}. Films must be exactly 16:9, at least 1920×1080.`;
  }
  if (format === "story") {
    if (!storyShape)
      return `This file is ${size}. Stories must be exactly 9:16, at least 1080×1920.`;
    return storyOk
      ? null
      : `This file is ${size}. Stories must be exactly 9:16, at least 1080×1920, and no longer than 3 minutes.`;
  }
  return flareOk
    ? null
    : `This file is ${size}. Flares must be exactly 4:5 photos, at least 1080×1350.`;
}

/** A video is a film or a Story, or it is refused with its measured size. */
export function videoUploadProblem(
  width: number | null,
  height: number | null,
  durationSeconds: number | null,
  orientation?: string | null,
) {
  if (orientation === "landscape" || orientation === "portrait")
    return uploadStandardProblem(
      orientation === "landscape" ? "film" : "story",
      width,
      height,
      durationSeconds,
    );
  if (!uploadStandardProblem("film", width, height, durationSeconds)) return null;
  if (!uploadStandardProblem("story", width, height, durationSeconds)) return null;
  const size = measuredSize(width, height);
  return `This file is ${size}. Export a film at exactly 16:9, at least 1920×1080, or a Story at exactly 9:16, at least 1080×1920, no longer than 3 minutes.`;
}
