import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { FREE_TIER_RULES, freeViewingDay } from "../domain/free-viewing";
import {
  PREROLL_EVENTS,
  PREROLL_LABELS,
  pickPreroll,
  prerollSettings,
  type PrerollEvent,
  type PrerollInput,
  type PrerollKind,
  type PrerollStatus,
} from "../domain/prerolls";
import { randomToken, sha256Hex } from "./crypto";
import { viewerTier } from "./free-viewing";
import { issueMuxPlayback } from "./mux-playback";

/** A Studio-side failure with a safe message. */
export class PrerollError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "PrerollError";
  }
}

function settings() {
  return prerollSettings({
    TNGO_PREROLL_MAX_SECONDS: env.TNGO_PREROLL_MAX_SECONDS,
    TNGO_PREROLL_SKIP_AFTER_SECONDS: env.TNGO_PREROLL_SKIP_AFTER_SECONDS,
  });
}

/** A spot's video: a rights-confirmed TNGO library video with ready signed Mux playback. */
const spotMedia = `SELECT ocm.id AS mediaId, ma.id AS assetId, ocm.duration_ms AS durationMs
  FROM official_channel_media ocm
  JOIN media_assets ma ON ma.id=ocm.archive_asset_id AND ma.organization_id=ocm.organization_id
   AND ma.status='ready' AND ma.video_provider='mux'
  JOIN media_asset_mux_playback mp ON mp.asset_id=ma.id AND mp.status='ready' AND mp.playback_policy='signed'
  JOIN media_uploads upload ON upload.organization_id=ocm.organization_id AND upload.target_media_id=ocm.id
   AND upload.asset_id=ocm.archive_asset_id AND upload.rights_confirmed=1
   AND upload.music_rights_status IN ('none','owned','licensed')
  WHERE ocm.organization_id='org_tngo' AND ocm.media_kind='video'`;

async function requireSpotMedia(mediaId: string) {
  const media = await getD1()
    .prepare(spotMedia + " AND ocm.id=? LIMIT 1")
    .bind(mediaId)
    .first<{ mediaId: string; assetId: string; durationMs: number | null }>();
  if (!media)
    throw new PrerollError(
      "PREROLL_MEDIA_NOT_READY",
      "Use a processed video with confirmed rights and ready playback.",
      409,
    );
  const { maxSeconds } = settings();
  if (!(typeof media.durationMs === "number" && media.durationMs > 0))
    throw new PrerollError("PREROLL_MEDIA_NOT_READY", "The video's length is not known yet.", 409);
  if (media.durationMs > maxSeconds * 1000)
    throw new PrerollError(
      "PREROLL_TOO_LONG",
      `Pre-rolls are ${maxSeconds} seconds or shorter.`,
      409,
    );
  return media;
}

type SpotRow = {
  id: string;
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
  version: number;
  updatedBy: string;
  updatedAt: string;
};
const spotColumns = `s.id, s.kind, s.internal_name AS internalName, s.advertiser_name AS advertiserName,
  s.media_id AS mediaId, s.cta_label AS ctaLabel, s.destination_url AS destinationUrl, s.status,
  s.starts_at AS startsAt, s.ends_at AS endsAt, s.weight, s.daily_cap AS dailyCap, s.version,
  s.updated_by AS updatedBy, s.updated_at AS updatedAt`;

/** Every spot with its totals for the last 30 days, for the Studio and sponsor reporting. */
export async function listPrerolls(now = Date.now()) {
  const since = freeViewingDay(now - 29 * 24 * 60 * 60 * 1000);
  const rows = await getD1()
    .prepare(
      `SELECT ${spotColumns},
        COALESCE(SUM(d.served),0) AS served, COALESCE(SUM(d.impressions),0) AS impressions,
        COALESCE(SUM(d.completes),0) AS completes, COALESCE(SUM(d.skips),0) AS skips,
        COALESCE(SUM(d.clicks),0) AS clicks
       FROM preroll_spots s LEFT JOIN preroll_daily_stats d ON d.spot_id=s.id AND d.day>=?
       WHERE s.status<>'archived'
       GROUP BY s.id ORDER BY s.kind DESC, s.status, s.updated_at DESC`,
    )
    .bind(since)
    .all<SpotRow & Record<"served" | "impressions" | "completes" | "skips" | "clicks", number>>();
  return { spots: rows.results ?? [], settings: settings(), since };
}

export async function createPreroll(input: PrerollInput, actor: string) {
  await requireSpotMedia(input.mediaId);
  const id = "preroll_" + randomToken(12);
  const at = new Date().toISOString();
  await getD1()
    .prepare(
      `INSERT INTO preroll_spots(id,kind,internal_name,advertiser_name,media_id,cta_label,destination_url,
        status,starts_at,ends_at,weight,daily_cap,version,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?)`,
    )
    .bind(
      id,
      input.kind,
      input.internalName,
      input.advertiserName,
      input.mediaId,
      input.ctaLabel,
      input.destinationUrl,
      input.status,
      input.startsAt,
      input.endsAt,
      input.weight,
      input.dailyCap,
      actor,
      at,
      actor,
      at,
    )
    .run();
  return id;
}

export async function updatePreroll(
  id: string,
  input: PrerollInput,
  expectedVersion: unknown,
  actor: string,
) {
  if (!Number.isSafeInteger(expectedVersion) || (expectedVersion as number) < 1)
    throw new PrerollError("PREROLL_VERSION_REQUIRED", "Refresh the spot before saving.", 409);
  await requireSpotMedia(input.mediaId);
  const updated = await getD1()
    .prepare(
      `UPDATE preroll_spots SET kind=?,internal_name=?,advertiser_name=?,media_id=?,cta_label=?,
        destination_url=?,status=?,starts_at=?,ends_at=?,weight=?,daily_cap=?,version=version+1,
        updated_by=?,updated_at=?
       WHERE id=? AND version=? RETURNING version`,
    )
    .bind(
      input.kind,
      input.internalName,
      input.advertiserName,
      input.mediaId,
      input.ctaLabel,
      input.destinationUrl,
      input.status,
      input.startsAt,
      input.endsAt,
      input.weight,
      input.dailyCap,
      actor,
      new Date().toISOString(),
      id,
      expectedVersion,
    )
    .first<{ version: number }>();
  if (!updated)
    throw new PrerollError(
      "PREROLL_VERSION_CONFLICT",
      "This spot changed or no longer exists. Refresh before saving.",
      409,
    );
  return updated.version;
}

export type ServedPreroll = {
  ticket: string;
  kind: PrerollKind;
  label: string;
  advertiserName: string;
  ctaLabel: string | null;
  destinationUrl: string | null;
  manifestUrl: string;
  skipAfterSeconds: number;
};

/**
 * The pre-roll for one free play, or null. Members never get one. A spot whose video is no longer
 * playable is passed over, so a broken spot never blocks the film.
 */
export async function servePreroll(mediaKey: string, now = Date.now()): Promise<ServedPreroll | null> {
  if (FREE_TIER_RULES.prerolls < 1) return null;
  if ((await viewerTier()).tier !== "free") return null;
  const db = getD1();
  const day = freeViewingDay(now);
  const at = new Date(now).toISOString();
  const rows = (
    await db
      .prepare(
        `SELECT ${spotColumns}, m.assetId, COALESCE(d.served,0) AS servedToday
         FROM preroll_spots s
         JOIN (${spotMedia}) m ON m.mediaId=s.media_id
         LEFT JOIN preroll_daily_stats d ON d.spot_id=s.id AND d.day=?
         WHERE s.status='active' AND (s.starts_at IS NULL OR s.starts_at<=?) AND (s.ends_at IS NULL OR s.ends_at>?)`,
      )
      .bind(day, at, at)
      .all<SpotRow & { assetId: string; servedToday: number }>()
  ).results;
  const random = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  const spot = pickPreroll(rows ?? [], random);
  if (!spot) return null;
  const manifestUrl = await issueMuxPlayback(db, spot.assetId, {
    maxResolution: FREE_TIER_RULES.maxResolution,
    ttlSeconds: 15 * 60,
  });
  if (!manifestUrl) return null;
  const ticket = randomToken(24);
  await db
    .prepare(
      "INSERT INTO preroll_tickets(ticket_hash,spot_id,media_key,day,issued_at) VALUES(?,?,?,?,?)",
    )
    .bind(await sha256Hex(ticket), spot.id, mediaKey, day, at)
    .run();
  await db
    .prepare(
      "INSERT INTO preroll_daily_stats(spot_id,day,served) VALUES(?,?,1) ON CONFLICT(spot_id,day) DO UPDATE SET served=served+1",
    )
    .bind(spot.id, day)
    .run();
  // Tickets only need to outlive one viewing; totals are kept.
  await db
    .prepare("DELETE FROM preroll_tickets WHERE day<?")
    .bind(freeViewingDay(now - 24 * 60 * 60 * 1000))
    .run();
  return {
    ticket,
    kind: spot.kind,
    label: PREROLL_LABELS[spot.kind],
    advertiserName: spot.advertiserName,
    ctaLabel: spot.ctaLabel,
    destinationUrl: spot.destinationUrl,
    manifestUrl,
    skipAfterSeconds: settings().skipAfterSeconds,
  };
}

const EVENT_COLUMNS: Record<PrerollEvent, [string, string]> = {
  impression: ["impression", "impressions"],
  complete: ["completed", "completes"],
  skip: ["skipped", "skips"],
  click: ["clicked", "clicks"],
};

/** Counts one event for a served spot. Each event counts once per ticket; repeats are ignored. */
export async function recordPrerollEvent(ticket: unknown, event: unknown) {
  if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(ticket)) return false;
  const kind = PREROLL_EVENTS.find((item) => item === event);
  if (!kind) return false;
  const [flag, total] = EVENT_COLUMNS[kind];
  const db = getD1();
  const marked = await db
    .prepare(
      `UPDATE preroll_tickets SET ${flag}=1 WHERE ticket_hash=? AND ${flag}=0
        AND (? = 'impression' OR impression=1) RETURNING spot_id AS spotId, day`,
    )
    .bind(await sha256Hex(ticket), kind)
    .first<{ spotId: string; day: string }>();
  if (!marked) return false;
  await db
    .prepare(
      `INSERT INTO preroll_daily_stats(spot_id,day,${total}) VALUES(?,?,1)
       ON CONFLICT(spot_id,day) DO UPDATE SET ${total}=${total}+1`,
    )
    .bind(marked.spotId, marked.day)
    .run();
  return true;
}
