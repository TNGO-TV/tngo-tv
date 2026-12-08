import { getD1 } from "../../db";
import { getPublicWatchFilm } from "./public-watch-film";
import { SocialError } from "../domain/social";
import { wroteRow } from "./d1-changes";
export async function readWatchProgress(viewer: string, filmId?: string) {
  const db = getD1();
  if (filmId) {
    const film = await getPublicWatchFilm(filmId);
    if (!film || film.shortForm) throw new SocialError("NOT_FOUND", 404);
    const progress = await db
      .prepare(
        "SELECT position_ms,duration_ms FROM watch_film_progress WHERE viewer_hash=? AND film_id=?",
      )
      .bind(viewer, filmId)
      .first<{ position_ms: number; duration_ms: number }>();
    return {
      positionMs:
        progress && progress.position_ms < progress.duration_ms * 0.95 ? progress.position_ms : 0,
    };
  }
  const rows = await db
    .prepare(
      "SELECT film_id,position_ms,duration_ms FROM watch_film_progress WHERE viewer_hash=? AND position_ms>=5000 AND position_ms<duration_ms*0.95 ORDER BY occurred_at DESC,film_id LIMIT 12",
    )
    .bind(viewer)
    .all<{ film_id: string; position_ms: number; duration_ms: number }>();
  const items = await Promise.all(
    (rows.results ?? []).map(async (row) => {
      const film = await getPublicWatchFilm(row.film_id);
      return film && !film.shortForm
        ? { film, positionMs: row.position_ms, durationMs: row.duration_ms }
        : null;
    }),
  );
  return { items: items.filter((item) => item !== null) };
}
export async function saveWatchProgress(
  viewer: string,
  filmId: string,
  input: Record<string, unknown>,
) {
  const position = Number(input.positionMs),
    reportedDuration = Number(input.durationMs),
    occurredAt = typeof input.occurredAt === "string" ? input.occurredAt : "",
    at = Date.parse(occurredAt);
  if (
    !Number.isSafeInteger(position) ||
    !Number.isSafeInteger(reportedDuration) ||
    position < 0 ||
    reportedDuration <= 0 ||
    reportedDuration > 43200000 ||
    position > reportedDuration ||
    !Number.isFinite(at) ||
    Math.abs(Date.now() - at) > 300000
  )
    throw new SocialError("INVALID_PROGRESS");
  const film = await getPublicWatchFilm(filmId);
  if (!film || film.shortForm) throw new SocialError("NOT_FOUND", 404);
  const duration = film.durationMs ?? reportedDuration;
  if (position > duration + 1000) throw new SocialError("INVALID_PROGRESS");
  const db = getD1(),
    window = Math.floor(Date.now() / 60000);
  const allowed = await db
    .prepare(
      "INSERT INTO watch_progress_limits(viewer_hash,window,count) VALUES(?,?,1) ON CONFLICT(viewer_hash) DO UPDATE SET window=excluded.window,count=CASE WHEN watch_progress_limits.window=excluded.window THEN watch_progress_limits.count+1 ELSE 1 END WHERE watch_progress_limits.window<>excluded.window OR watch_progress_limits.count<120 RETURNING count",
    )
    .bind(viewer, window)
    .first();
  if (!allowed) throw new SocialError("RATE_LIMITED", 429);
  await db
    .prepare(
      "INSERT INTO watch_film_progress(viewer_hash,film_id,position_ms,duration_ms,occurred_at) VALUES(?,?,?,?,?) ON CONFLICT(viewer_hash,film_id) DO UPDATE SET position_ms=excluded.position_ms,duration_ms=excluded.duration_ms,occurred_at=excluded.occurred_at WHERE excluded.occurred_at>watch_film_progress.occurred_at",
    )
    .bind(viewer, filmId, Math.min(position, duration), duration, new Date(at).toISOString())
    .run();
  const credited = await creditWatchTime(viewer, filmId, input.session, input.watchedMs);
  return credited === null ? { ok: true } : { ok: true, creditedMs: credited };
}

const WATCH_SESSION = /^[A-Za-z0-9_-]{16,64}$/;
/** Allowance for heartbeat timers and network jitter on top of elapsed wall-clock time. */
const HEARTBEAT_SLACK_MS = 2000;
/** One heartbeat never credits more than this, however long the gap since the last one. */
const HEARTBEAT_MAX_MS = 60000;

/**
 * Credits watch time reported by the player. The browser says how long media played since its
 * previous heartbeat; the server credits no more than the wall-clock time since this session's
 * previous heartbeat (plus a small slack) and never more than one minute per beat, so time is
 * verified against the server's clock rather than trusted from the client. The first heartbeat
 * of a session only opens it. Returns null when the request carries no watch-time report.
 */
export async function creditWatchTime(
  viewer: string,
  filmId: string,
  session: unknown,
  watchedMs: unknown,
  now = Date.now(),
): Promise<number | null> {
  if (session === undefined && watchedMs === undefined) return null;
  const reported = Number(watchedMs);
  if (
    typeof session !== "string" ||
    !WATCH_SESSION.test(session) ||
    !Number.isSafeInteger(reported) ||
    reported < 0 ||
    reported > 3600000
  )
    throw new SocialError("INVALID_PROGRESS");
  const db = getD1(),
    at = new Date(now).toISOString();
  const opened = await db
    .prepare(
      "INSERT OR IGNORE INTO watch_time_sessions(viewer_hash,session_id,film_id,started_at,last_beat_at,credited_ms) VALUES(?,?,?,?,?,0)",
    )
    .bind(viewer, session, filmId, at, at)
    .run();
  if (wroteRow(opened)) return 0;
  const row = await db
    .prepare(
      "SELECT film_id,last_beat_at FROM watch_time_sessions WHERE viewer_hash=? AND session_id=?",
    )
    .bind(viewer, session)
    .first<{ film_id: string; last_beat_at: string }>();
  if (!row || row.film_id !== filmId) throw new SocialError("INVALID_PROGRESS");
  const last = Date.parse(row.last_beat_at);
  const elapsed = Number.isFinite(last) ? Math.max(0, now - last) : 0;
  const credit = Math.min(reported, elapsed + HEARTBEAT_SLACK_MS, HEARTBEAT_MAX_MS);
  // Compare-and-set on last_beat_at: two concurrent beats cannot both claim the same interval.
  const updated = await db
    .prepare(
      "UPDATE watch_time_sessions SET last_beat_at=?,credited_ms=credited_ms+? WHERE viewer_hash=? AND session_id=? AND last_beat_at=?",
    )
    .bind(at, credit, viewer, session, row.last_beat_at)
    .run();
  return wroteRow(updated) ? credit : 0;
}
