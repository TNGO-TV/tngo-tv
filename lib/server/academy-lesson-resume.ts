import { getD1 } from "../../db";
import { academyEnrollmentAccessPredicate } from "./academy-access";
import { AcademyLearnerInputError, type AcademyLearnerPrincipal } from "./academy-learner";
import { sha256Hex } from "./crypto";

export type AcademyLessonResume = {
  resumeScope: string;
  mediaRevision: string;
  positionMs: number;
  version: number;
  updatedAt: string | null;
};

type MediaIdentity = { publishedRevisionId: string; assetId: string; providerAssetId: string };
type ResumeRow = MediaIdentity & {
  enrollmentId: string;
  durationMs: number;
  positionMs: number | null;
  version: number | null;
  updatedAt: string | null;
};

// Neither provider identifiers nor signed playback URLs are exposed as resume keys.
// Playback uses this same identity to prevent applying a seek to replaced media.
export function academyLessonMediaRevision(media: MediaIdentity) {
  return sha256Hex(JSON.stringify([
    "academy_lesson_resume_v1", media.publishedRevisionId, media.assetId,
    "cloudflare_stream", media.providerAssetId,
  ]));
}

// A known asset duration is an upper bound even when lesson metadata is longer.
// Without any trusted duration, retaining the start is safer than a client bound.
const duration = `CASE
  WHEN asset.duration_ms > 0 AND lesson.duration_seconds > 0
    THEN min(asset.duration_ms, lesson.duration_seconds * 1000)
  WHEN asset.duration_ms > 0 THEN asset.duration_ms
  WHEN lesson.duration_seconds > 0 THEN lesson.duration_seconds * 1000
  ELSE 0 END`;

// Recheck every native access gate and exact screened media inside the write.
// Reading a valid enrollment before a revocation cannot authorize a later save.
const accessibleMedia = `
  FROM academy_enrollments enrollment
  JOIN academy_courses course ON course.programme_id = enrollment.course_id
    AND course.organization_id = enrollment.organization_id
  JOIN programmes programme ON programme.id = course.programme_id
    AND programme.organization_id = course.organization_id
  JOIN channels academy_channel ON academy_channel.id = course.academy_channel_id
    AND academy_channel.organization_id = course.organization_id
  JOIN channels instructor ON instructor.id = course.instructor_channel_id
    AND instructor.organization_id = course.organization_id
  JOIN academy_instructor_profiles profile ON profile.channel_id = instructor.id
    AND profile.organization_id = instructor.organization_id
  JOIN academy_lessons lesson ON lesson.course_id = course.programme_id
    AND lesson.organization_id = course.organization_id
  JOIN academy_modules module ON module.id = lesson.module_id
    AND module.course_id = lesson.course_id AND module.organization_id = lesson.organization_id
  JOIN episodes episode ON episode.id = lesson.episode_id
    AND episode.organization_id = lesson.organization_id AND episode.programme_id = lesson.course_id
  JOIN content_revisions revision ON revision.id = episode.published_revision_id
    AND revision.organization_id = episode.organization_id
    AND revision.subject_type = 'episode' AND revision.subject_id = episode.id
    AND revision.status = 'approved'
  JOIN media_assets asset ON asset.id = lesson.video_asset_id
    AND asset.organization_id = lesson.organization_id AND asset.kind = 'video'
    AND asset.status = 'ready' AND asset.video_provider = 'cloudflare_stream'
    AND asset.stream_access_policy = 'signed_required' AND length(asset.provider_asset_id) > 0
  JOIN academy_media_uploads upload ON upload.asset_id = asset.id
    AND upload.organization_id = lesson.organization_id AND upload.course_id = lesson.course_id
    AND upload.lesson_id = lesson.episode_id AND upload.purpose = 'lesson'
    AND upload.status = 'approved' AND upload.reviewed_by IS NOT NULL
    AND upload.provider_asset_id = asset.provider_asset_id
  JOIN academy_media_screenings screening ON screening.upload_id = upload.id
    AND screening.asset_id = asset.id AND screening.provider_asset_id = asset.provider_asset_id
    AND screening.media_version = upload.version - 1 AND screening.decision = 'approve'
  LEFT JOIN academy_lesson_resume resume ON resume.enrollment_id = enrollment.id
    AND resume.organization_id = enrollment.organization_id AND resume.lesson_episode_id = lesson.episode_id
    AND resume.published_revision_id = revision.id AND resume.media_asset_id = asset.id
    AND resume.provider_asset_id = asset.provider_asset_id
  WHERE enrollment.organization_id = ? AND enrollment.course_id = ? AND lesson.episode_id = ?
    AND enrollment.account_user_id = ? AND enrollment.user_email = ?
    AND enrollment.status IN ('active', 'completed')
    AND course.status = 'published' AND course.published_at IS NOT NULL
    AND course.automatic_publish = 0 AND course.automatic_syndication = 0
    AND ${academyEnrollmentAccessPredicate}
    AND programme.status = 'published' AND programme.rights_confirmed = 1
    AND instructor.channel_type = 'instructor' AND instructor.verification_status = 'verified'
    AND instructor.publishing_status = 'active'
    AND profile.verification_status = 'verified' AND profile.status = 'active'
    AND module.status = 'published' AND lesson.status = 'published' AND episode.status = 'published'
    AND lesson.lesson_type = 'video'
`;

function scope(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string) {
  return [principal.organizationId, courseId, lessonId, principal.accountUserId, principal.actor];
}

async function readResume(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string) {
  const row = await getD1().prepare(`SELECT enrollment.id AS enrollmentId, revision.id AS publishedRevisionId, asset.id AS assetId,
      asset.provider_asset_id AS providerAssetId, ${duration} AS durationMs,
      resume.position_ms AS positionMs, resume.version, resume.updated_at AS updatedAt ${accessibleMedia}`)
    .bind(...scope(principal, courseId, lessonId)).first<ResumeRow>();
  if (!row) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
  const resume: AcademyLessonResume = {
    resumeScope: await sha256Hex(JSON.stringify([
      "academy_lesson_resume_scope_v1", principal.organizationId, principal.accountUserId,
      principal.actor, row.enrollmentId, courseId, lessonId,
    ])),
    mediaRevision: await academyLessonMediaRevision(row),
    positionMs: Math.min(Number(row.positionMs ?? 0), Number(row.durationMs)),
    version: Number(row.version ?? 0),
    updatedAt: row.updatedAt,
  };
  return { row, resume };
}

export async function getAcademyLessonResume(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string): Promise<AcademyLessonResume> {
  return (await readResume(principal, courseId, lessonId)).resume;
}

export async function saveAcademyLessonResume(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string, input: unknown): Promise<AcademyLessonResume> {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(key => !["resumeScope", "mediaRevision", "positionMs", "expectedVersion"].includes(key))) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_INVALID", "Submit the current learner scope, video revision, position and saved version.");
  }
  const { resumeScope, mediaRevision, positionMs, expectedVersion } = input as { resumeScope?: unknown; mediaRevision?: unknown; positionMs?: unknown; expectedVersion?: unknown };
  if (typeof resumeScope !== "string" || !/^[a-f0-9]{64}$/.test(resumeScope)) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_SCOPE_REQUIRED", "Reload your saved position for the current account before saving.", 409);
  }
  if (typeof mediaRevision !== "string" || !/^[a-f0-9]{64}$/.test(mediaRevision)) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_REVISION_REQUIRED", "Reload the current lesson video before saving.", 409);
  }
  if (typeof positionMs !== "number" || !Number.isSafeInteger(positionMs) || positionMs < 0) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_POSITION_INVALID", "Video position must be a non-negative whole number of milliseconds.");
  }
  if (typeof expectedVersion !== "number" || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= Number.MAX_SAFE_INTEGER) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_VERSION_REQUIRED", "Reload your saved video position before trying again.", 409);
  }
  const { row, resume } = await readResume(principal, courseId, lessonId);
  if (resume.resumeScope !== resumeScope) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_SCOPE_CHANGED", "Your learner account changed. Reload the lesson to continue.", 409);
  }
  if (resume.mediaRevision !== mediaRevision) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_MEDIA_CHANGED", "This lesson video changed. Reload it to continue.", 409);
  }
  const saved = await getD1().prepare(`INSERT INTO academy_lesson_resume
      (id, organization_id, enrollment_id, lesson_episode_id, published_revision_id,
       media_asset_id, provider_asset_id, media_revision, position_ms, version, updated_at)
      SELECT ?, enrollment.organization_id, enrollment.id, lesson.episode_id, revision.id,
        asset.id, asset.provider_asset_id, ?, min(?, ${duration}), 1, ? ${accessibleMedia}
        AND enrollment.id = ? AND revision.id = ? AND asset.id = ? AND asset.provider_asset_id = ?
        AND ((resume.id IS NULL AND ? = 0) OR resume.version = ?)
      ON CONFLICT(enrollment_id, lesson_episode_id, media_revision) DO UPDATE SET
        position_ms = excluded.position_ms, version = academy_lesson_resume.version + 1,
        updated_at = excluded.updated_at
      WHERE academy_lesson_resume.version = ?
      RETURNING position_ms AS positionMs, version, updated_at AS updatedAt`)
    .bind(`academy_resume_${crypto.randomUUID()}`, mediaRevision, positionMs, new Date().toISOString(),
      ...scope(principal, courseId, lessonId), row.enrollmentId, row.publishedRevisionId, row.assetId, row.providerAssetId,
      expectedVersion, expectedVersion, expectedVersion)
    .first<{ positionMs: number; version: number; updatedAt: string }>();
  if (saved) return { resumeScope, mediaRevision, ...saved };

  // A retried response may have been lost. Only the immediately preceding same
  // write is idempotent; an intervening edit always requires a fresh version.
  const current = await readResume(principal, courseId, lessonId);
  if (current.resume.resumeScope !== resumeScope) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_SCOPE_CHANGED", "Your learner account changed. Reload the lesson to continue.", 409);
  }
  if (current.resume.mediaRevision !== mediaRevision) {
    throw new AcademyLearnerInputError("ACADEMY_RESUME_MEDIA_CHANGED", "This lesson video changed. Reload it to continue.", 409);
  }
  if (current.resume.version === expectedVersion + 1
    && current.resume.positionMs === Math.min(positionMs, Number(current.row.durationMs))) return current.resume;
  throw new AcademyLearnerInputError("ACADEMY_RESUME_CONFLICT", "Your saved position changed in another window. Reload it before trying again.", 409);
}
