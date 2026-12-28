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
const WATCH_SESSION = /^[A-Za-z0-9_-]{16,64}$/;
const WATCH_EVENT_ID = /^[A-Za-z0-9_.:-]{1,160}$/;
/** Allowance for heartbeat timers and network jitter granted at most once across a session. */
const HEARTBEAT_SLACK_MS = 2000;
/** One heartbeat never credits more than this, however long the gap since the last one. */
const HEARTBEAT_MAX_MS = 60000;

type WatchSessionRow = {
  film_id: string;
  started_at: string;
  last_beat_at: string;
  credited_ms: number;
  last_event_id?: string | null;
  last_occurred_at?: string | null;
};

function parseWatchTimeInput(
  session: unknown,
  watchedMs: unknown,
): { session: string; reported: number } | null {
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
  return { session, reported };
}

function parseEventId(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !WATCH_EVENT_ID.test(value))
    throw new SocialError("INVALID_PROGRESS");
  return value;
}

async function readWatchSession(
  db: ReturnType<typeof getD1>,
  viewer: string,
  session: string,
): Promise<{ row: WatchSessionRow | null; hasEventColumns: boolean }> {
  try {
    const row = await db
      .prepare(
        "SELECT film_id,started_at,last_beat_at,credited_ms,last_event_id,last_occurred_at FROM watch_time_sessions WHERE viewer_hash=? AND session_id=?",
      )
      .bind(viewer, session)
      .first<WatchSessionRow>();
    return { row: row ?? null, hasEventColumns: true };
  } catch (error) {
    if (!/no such column:\s*last_(?:event_id|occurred_at)/i.test(String(error))) throw error;
    const row = await db
      .prepare(
        "SELECT film_id,started_at,last_beat_at,credited_ms FROM watch_time_sessions WHERE viewer_hash=? AND session_id=?",
      )
      .bind(viewer, session)
      .first<WatchSessionRow>();
    return { row: row ?? null, hasEventColumns: false };
  }
}

export async function saveWatchProgress(
  viewer: string,
  filmId: string,
  input: Record<string, unknown>,
) {
  const now = Date.now();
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
    Math.abs(now - at) > 300000
  )
    throw new SocialError("INVALID_PROGRESS");
  // Validate the entire heartbeat payload (including watch-time pair and eventId) BEFORE any DB writes.
  const watchTime = parseWatchTimeInput(input.session, input.watchedMs);
  const eventId = parseEventId(input.eventId);
  const film = await getPublicWatchFilm(filmId);
  if (!film || film.shortForm) throw new SocialError("NOT_FOUND", 404);
  const duration = film.durationMs ?? reportedDuration;
  if (position > duration + 1000) throw new SocialError("INVALID_PROGRESS");
  const db = getD1();
  const window = Math.floor(now / 60000);
  const allowed = await db
    .prepare(
      "INSERT INTO watch_progress_limits(viewer_hash,window,count) VALUES(?,?,1) ON CONFLICT(viewer_hash) DO UPDATE SET window=excluded.window,count=CASE WHEN watch_progress_limits.window=excluded.window THEN watch_progress_limits.count+1 ELSE 1 END WHERE watch_progress_limits.window<>excluded.window OR watch_progress_limits.count<120 RETURNING count",
    )
    .bind(viewer, window)
    .first();
  if (!allowed) throw new SocialError("RATE_LIMITED", 429);
  const normalizedOccurredAt = new Date(at).toISOString();

  const projection = db
    .prepare(
      `INSERT INTO watch_film_progress(viewer_hash,film_id,position_ms,duration_ms,occurred_at) SELECT ?,?,?,?,? WHERE ${watchTime ? "changes()>0" : "1"} ON CONFLICT(viewer_hash,film_id) DO UPDATE SET position_ms=excluded.position_ms,duration_ms=excluded.duration_ms,occurred_at=excluded.occurred_at WHERE excluded.occurred_at>watch_film_progress.occurred_at`,
    )
    .bind(viewer, filmId, Math.min(position, duration), duration, normalizedOccurredAt);
  if (!watchTime) {
    await projection.run();
    return { ok: true };
  }
  const { session, reported } = watchTime;
  const atServer = new Date(now).toISOString();
  // Commit a resume point only when this beat owns the interval. Both statements
  // roll back together, including on a failed projection or lost write.
  const commit = async (statement: D1PreparedStatement, credit: number) => {
    const [result] = await db.batch([statement, projection]);
    return { ok: true, creditedMs: wroteRow(result) ? credit : 0 };
  };
  const { row, hasEventColumns } = await readWatchSession(db, viewer, session);
  if (!row) {
    const opened = hasEventColumns
      ? db
          .prepare(
            "INSERT OR IGNORE INTO watch_time_sessions(viewer_hash,session_id,film_id,started_at,last_beat_at,credited_ms,last_event_id,last_occurred_at) VALUES(?,?,?,?,?,0,?,?)",
          )
          .bind(viewer, session, filmId, atServer, atServer, eventId, normalizedOccurredAt)
      : db
          .prepare(
            "INSERT OR IGNORE INTO watch_time_sessions(viewer_hash,session_id,film_id,started_at,last_beat_at,credited_ms) VALUES(?,?,?,?,?,0)",
          )
          .bind(viewer, session, filmId, atServer, atServer);
    return commit(opened, 0);
  }
  if (row.film_id !== filmId) throw new SocialError("INVALID_PROGRESS");
  if (
    (eventId && row.last_event_id === eventId) ||
    (row.last_occurred_at && normalizedOccurredAt <= row.last_occurred_at)
  )
    return { ok: true, creditedMs: 0 };
  const last = Date.parse(row.last_beat_at);
  const started = Date.parse(row.started_at);
  const elapsed = Number.isFinite(last) ? Math.max(0, now - last) : 0;
  if (elapsed <= 0) return { ok: true, creditedMs: 0 };
  const sessionElapsed = Number.isFinite(started) ? Math.max(0, now - started) : elapsed;
  // Grant jitter allowance at most once across the lifetime of the session.
  const sessionRemaining = Math.max(
    0,
    sessionElapsed + HEARTBEAT_SLACK_MS - Number(row.credited_ms ?? 0),
  );
  const credit = Math.min(
    reported,
    elapsed + HEARTBEAT_SLACK_MS,
    sessionRemaining,
    HEARTBEAT_MAX_MS,
  );

  // Older databases have no per-session event columns. Use the durable viewer/film
  // watermark in the same transaction to exclude repeated and out-of-order beats.
  const update = hasEventColumns
    ? db
        .prepare(
          "UPDATE watch_time_sessions SET last_beat_at=?,credited_ms=credited_ms+?,last_event_id=COALESCE(?,last_event_id),last_occurred_at=? WHERE viewer_hash=? AND session_id=? AND film_id=? AND last_beat_at=? AND (last_occurred_at IS NULL OR ?>last_occurred_at)",
        )
        .bind(
          atServer,
          credit,
          eventId,
          normalizedOccurredAt,
          viewer,
          session,
          filmId,
          row.last_beat_at,
          normalizedOccurredAt,
        )
    : db
        .prepare(
          `UPDATE watch_time_sessions SET last_beat_at=?,credited_ms=credited_ms+?
 WHERE viewer_hash=? AND session_id=? AND film_id=? AND last_beat_at=?
 AND NOT EXISTS (SELECT 1 FROM watch_film_progress WHERE viewer_hash=? AND film_id=? AND occurred_at>=?)`,
        )
        .bind(
          atServer,
          credit,
          viewer,
          session,
          filmId,
          row.last_beat_at,
          viewer,
          filmId,
          normalizedOccurredAt,
        );
  return commit(update, credit);
}
