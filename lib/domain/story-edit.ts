import { SocialError } from './social';

/** A Story is shown 9:16. Any source shape is accepted and the author picks the 9:16 window
 * (position and zoom) and the part to play (start/end, at most 60 seconds). The source file is
 * never re-encoded: players apply the window and range when they show it. */
export type StoryCrop = { x: number; y: number; zoom: number };
export type StoryEdit = { left: number; top: number; width: number; height: number; start: number; end: number };

export const STORY_MAX_SECONDS = 60;
export const STORY_MIN_SECONDS = 0.5;
export const STORY_MAX_ZOOM = 3;
const round = (value: number) => Math.round(value * 10000) / 10000;
const unit = (value: number) => Math.max(0, Math.min(1, value));

/** Source shapes a Story accepts: positive whole pixels, from 1:4 to 4:1. */
export function storyShapeAllowed(width: number, height: number) {
  return Number.isInteger(width) && Number.isInteger(height) && width >= 16 && height >= 16 && width <= 8192 && height <= 8192 && width <= height * 4 && height <= width * 4;
}

/** The 9:16 window, as fractions of the source, for a position (0–1 on each axis) and zoom (1–3). */
export function storyWindow(sourceWidth: number, sourceHeight: number, crop: StoryCrop) {
  const zoom = Math.max(1, Math.min(STORY_MAX_ZOOM, Number.isFinite(crop.zoom) ? crop.zoom : 1));
  const base = Math.min(sourceWidth, (sourceHeight * 9) / 16), width = base / zoom, height = (width * 16) / 9;
  const left = (sourceWidth - width) * unit(crop.x), top = (sourceHeight - height) * unit(crop.y);
  return { left: left / sourceWidth, top: top / sourceHeight, width: width / sourceWidth, height: height / sourceHeight };
}

/** Validate an edit sent by a composer against the stored source. Returns null when the edit is
 * the whole 9:16 source played from the start (nothing to apply). */
export function storyEdit(sourceWidth: number, sourceHeight: number, duration: number, input: unknown): StoryEdit | null {
  const value = input == null ? {} : input;
  if (typeof value !== 'object' || Array.isArray(value)) throw new SocialError('STORY_EDIT_INVALID');
  const raw = value as Record<string, unknown>;
  const number = (key: string, fallback: number) => {
    if (raw[key] == null) return fallback;
    if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key])) throw new SocialError('STORY_EDIT_INVALID');
    return raw[key] as number;
  };
  const x = number('x', 0.5), y = number('y', 0.5), zoom = number('zoom', 1);
  const start = number('start', 0), end = number('end', Math.min(duration, start + STORY_MAX_SECONDS));
  if (x < 0 || x > 1 || y < 0 || y > 1 || zoom < 1 || zoom > STORY_MAX_ZOOM) throw new SocialError('STORY_EDIT_INVALID');
  if (start < 0 || end > duration + 0.05 || end - start < STORY_MIN_SECONDS || end - start > STORY_MAX_SECONDS + 0.05) throw new SocialError('STORY_EDIT_INVALID');
  const window = storyWindow(sourceWidth, sourceHeight, { x, y, zoom });
  const edit = { left: round(window.left), top: round(window.top), width: round(window.width), height: round(window.height), start: round(start), end: round(Math.min(end, duration)) };
  const whole = edit.left === 0 && edit.top === 0 && edit.width === 1 && edit.height === 1 && edit.start === 0 && edit.end >= round(duration);
  return whole ? null : edit;
}

/** Parse a stored or received edit. Anything malformed is shown as the whole source. */
export function parseStoryEdit(value: unknown): StoryEdit | null {
  let raw = value;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { return null; } }
  if (!raw || typeof raw !== 'object') return null;
  const edit = raw as Record<string, unknown>, keys = ['left', 'top', 'width', 'height', 'start', 'end'] as const;
  if (!keys.every(key => typeof edit[key] === 'number' && Number.isFinite(edit[key]))) return null;
  const result = Object.fromEntries(keys.map(key => [key, edit[key] as number])) as StoryEdit;
  if (result.width <= 0 || result.height <= 0 || result.width > 1 || result.height > 1 || result.left < 0 || result.top < 0 || result.left + result.width > 1.0001 || result.top + result.height > 1.0001 || result.start < 0 || result.end <= result.start) return null;
  return result;
}

/** Position and size of the source inside a 9:16 box so that only the window shows (CSS
 * percentages or pixels: multiply by the box width/height). */
export function storyPlacement(edit: StoryEdit | null) {
  if (!edit) return { left: 0, top: 0, width: 1, height: 1 };
  return { left: -edit.left / edit.width, top: -edit.top / edit.height, width: 1 / edit.width, height: 1 / edit.height };
}
