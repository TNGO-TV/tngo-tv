import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { PAYWALL_ENFORCED } from "../domain/access";
import {
  FREE_PREVIEW_MAX_MS,
  FREE_REFUSAL_MESSAGES,
  FREE_TIER_RULES,
  freePlaybackTokenSeconds,
  freeViewingDay,
  freeViewingNetworkKey,
  freeViewingSettings,
  humanCheckEveryPlay,
  screenFreeRequest,
  type FreeRefusal,
  type FreeViewingSettings,
  type ViewAudience,
} from "../domain/free-viewing";
import { getAccess } from "./access";
import { randomToken, sha256Hex } from "./crypto";
import { readEdgeSignals } from "./edge-signals";
import { verifyTurnstile } from "./turnstile";
import type { MuxPlaybackLimits } from "./mux-playback";

/** First-party cookie that tells one browser's free plays apart. It holds only a random id. */
export const FREE_DEVICE_COOKIE = "tngo_fv";
const DEVICE_ID = /^[A-Za-z0-9_-]{22,64}$/;
const YEAR_SECONDS = 365 * 24 * 60 * 60;
export const FREE_PLAY_TURNSTILE_ACTION = "free_play";

/** How a playback request is served: a member in full, or a free viewer within the free rules. */
export type PlaybackGrant =
  | { tier: "member"; verified: boolean; limits: MuxPlaybackLimits; headers: Headers }
  | {
      tier: "free";
      limits: MuxPlaybackLimits;
      headers: Headers;
      mediaKey: string;
      /** A trailer or teaser: no pre-roll runs before it. */
      preview?: boolean;
    };

export type PlaybackDecision =
  { grant: PlaybackGrant; response?: undefined } | { grant?: undefined; response: Response };

type FilmFacts = {
  /** Meter and reporting key, from freeMediaKey(). */
  mediaKey: string;
  durationMs?: number | null;
  /** Stories and other member-only formats. */
  membersOnly?: boolean;
};

function settings(): FreeViewingSettings {
  return freeViewingSettings({
    TNGO_FREE_BLOCKED_ASNS: env.TNGO_FREE_BLOCKED_ASNS,
    TNGO_FREE_COUNTRIES: env.TNGO_FREE_COUNTRIES,
    TNGO_FREE_DAILY_DEVICE_VIDEOS: env.TNGO_FREE_DAILY_DEVICE_VIDEOS,
    TNGO_FREE_DAILY_IP_VIDEOS: env.TNGO_FREE_DAILY_IP_VIDEOS,
    TNGO_FREE_MIN_BOT_SCORE: env.TNGO_FREE_MIN_BOT_SCORE,
    TNGO_FREE_STRICT_COUNTRIES: env.TNGO_FREE_STRICT_COUNTRIES,
  });
}

const noStore = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export function freeRefusal(code: FreeRefusal, headers?: Headers) {
  const out = new Headers(headers);
  for (const [name, value] of Object.entries(noStore)) out.set(name, value);
  return Response.json(
    { error: code, message: FREE_REFUSAL_MESSAGES[code] },
    { status: code === "FREE_CHECK_REQUIRED" ? 428 : 403, headers: out },
  );
}

/** The viewer's tier. Until the paywall is switched on, visitors are served without a paywall and counted as free views. */
export async function viewerTier(): Promise<
  | { tier: "member"; verified: boolean; accountUserId?: string; visitor?: boolean }
  | { tier: "free" }
> {
  const { level, user } = await getAccess();
  if (level === "member")
    return { tier: "member", verified: true, accountUserId: user?.accountUserId };
  if (level === "member_unverified") return { tier: "member", verified: false };
  return PAYWALL_ENFORCED ? { tier: "free" } : { tier: "member", verified: false, visitor: true };
}

function cookieValue(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

/** The browser's free-viewing id, issuing a new one (and its cookie) when absent or malformed. */
function deviceId(request: Request, headers: Headers) {
  const existing = cookieValue(request, FREE_DEVICE_COOKIE);
  if (existing && DEVICE_ID.test(existing)) return existing;
  const id = randomToken(24);
  headers.append(
    "set-cookie",
    `${FREE_DEVICE_COOKIE}=${id}; Path=/; Max-Age=${YEAR_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
  );
  return id;
}

type Db = ReturnType<typeof getD1>;

/** Today's random salt for network digests; yesterday's and older salts are deleted. */
async function daySalt(db: Db, day: string) {
  await db
    .prepare(
      "INSERT INTO free_view_salts(day,salt,created_at) VALUES(?,?,?) ON CONFLICT(day) DO NOTHING",
    )
    .bind(day, await sha256Hex(randomToken(32)), new Date().toISOString())
    .run();
  const row = await db
    .prepare("SELECT salt FROM free_view_salts WHERE day=?")
    .bind(day)
    .first<{ salt: string }>();
  if (!row) throw new Error("FREE_VIEW_SALT_UNAVAILABLE");
  return row.salt;
}

/** Deletes meter rows from before yesterday: the meter keeps no history. Totals are kept. */
async function forgetOldMeter(db: Db, day: string) {
  const cutoff = freeViewingDay(Date.parse(day + "T00:00:00Z") - 24 * 60 * 60 * 1000);
  await db.prepare("DELETE FROM free_view_grants WHERE day<?").bind(cutoff).run();
  await db.prepare("DELETE FROM free_view_devices WHERE day<?").bind(cutoff).run();
  await db.prepare("DELETE FROM film_view_marks WHERE day<?").bind(cutoff).run();
  await db.prepare("DELETE FROM free_view_salts WHERE day<?").bind(day).run();
}

type CountedView = {
  day: string;
  /** Browser digest for free viewers; day-salted account digest for members. */
  viewerHash: string;
  mediaKey: string;
  audience: ViewAudience;
  kind: "full" | "preview";
};

/** Counts one view per viewer, film and day; replays the same day are not counted again. */
async function countView(db: Db, view: CountedView) {
  const fresh = await db
    .prepare(
      "INSERT INTO film_view_marks(day,viewer_hash,media_key) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING 1 AS fresh",
    )
    .bind(view.day, view.viewerHash, view.mediaKey)
    .first();
  if (!fresh) return;
  await db
    .prepare(
      "INSERT INTO film_view_totals(media_key,day,audience,kind,views) VALUES(?,?,?,?,1) ON CONFLICT(media_key,day,audience,kind) DO UPDATE SET views=views+1",
    )
    .bind(view.mediaKey, view.day, view.audience, view.kind)
    .run();
}

/**
 * Counts a verified paid member's view on the member line, or a visitor's view on the free line
 * while the paywall is off. Unverified paid members are served without being reported on the member line.
 */
async function countMemberView(
  tier: { verified: boolean; accountUserId?: string; visitor?: boolean },
  mediaKey: string,
  kind: "full" | "preview",
  request: Request,
  headers: Headers,
) {
  if (tier.verified && tier.accountUserId) {
    const db = getD1();
    const day = freeViewingDay();
    const viewerHash = await sha256Hex((await daySalt(db, day)) + ":member:" + tier.accountUserId);
    await countView(db, { day, viewerHash, mediaKey, audience: "member", kind });
    await forgetOldMeter(db, day);
    return;
  }
  if (tier.visitor) {
    const db = getD1();
    const day = freeViewingDay();
    const viewerHash = await sha256Hex(deviceId(request, headers));
    await countView(db, { day, viewerHash, mediaKey, audience: "free", kind });
    await forgetOldMeter(db, day);
  }
}

/**
 * The human check. A browser passes once a day (every play in strict countries) by sending an
 * invisible Turnstile token. Missing production configuration is refused by screenFree.
 */
async function humanChecked(
  request: Request,
  db: Db,
  day: string,
  deviceHash: string,
  everyPlay: boolean,
) {
  // Only local/test requests reach this bypass; screenFree rejects missing production config.
  if (!process.env.TURNSTILE_SECRET_KEY) return true;
  const sent = request.headers.has("cf-turnstile-response");
  if (!sent) {
    if (everyPlay) return false;
    return Boolean(
      await db
        .prepare("SELECT 1 FROM free_view_devices WHERE day=? AND device_hash=?")
        .bind(day, deviceHash)
        .first(),
    );
  }
  if (await verifyTurnstile(request, FREE_PLAY_TURNSTILE_ACTION)) return false;
  await db
    .prepare(
      "INSERT INTO free_view_devices(day,device_hash,human_checked_at) VALUES(?,?,?) ON CONFLICT(day,device_hash) DO UPDATE SET human_checked_at=excluded.human_checked_at",
    )
    .bind(day, deviceHash, new Date().toISOString())
    .run();
  return true;
}

/** Checks a free play against the network screen and the human check. */
async function screenFree(request: Request, headers: Headers, rules: FreeViewingSettings) {
  if (!process.env.TURNSTILE_SECRET_KEY) {
    const unavailable = await verifyTurnstile(request, FREE_PLAY_TURNSTILE_ACTION);
    if (unavailable)
      return { ok: false, refusal: "FREE_CHECK_REQUIRED", response: unavailable } as const;
  }
  const signals = readEdgeSignals(request);
  const screened = screenFreeRequest(signals, rules);
  if (screened) return { ok: false, refusal: screened } as const;
  const db = getD1();
  const day = freeViewingDay();
  const deviceHash = await sha256Hex(deviceId(request, headers));
  if (
    !(await humanChecked(request, db, day, deviceHash, humanCheckEveryPlay(signals.country, rules)))
  )
    return { ok: false, refusal: "FREE_CHECK_REQUIRED" } as const;
  return { ok: true, db, day, deviceHash, signals } as const;
}

/**
 * Authorizes a full film. Members are served in full. A free viewer is screened, then metered:
 * a few films a day per browser, with a looser cap per network as a backstop against cookie
 * clearing. Restarting a film already granted today is free.
 */
export async function authorizeFullPlayback(
  request: Request,
  film: FilmFacts,
): Promise<PlaybackDecision> {
  const headers = new Headers();
  const tier = await viewerTier();
  if (tier.tier === "member") {
    await countMemberView(tier, film.mediaKey, "full", request, headers);
    return { grant: { tier: "member", verified: tier.verified, limits: {}, headers } };
  }
  if (film.membersOnly || !FREE_TIER_RULES.fullVideosMetered)
    return { response: freeRefusal("MEMBERS_ONLY") };
  const rules = settings();
  const screened = await screenFree(request, headers, rules);
  if (!screened.ok)
    return { response: screened.response ?? freeRefusal(screened.refusal, headers) };
  const { db, day, deviceHash } = screened;
  const network = freeViewingNetworkKey(request.headers.get("cf-connecting-ip"));
  if (!network) return { response: freeRefusal("FREE_NETWORK_UNAVAILABLE", headers) };
  const networkHash = await sha256Hex((await daySalt(db, day)) + ":" + network);
  // One statement: the grant is written only while both of today's counts are under their caps.
  const granted = await db
    .prepare(
      `INSERT INTO free_view_grants(day,device_hash,network_hash,media_key,created_at)
       SELECT ?1,?2,?3,?4,?5
       WHERE EXISTS(SELECT 1 FROM free_view_grants WHERE day=?1 AND device_hash=?2 AND media_key=?4)
          OR ((SELECT count(*) FROM free_view_grants WHERE day=?1 AND device_hash=?2)<?6
          AND (SELECT count(*) FROM free_view_grants WHERE day=?1 AND network_hash=?3)<?7)
       ON CONFLICT(day,device_hash,media_key) DO UPDATE SET created_at=free_view_grants.created_at
       RETURNING created_at AS createdAt`,
    )
    .bind(
      day,
      deviceHash,
      networkHash,
      film.mediaKey,
      new Date().toISOString(),
      rules.dailyDeviceVideos,
      rules.dailyIpVideos,
    )
    .first<{ createdAt: string }>();
  if (!granted) return { response: freeRefusal("FREE_DAILY_LIMIT", headers) };
  await countView(db, {
    day,
    viewerHash: deviceHash,
    mediaKey: film.mediaKey,
    audience: "free",
    kind: "full",
  });
  await forgetOldMeter(db, day);
  return {
    grant: {
      tier: "free",
      limits: {
        maxResolution: FREE_TIER_RULES.maxResolution,
        ttlSeconds: freePlaybackTokenSeconds(film.durationMs),
      },
      headers,
      mediaKey: film.mediaKey,
    },
  };
}

/** True when the channel or TNGO marked this short film as a trailer or teaser. */
export async function isFreePreview(mediaKey: string, durationMs?: number | null) {
  if (!(typeof durationMs === "number" && durationMs > 0 && durationMs <= FREE_PREVIEW_MAX_MS))
    return false;
  return Boolean(
    await getD1()
      .prepare("SELECT 1 FROM free_preview_media WHERE media_key=?")
      .bind(mediaKey)
      .first(),
  );
}

/**
 * Authorizes a film that may be a trailer or teaser. Trailers are free to everyone, with no
 * meter, but still pass the network screen and the human check; everything else is a full film.
 */
export async function authorizeFilmPlayback(
  request: Request,
  film: FilmFacts,
): Promise<PlaybackDecision> {
  const headers = new Headers();
  const tier = await viewerTier();
  if (tier.tier === "member") {
    // Only views that are reported need to know whether this was a trailer.
    const counted = Boolean((tier.verified && tier.accountUserId) || tier.visitor);
    const trailer =
      counted && !film.membersOnly && (await isFreePreview(film.mediaKey, film.durationMs));
    await countMemberView(tier, film.mediaKey, trailer ? "preview" : "full", request, headers);
    return { grant: { tier: "member", verified: tier.verified, limits: {}, headers } };
  }
  if (film.membersOnly || !(await isFreePreview(film.mediaKey, film.durationMs)))
    return authorizeFullPlayback(request, film);
  const screened = await screenFree(request, headers, settings());
  if (!screened.ok)
    return { response: screened.response ?? freeRefusal(screened.refusal, headers) };
  await countView(screened.db, {
    day: screened.day,
    viewerHash: screened.deviceHash,
    mediaKey: film.mediaKey,
    audience: "free",
    kind: "preview",
  });
  return {
    grant: {
      tier: "free",
      limits: {
        maxResolution: FREE_TIER_RULES.maxResolution,
        ttlSeconds: freePlaybackTokenSeconds(film.durationMs),
      },
      headers,
      mediaKey: film.mediaKey,
      preview: true,
    },
  };
}

/** The JSON answer for a granted manifest, with the grant's cookie and no caching. */
export function playbackResponse(body: Record<string, unknown>, grant: PlaybackGrant) {
  const headers = new Headers(grant.headers);
  headers.set("cache-control", "no-store");
  headers.set("content-security-policy", "default-src 'none'");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-content-type-options", "nosniff");
  // A free full film names itself so the player can ask for the one pre-roll before it.
  const preroll = grant.tier === "free" && !grant.preview ? { prerollFor: grant.mediaKey } : {};
  return Response.json({ ...body, tier: grant.tier, ...preroll }, { headers });
}
