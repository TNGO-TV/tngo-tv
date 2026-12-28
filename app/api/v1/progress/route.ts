import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requireViewer } from "../../../../lib/server/request";

type ProgressRequest = {
  eventId?: string;
  episodeId?: string;
  positionSeconds?: number;
  durationSeconds?: number;
  completed?: boolean;
  occurredAt?: string;
};

export async function PUT(request: Request) {
  const auth = await requireViewer(request);
  if (auth.response) return auth.response;

  let payload: ProgressRequest;
  try {
    payload = (await request.json()) as ProgressRequest;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }

  const eventId = payload.eventId?.trim() ?? "";
  const episodeId = payload.episodeId?.trim() ?? "";
  const occurredAt = payload.occurredAt?.trim() ?? "";
  const occurredAtMs = Date.parse(occurredAt);
  const positionSeconds = payload.positionSeconds;
  const durationSeconds = payload.durationSeconds;

  if (!eventId || eventId.length > 160 || !episodeId || episodeId.length > 160) {
    return apiError("INVALID_PROGRESS_EVENT", "Valid event and episode identifiers are required.");
  }
  if (
    !Number.isFinite(positionSeconds) ||
    !Number.isFinite(durationSeconds) ||
    (positionSeconds ?? -1) < 0 ||
    (durationSeconds ?? -1) < 0 ||
    (positionSeconds ?? 0) > 12 * 60 * 60 ||
    (durationSeconds ?? 0) > 12 * 60 * 60 ||
    ((durationSeconds ?? 0) > 0 && (positionSeconds ?? 0) > (durationSeconds ?? 0) + 30) ||
    !Number.isFinite(occurredAtMs)
  ) {
    return apiError("INVALID_PROGRESS_EVENT", "Playback progress values are invalid.");
  }
  const nowMs = Date.now();
  if (occurredAtMs > nowMs + 5 * 60 * 1000 || occurredAtMs < nowMs - 7 * 24 * 60 * 60 * 1000) {
    return apiError(
      "INVALID_PROGRESS_TIMESTAMP",
      "Playback progress must be recent and cannot be dated in the future.",
    );
  }

  const db = getD1();
  const episode = await db
    .prepare(
      `
      SELECT e.id
      FROM episodes e
      JOIN programmes p ON p.id = e.programme_id
      WHERE e.id = ? AND e.status = 'published' AND p.status = 'published'
      LIMIT 1
    `,
    )
    .bind(episodeId)
    .first<{ id: string }>();
  if (!episode) return apiError("EPISODE_NOT_FOUND", "The published episode was not found.", 404);

  const positionMs = Math.round((positionSeconds ?? 0) * 1000);
  const durationMs = Math.round((durationSeconds ?? 0) * 1000);
  const now = new Date().toISOString();
  const normalizedOccurredAt = new Date(occurredAtMs).toISOString();
  const payloadSha256 = await sha256Hex(
    JSON.stringify({
      accountUserId: auth.principal.accountUserId,
      episodeId,
      positionMs,
      durationMs,
      completed: Boolean(payload.completed),
      occurredAt: normalizedOccurredAt,
    }),
  );

  // An identical replay can repair an absent projection. A conflicting event can never project.
  const projection = db
    .prepare(
      `
      INSERT INTO playback_progress
        (id, user_email, account_user_id, episode_id, position_ms, duration_ms, completed,
         last_event_id, occurred_at, updated_at)
      SELECT ?, '', ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM playback_progress_events
        WHERE id=? AND account_user_id=? AND episode_id=? AND payload_sha256=?)
      ON CONFLICT(account_user_id, episode_id) WHERE account_user_id IS NOT NULL DO UPDATE SET
        position_ms = excluded.position_ms,
        duration_ms = excluded.duration_ms,
        completed = excluded.completed,
        last_event_id = excluded.last_event_id,
        occurred_at = excluded.occurred_at,
        updated_at = excluded.updated_at
      WHERE excluded.occurred_at > playback_progress.occurred_at
         OR (
           excluded.occurred_at = playback_progress.occurred_at
           AND (
             excluded.completed > playback_progress.completed
             OR (
               excluded.completed = playback_progress.completed
               AND (
                 excluded.position_ms > playback_progress.position_ms
                 OR (
                   excluded.position_ms = playback_progress.position_ms
                   AND excluded.last_event_id > playback_progress.last_event_id
                 )
               )
             )
           )
         )
    `,
    )
    .bind(
      `progress_${crypto.randomUUID()}`,
      auth.principal.accountUserId,
      episodeId,
      positionMs,
      durationMs,
      payload.completed ? 1 : 0,
      eventId,
      normalizedOccurredAt,
      now,
      eventId,
      auth.principal.accountUserId,
      episodeId,
      payloadSha256,
    );

  const record = db
    .prepare(
      `
      INSERT OR IGNORE INTO playback_progress_events
        (id, user_email, account_user_id, episode_id, payload_sha256, occurred_at, created_at)
      VALUES (?, '', ?, ?, ?, ?, ?)
    `,
    )
    .bind(
      eventId,
      auth.principal.accountUserId,
      episodeId,
      payloadSha256,
      normalizedOccurredAt,
      now,
    );
  // A lost commit response must not release an accepted event ID for reuse.
  const [receipt] = await db.batch([record, projection]);
  if (Number(receipt.meta.changes ?? 0) === 0) {
    const existing = await db
      .prepare(
        `
        SELECT payload_sha256 AS payloadSha256
        FROM playback_progress_events
        WHERE id = ? AND account_user_id = ?
        LIMIT 1
      `,
      )
      .bind(eventId, auth.principal.accountUserId)
      .first<{ payloadSha256: string }>();
    if (existing?.payloadSha256 === payloadSha256) {
      return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    }
    return apiError(
      "PROGRESS_EVENT_CONFLICT",
      "That progress event identifier has already been used with different data.",
      409,
    );
  }

  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
