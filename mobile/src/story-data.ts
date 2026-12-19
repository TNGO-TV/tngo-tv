import { AppError } from "./contracts.ts";
import { object } from "./site-data.ts";
import { socialId } from "./social-data.ts";
export function parseStoryUpload(value: unknown) {
  const data = object(value),
    id = socialId(data.id);
  if (
    !["processing", "draft", "published", "error"].includes(String(data.status)) ||
    (data.error != null &&
      (typeof data.error !== "string" || !/^[A-Z0-9_]{1,80}$/.test(data.error)))
  )
    throw new AppError("INVALID_RESPONSE");
  return {
    id,
    status: data.status as "processing" | "draft" | "published" | "error",
    error: data.error as string | undefined,
  };
}

/** Actual playback progress, never a wall-clock timer that runs while paused. */
export function storyProgress(seconds: number, duration: number) {
  if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.max(0, Math.min(1, seconds / duration));
}
export function storyDestination(ids: readonly string[], current: string, direction: -1 | 1) {
  const index = ids.indexOf(current);
  return index < 0 ? null : (ids[index + direction] ?? null);
}

/** The play endpoint reports the playable duration, rounded to hundredths of a second.
 * Edit offsets still refer to the original source; they can exceed that duration. */
export function storyPlaybackDuration(
  duration: number,
  edit: { start: number; end: number } | null,
) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 180)
    throw new AppError("INVALID_RESPONSE");
  if (!edit) return duration;
  if (
    !Number.isFinite(edit.start) ||
    !Number.isFinite(edit.end) ||
    edit.start < 0 ||
    edit.end <= edit.start ||
    Math.abs(edit.end - edit.start - duration) > 0.011
  )
    throw new AppError("INVALID_RESPONSE");
  return edit.end - edit.start;
}
