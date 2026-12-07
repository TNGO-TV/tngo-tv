/**
 * In-video sponsor reads (owner decision 7 Dec 2026). A creator marks each read's start and end
 * when submitting a video; a few short reads are allowed and every one is labelled "Sponsored".
 * Paid members may skip a read; free viewers may not. Caps are settings.
 */
export type SponsorRead = { startMs: number; endMs: number; sponsor: string };

export type SponsorReadSettings = {
  /** Reads allowed in a video shorter than longFromMinutes (default 1). */
  shortVideoMax: number;
  /** Reads allowed in a video of longFromMinutes or more (default 2). */
  longVideoMax: number;
  /** Length, in minutes, from which a video counts as long (default 20). */
  longFromMinutes: number;
  /** Longest single read, in seconds (default 60). */
  maxSeconds: number;
};

export const SPONSOR_READ_LABEL = "Sponsored";

type Source = Record<string, string | undefined>;
function whole(value: string | undefined, fallback: number, min: number, max: number) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function sponsorReadSettings(source: Source): SponsorReadSettings {
  return {
    shortVideoMax: whole(source.TNGO_SPONSOR_READS_SHORT_MAX, 1, 0, 10),
    longVideoMax: whole(source.TNGO_SPONSOR_READS_LONG_MAX, 2, 0, 10),
    longFromMinutes: whole(source.TNGO_SPONSOR_READS_LONG_MINUTES, 20, 1, 600),
    maxSeconds: whole(source.TNGO_SPONSOR_READ_MAX_SECONDS, 60, 5, 600),
  };
}

/** Reads allowed in a video of this length. */
export function sponsorReadCap(durationMs: number, settings: SponsorReadSettings) {
  return durationMs >= settings.longFromMinutes * 60_000
    ? settings.longVideoMax
    : settings.shortVideoMax;
}

export class SponsorReadError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SponsorReadError";
  }
}

/**
 * Normalizes and checks a creator's marked reads. With the video's length known, the count cap
 * and the end of the video are enforced too; without it, only the shape and read length are.
 */
export function validateSponsorReads(
  value: unknown,
  settings: SponsorReadSettings,
  durationMs?: number | null,
): SponsorRead[] {
  if (!Array.isArray(value) || value.length > 10)
    throw new SponsorReadError("SPONSOR_READS_INVALID", "List each sponsor read.");
  const reads = value.map((entry) => {
    const read = entry as Partial<Record<keyof SponsorRead, unknown>> | null;
    const startMs = Number(read?.startMs);
    const endMs = Number(read?.endMs);
    const sponsor = typeof read?.sponsor === "string" ? read.sponsor.trim() : "";
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0)
      throw new SponsorReadError("SPONSOR_READ_TIME_INVALID", "Give each read a start and end.");
    if (endMs <= startMs)
      throw new SponsorReadError(
        "SPONSOR_READ_TIME_INVALID",
        "Each read must end after it starts.",
      );
    if (endMs - startMs > settings.maxSeconds * 1000)
      throw new SponsorReadError(
        "SPONSOR_READ_TOO_LONG",
        `Each sponsor read can be at most ${settings.maxSeconds} seconds.`,
      );
    if (!sponsor || sponsor.length > 80 || /[\u0000-\u001f\u007f]/.test(sponsor))
      throw new SponsorReadError("SPONSOR_NAME_REQUIRED", "Name the sponsor of each read.");
    return { startMs, endMs, sponsor };
  });
  reads.sort((a, b) => a.startMs - b.startMs);
  for (let index = 1; index < reads.length; index++)
    if (reads[index].startMs < reads[index - 1].endMs)
      throw new SponsorReadError("SPONSOR_READS_OVERLAP", "Sponsor reads cannot overlap.");
  if (typeof durationMs === "number" && durationMs > 0) {
    const cap = sponsorReadCap(durationMs, settings);
    if (reads.length > cap)
      throw new SponsorReadError(
        "SPONSOR_READS_OVER_CAP",
        cap === 1
          ? `A video under ${settings.longFromMinutes} minutes can have 1 sponsor read.`
          : `This video can have at most ${cap} sponsor reads.`,
      );
    if (reads.some((read) => read.endMs > durationMs))
      throw new SponsorReadError("SPONSOR_READ_PAST_END", "A sponsor read ends after the video.");
  }
  return reads;
}

/** Reads stored with a published revision, read defensively for playback. */
export function storedSponsorReads(value: unknown): SponsorRead[] {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (read): read is SponsorRead =>
          read !== null &&
          typeof read === "object" &&
          Number.isSafeInteger(read.startMs) &&
          Number.isSafeInteger(read.endMs) &&
          read.endMs > read.startMs &&
          typeof read.sponsor === "string",
      )
      .slice(0, 10)
      .map(({ startMs, endMs, sponsor }) => ({ startMs, endMs, sponsor: sponsor.slice(0, 80) }));
  } catch {
    return [];
  }
}

/** The read playing at this time, if any. */
export function sponsorReadAt(reads: readonly SponsorRead[], timeMs: number) {
  return reads.find((read) => timeMs >= read.startMs && timeMs < read.endMs) ?? null;
}

/** "m:ss" (or "h:mm:ss") for showing and typing read times. */
export function formatReadTime(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Parses "m:ss", "h:mm:ss" or plain seconds; null when not a time. */
export function parseReadTime(value: string) {
  const parts = value.trim().split(":");
  if (!parts.length || parts.length > 3 || parts.some((part) => !/^\d{1,4}$/.test(part)))
    return null;
  const seconds = parts.reduce((sum, part) => sum * 60 + Number(part), 0);
  return seconds * 1000;
}
