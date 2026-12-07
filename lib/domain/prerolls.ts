/**
 * Pre-roll rules (owner decision 6-7 Dec 2026). Free viewers see one short spot before a full
 * film; members never see one. Direct-sold sponsor spots are served first, and TNGO house spots
 * (membership, Academy, Zin.Zan, founding brands) fill any slot no sponsor takes. Spots come from
 * TNGO's own Mux library; no ad network, no mid-rolls.
 */
export const PREROLL_KINDS = ["sponsor", "house"] as const;
export type PrerollKind = (typeof PREROLL_KINDS)[number];
export const PREROLL_STATUSES = ["draft", "active", "paused", "archived"] as const;
export type PrerollStatus = (typeof PREROLL_STATUSES)[number];
export const PREROLL_EVENTS = ["impression", "complete", "skip", "click"] as const;
export type PrerollEvent = (typeof PREROLL_EVENTS)[number];

/** Viewer-facing disclosure on every spot. */
export const PREROLL_LABELS: Record<PrerollKind, string> = {
  sponsor: "Sponsored",
  house: "From TNGO",
};

export type PrerollSettings = {
  /** Longest spot that may be booked, in seconds. */
  maxSeconds: number;
  /** Seconds before a free viewer may skip a spot. */
  skipAfterSeconds: number;
};

function whole(value: string | undefined, fallback: number, min: number, max: number) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function prerollSettings(source: Record<string, string | undefined> = {}): PrerollSettings {
  const maxSeconds = whole(source.TNGO_PREROLL_MAX_SECONDS, 30, 5, 60);
  return {
    maxSeconds,
    skipAfterSeconds: Math.min(maxSeconds, whole(source.TNGO_PREROLL_SKIP_AFTER_SECONDS, 5, 0, 60)),
  };
}

export type PrerollInput = {
  kind: PrerollKind;
  internalName: string;
  advertiserName: string;
  mediaId: string;
  ctaLabel: string | null;
  destinationUrl: string | null;
  status: PrerollStatus;
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
  dailyCap: number | null;
};

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() && value.trim().length <= max ? value.trim() : null;
const optionalText = (value: unknown, max: number) =>
  value === null || value === undefined || value === "" ? null : text(value, max);
const instant = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
};

/** A destination on tngo.tv (a path) or any HTTPS address without credentials or a port. */
export function prerollDestination(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 500) return undefined;
  if (/^\/(?!\/)[^\s\\]*$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function validatePrerollInput(
  input: Record<string, unknown>,
): { value: PrerollInput; error?: undefined } | { value?: undefined; error: string } {
  const kind = PREROLL_KINDS.find((item) => item === input.kind);
  if (!kind) return { error: "Choose sponsor or house." };
  const internalName = text(input.internalName, 120);
  if (!internalName) return { error: "Give the spot an internal name." };
  const advertiserName = kind === "house" ? "TNGO TV" : text(input.advertiserName, 80);
  if (!advertiserName) return { error: "Name the sponsor." };
  const mediaId = text(input.mediaId, 120);
  if (!mediaId || !/^[A-Za-z0-9_.:-]+$/.test(mediaId))
    return { error: "Choose the spot's video by its media id." };
  const ctaLabel = optionalText(input.ctaLabel, 40);
  if (input.ctaLabel && !ctaLabel) return { error: "Keep the button label to 40 characters." };
  const destinationUrl = prerollDestination(input.destinationUrl);
  if (destinationUrl === undefined) return { error: "Use an HTTPS address or a tngo.tv path." };
  if (ctaLabel && !destinationUrl) return { error: "A button needs a destination." };
  const status = PREROLL_STATUSES.find((item) => item === (input.status ?? "draft"));
  if (!status) return { error: "Choose a valid status." };
  const startsAt = instant(input.startsAt);
  const endsAt = instant(input.endsAt);
  if (startsAt === undefined || endsAt === undefined) return { error: "Use valid dates." };
  if (startsAt && endsAt && startsAt >= endsAt) return { error: "The end must follow the start." };
  const weight = input.weight === undefined ? 1 : Number(input.weight);
  if (!Number.isSafeInteger(weight) || weight < 1 || weight > 100)
    return { error: "Weight is a whole number from 1 to 100." };
  const dailyCap =
    input.dailyCap === null || input.dailyCap === undefined || input.dailyCap === ""
      ? null
      : Number(input.dailyCap);
  if (dailyCap !== null && (!Number.isSafeInteger(dailyCap) || dailyCap < 1))
    return { error: "The daily cap is a whole number above zero, or empty." };
  return {
    value: {
      kind,
      internalName,
      advertiserName,
      mediaId,
      ctaLabel,
      destinationUrl,
      status,
      startsAt,
      endsAt,
      weight,
      dailyCap,
    },
  };
}

export type PrerollCandidate = {
  id: string;
  kind: PrerollKind;
  weight: number;
  servedToday: number;
  dailyCap: number | null;
};

/**
 * Picks the spot for one free play. Sponsors under their daily cap win the slot, chosen by weight;
 * only when none can run does a house spot fill it. `random` is in [0, 1).
 */
export function pickPreroll<T extends PrerollCandidate>(candidates: readonly T[], random: number) {
  const open = candidates.filter(
    (spot) => spot.dailyCap === null || spot.servedToday < spot.dailyCap,
  );
  for (const kind of PREROLL_KINDS) {
    const pool = open.filter((spot) => spot.kind === kind);
    const total = pool.reduce((sum, spot) => sum + spot.weight, 0);
    if (!total) continue;
    let point = Math.min(Math.max(random, 0), 0.999999) * total;
    for (const spot of pool) {
      point -= spot.weight;
      if (point < 0) return spot;
    }
    return pool[pool.length - 1];
  }
  return null;
}
