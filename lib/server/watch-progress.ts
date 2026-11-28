import { getD1 } from "../../db";
import { getPublicWatchFilm } from "./public-watch-film";
import { SocialError } from "../domain/social";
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
  return { ok: true };
}
