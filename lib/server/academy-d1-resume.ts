import { getD1 } from "../../db";
import { authorizeD1Lesson, academyFailure, type D1Lesson } from "./academy-d1";
import { sha256Hex } from "./crypto";
export async function d1MediaRevision(lesson: D1Lesson) {
  return sha256Hex(
    JSON.stringify([
      lesson.id,
      lesson.mux_asset_id,
      lesson.mux_playback_id,
      lesson.duration_seconds,
    ]),
  );
}
export async function readD1Resume(courseId: string, lessonId: string, userId: string) {
  const { lesson, enrollmentId } = await authorizeD1Lesson(courseId, lessonId, userId);
  if (lesson.kind !== "video") return academyFailure();
  const mediaRevision = await d1MediaRevision(lesson),
    resumeScope = await sha256Hex(JSON.stringify([userId, enrollmentId, courseId, lessonId]));
  const saved = await getD1()
    .prepare(
      "SELECT position_ms AS positionMs,version,media_revision AS mediaRevision,updated_at AS updatedAt FROM lesson_resume WHERE account_user_id=? AND lesson_id=?",
    )
    .bind(userId, lessonId)
    .first<{ positionMs: number; version: number; mediaRevision: string; updatedAt: string }>();
  return {
    resumeScope,
    mediaRevision,
    positionMs:
      saved?.mediaRevision === mediaRevision
        ? Math.min(saved.positionMs, lesson.duration_seconds * 1000)
        : 0,
    version: saved?.version ?? 0,
    updatedAt: saved?.updatedAt ?? null,
  };
}
export async function saveD1Resume(
  courseId: string,
  lessonId: string,
  userId: string,
  input: unknown,
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return academyFailure("Invalid position.", 400);
  const body = input as {
    resumeScope: string;
    mediaRevision: string;
    positionMs: number;
    expectedVersion: number;
  };
  if (
    Object.keys(body).some(
      (k) => !["resumeScope", "mediaRevision", "positionMs", "expectedVersion"].includes(k),
    ) ||
    !Number.isSafeInteger(body.positionMs) ||
    body.positionMs < 0 ||
    !Number.isSafeInteger(body.expectedVersion) ||
    body.expectedVersion < 0
  )
    return academyFailure("Invalid position.", 400);
  const current = await readD1Resume(courseId, lessonId, userId);
  if (body.resumeScope !== current.resumeScope || body.mediaRevision !== current.mediaRevision)
    return academyFailure("Video changed. Reload.", 409);
  const { lesson } = await authorizeD1Lesson(courseId, lessonId, userId),
    position = Math.min(body.positionMs, lesson.duration_seconds * 1000);
  const result = await getD1()
    .prepare(
      `INSERT INTO lesson_resume(account_user_id,lesson_id,position_ms,media_revision)
 SELECT ?,?,?,? WHERE ?=0 AND NOT EXISTS(SELECT 1 FROM lesson_resume WHERE account_user_id=? AND lesson_id=?)
 ON CONFLICT(account_user_id,lesson_id) DO NOTHING`,
    )
    .bind(userId, lessonId, position, current.mediaRevision, body.expectedVersion, userId, lessonId)
    .run();
  if (!result.meta.changes) {
    const update = await getD1()
      .prepare(
        "UPDATE lesson_resume SET position_ms=?,media_revision=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE account_user_id=? AND lesson_id=? AND version=?",
      )
      .bind(position, current.mediaRevision, userId, lessonId, body.expectedVersion)
      .run();
    if (!update.meta.changes) {
      const replay = await readD1Resume(courseId, lessonId, userId);
      if (
        replay.version === body.expectedVersion + 1 &&
        replay.positionMs === position &&
        replay.mediaRevision === body.mediaRevision
      )
        return replay;
      return academyFailure("Saved place changed. Reload.", 409);
    }
  }
  return readD1Resume(courseId, lessonId, userId);
}
