import { getD1 } from "../../../../../../db";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyCourse,
} from "../../../../../../lib/server/academy-studio";
import {
  academyCourseReadiness,
  academySnapshotHash,
  academyWorkflowSnapshot,
} from "../../../../../../lib/server/academy-workflow";
import { channelAuditStatement } from "../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ courseId: string }> };

type SubmitInput = {
  expectedVersion?: unknown;
  rightsConfirmed?: unknown;
};

type SubmissionState = {
  programmeStatus: string;
  programmeVersion: number;
  rightsConfirmed: number | boolean;
  moduleCount: number;
  draftModuleCount: number;
  lessonCount: number;
  readyLessonCount: number;
  readyEpisodeCount: number;
  invalidLessonPayloadCount: number;
  insecureVideoCount: number;
  invalidCourseAssetCount: number;
  instructorApproved: number | boolean;
};

export async function POST(request: Request, context: RouteContext) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(
    request,
    courseId,
    "brand_admin",
    { sameOrigin: true },
  );
  if (auth.response) return auth.response;

  try {
    const payload = parseSubmitInput(
      await readAcademyStudioJson<unknown>(request, 8 * 1024),
    );
    const expectedVersion = Number(payload.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_REQUIRED",
        "Refresh this course before submitting it.",
        409,
      );
    }
    if (payload.rightsConfirmed !== true) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_RIGHTS_REQUIRED",
        "Confirm the rights and permissions before submitting this course.",
      );
    }
    if (
      auth.course.version !== expectedVersion ||
      auth.course.status !== "draft"
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "This course changed. Refresh before submitting it.",
        409,
      );
    }

    const db = getD1();
    const [snapshot, state] = await Promise.all([
      academyWorkflowSnapshot(courseId, db),
      submissionState(db, courseId),
    ]);
    if (!snapshot || !state) return courseNotFound();
    if (
      snapshot.course.version !== expectedVersion ||
      snapshot.course.status !== "draft" ||
      state.programmeStatus !== "draft"
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "This course changed. Refresh before submitting it.",
        409,
      );
    }

    const issues = new Set(academyCourseReadiness(snapshot));
    if (
      state.moduleCount < 1 ||
      state.draftModuleCount !== state.moduleCount
    ) {
      issues.add("MODULES_NOT_READY");
    }
    if (
      state.lessonCount < 1 ||
      state.readyLessonCount !== state.lessonCount ||
      state.readyEpisodeCount !== state.lessonCount
    ) {
      issues.add("LESSONS_NOT_READY");
    }
    if (state.invalidLessonPayloadCount > 0) {
      issues.add("LESSON_CONTENT_INCOMPLETE");
    }
    if (state.insecureVideoCount > 0) {
      issues.add("PROTECTED_VIDEO_NOT_READY");
    }
    if (state.invalidCourseAssetCount > 0) {
      issues.add("COURSE_ARTWORK_NOT_READY");
    }
    if (!Boolean(state.instructorApproved)) {
      issues.add("APPROVED_INSTRUCTOR_REQUIRED");
    }
    if (issues.size > 0) return readinessResponse([...issues]);

    // The locked snapshot describes the exact post-submit state. This makes a
    // later review comparison meaningful without treating the submit mutation
    // itself as tampering.
    const lockedSnapshot = {
      ...snapshot,
      course: {
        ...snapshot.course,
        status: "pending_review",
        version: expectedVersion + 1,
        rightsConfirmed: true,
      },
    };
    const reviewSnapshotJson = JSON.stringify(lockedSnapshot);
    const reviewSnapshotSha256 = await academySnapshotHash(lockedSnapshot);
    const nextRevision = await db
      .prepare(`
        SELECT COALESCE(MAX(revision_number), 0) + 1 AS revisionNumber
        FROM content_revisions
        WHERE organization_id = 'org_tngo'
          AND subject_type = 'academy_course'
          AND subject_id = ?
      `)
      .bind(courseId)
      .first<{ revisionNumber: number }>();
    const revisionNumber = Number(nextRevision?.revisionNumber ?? 1);
    const revisionId = `revision_academy_course_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const auditChannelId =
      auth.course.instructorChannelId ?? auth.course.academyChannelId;
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.principal.isOwner
        ? "owner"
        : (auth.channel?.role ?? "brand_admin"),
      channelId: auditChannelId,
      action: "academy.course.submitted",
      entityType: "academy_course",
      entityId: courseId,
      request,
      payload: {
        revisionId,
        revisionNumber,
        reviewSnapshotSha256,
        rightsConfirmed: true,
        automaticPublish: false,
        automaticSyndication: false,
      },
      guard: {
        clause: `
          EXISTS (
            SELECT 1
            FROM academy_courses course
            JOIN programmes programme
              ON programme.id = course.programme_id
             AND programme.organization_id = course.organization_id
            JOIN content_revisions revision
              ON revision.id = ?
             AND revision.organization_id = course.organization_id
             AND revision.subject_type = 'academy_course'
             AND revision.subject_id = course.programme_id
            WHERE course.programme_id = ?
              AND course.organization_id = 'org_tngo'
              AND course.status = 'pending_review'
              AND course.version = ?
              AND course.review_snapshot_sha256 = ?
              AND course.submitted_by = ?
              AND course.submitted_at = ?
              AND course.automatic_publish = 0
              AND course.automatic_syndication = 0
              AND programme.status = 'pending_review'
              AND programme.rights_confirmed = 1
              AND revision.status = 'submitted'
              AND revision.snapshot_sha256 = ?
          )
        `,
        binds: [
          revisionId,
          courseId,
          expectedVersion + 1,
          reviewSnapshotSha256,
          auth.principal.actor,
          now,
          reviewSnapshotSha256,
        ],
      },
    });

    let results: D1Result<unknown>[];
    try {
      results = await db.batch([
        db
          .prepare(`
            UPDATE programmes
            SET status = 'pending_review',
                rights_confirmed = 1,
                version = version + 1,
                updated_at = ?
            WHERE id = ?
              AND organization_id = 'org_tngo'
              AND status = 'draft'
              AND version = ?
              AND EXISTS (
                SELECT 1
                FROM academy_courses course
                WHERE course.programme_id = programmes.id
                  AND course.organization_id = programmes.organization_id
                  AND course.status = 'draft'
                  AND course.version = ?
                  AND course.automatic_publish = 0
                  AND course.automatic_syndication = 0
              )
          `)
          .bind(now, courseId, state.programmeVersion, expectedVersion),
        db
          .prepare(`
            UPDATE academy_courses
            SET status = CASE
                  WHEN EXISTS (
                    SELECT 1 FROM programmes programme
                    WHERE programme.id = academy_courses.programme_id
                      AND programme.organization_id = academy_courses.organization_id
                      AND programme.status = 'pending_review'
                      AND programme.rights_confirmed = 1
                  )
                  AND EXISTS (
                    SELECT 1 FROM academy_modules module
                    WHERE module.organization_id = academy_courses.organization_id
                      AND module.course_id = academy_courses.programme_id
                      AND module.status = 'draft'
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM academy_modules module
                    WHERE module.organization_id = academy_courses.organization_id
                      AND module.course_id = academy_courses.programme_id
                      AND module.status NOT IN ('draft', 'archived')
                  )
                  AND EXISTS (
                    SELECT 1 FROM academy_lessons lesson
                    WHERE lesson.organization_id = academy_courses.organization_id
                      AND lesson.course_id = academy_courses.programme_id
                      AND lesson.status = 'ready'
                  )
                  AND NOT EXISTS (
                    SELECT 1
                    FROM academy_lessons lesson
                    JOIN episodes episode
                      ON episode.id = lesson.episode_id
                     AND episode.organization_id = lesson.organization_id
                     AND episode.programme_id = lesson.course_id
                    LEFT JOIN media_assets asset
                      ON asset.id = lesson.video_asset_id
                     AND asset.organization_id = lesson.organization_id
                    WHERE lesson.organization_id = academy_courses.organization_id
                      AND lesson.course_id = academy_courses.programme_id
                      AND lesson.status <> 'archived'
                      AND (
                        lesson.status <> 'ready'
                        OR episode.status <> 'ready'
                        OR (lesson.lesson_type = 'video' AND (
                          asset.id IS NULL
                          OR asset.status <> 'ready'
                          OR asset.stream_access_policy <> 'signed_required'
                        ))
                      )
                  )
                  AND EXISTS (
                    SELECT 1
                    FROM academy_instructor_profiles profile
                    JOIN channels instructor
                      ON instructor.id = profile.channel_id
                     AND instructor.organization_id = profile.organization_id
                    WHERE profile.channel_id = academy_courses.instructor_channel_id
                      AND profile.organization_id = academy_courses.organization_id
                      AND profile.verification_status = 'verified'
                      AND profile.status = 'active'
                      AND instructor.channel_type = 'instructor'
                      AND instructor.verification_status = 'verified'
                      AND instructor.publishing_status = 'active'
                  )
                  AND (academy_courses.cover_asset_id IS NULL OR EXISTS (
                    SELECT 1 FROM media_assets cover
                    WHERE cover.id = academy_courses.cover_asset_id
                      AND cover.organization_id = academy_courses.organization_id
                      AND cover.status = 'ready'
                  ))
                  AND (academy_courses.trailer_asset_id IS NULL OR EXISTS (
                    SELECT 1 FROM media_assets trailer
                    WHERE trailer.id = academy_courses.trailer_asset_id
                      AND trailer.organization_id = academy_courses.organization_id
                      AND trailer.status = 'ready'
                      AND trailer.stream_access_policy = 'signed_required'
                  ))
                  THEN 'pending_review'
                  ELSE 'readiness_failed'
                END,
                review_snapshot_json = ?,
                review_snapshot_sha256 = ?,
                submitted_by = ?,
                submitted_at = ?,
                updated_by = ?,
                version = version + 1,
                updated_at = ?,
                automatic_publish = 0,
                automatic_syndication = 0
            WHERE programme_id = ?
              AND organization_id = 'org_tngo'
              AND status = 'draft'
              AND version = ?
              AND automatic_publish = 0
              AND automatic_syndication = 0
          `)
          .bind(
            reviewSnapshotJson,
            reviewSnapshotSha256,
            auth.principal.actor,
            now,
            auth.principal.actor,
            now,
            courseId,
            expectedVersion,
          ),
        db
          .prepare(`
            INSERT INTO content_revisions
              (id, organization_id, subject_type, subject_id, revision_number,
               snapshot_json, snapshot_sha256, status, created_by,
               submitted_at, created_at)
            SELECT ?, 'org_tngo', 'academy_course', ?, ?, ?, ?, 'submitted',
                   ?, ?, ?
            WHERE EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = ?
                AND course.organization_id = 'org_tngo'
                AND course.status = 'pending_review'
                AND course.version = ?
                AND course.review_snapshot_sha256 = ?
                AND course.submitted_by = ?
                AND course.submitted_at = ?
                AND course.automatic_publish = 0
                AND course.automatic_syndication = 0
            )
          `)
          .bind(
            revisionId,
            courseId,
            revisionNumber,
            reviewSnapshotJson,
            reviewSnapshotSha256,
            auth.principal.actor,
            now,
            now,
            courseId,
            expectedVersion + 1,
            reviewSnapshotSha256,
            auth.principal.actor,
            now,
          ),
        audit,
      ]);
    } catch (reason) {
      if (isReadinessRace(reason)) {
        throw new AcademyStudioInputError(
          "ACADEMY_COURSE_READINESS_CHANGED",
          "The course readiness changed during submission. Refresh and review the course before trying again.",
          409,
        );
      }
      throw reason;
    }

    if (results.some((result) => Number(result.meta.changes ?? 0) !== 1)) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "This course changed. Refresh before submitting it.",
        409,
      );
    }

    return Response.json(
      {
        course: {
          id: courseId,
          status: "pending_review",
          version: expectedVersion + 1,
          rightsConfirmed: true,
        },
        review: {
          revisionId,
          revisionNumber,
          snapshotSha256: reviewSnapshotSha256,
          submittedAt: now,
        },
        publication: {
          published: false,
          automaticPublish: false,
          automaticSyndication: false,
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return academyStudioError(reason);
  }
}

async function submissionState(db: D1Database, courseId: string) {
  return db
    .prepare(`
      SELECT programme.status AS programmeStatus,
             programme.version AS programmeVersion,
             programme.rights_confirmed AS rightsConfirmed,
             (SELECT COUNT(*) FROM academy_modules module
               WHERE module.organization_id = course.organization_id
                 AND module.course_id = course.programme_id
                 AND module.status <> 'archived') AS moduleCount,
             (SELECT COUNT(*) FROM academy_modules module
               WHERE module.organization_id = course.organization_id
                 AND module.course_id = course.programme_id
                 AND module.status = 'draft') AS draftModuleCount,
             (SELECT COUNT(*) FROM academy_lessons lesson
               WHERE lesson.organization_id = course.organization_id
                 AND lesson.course_id = course.programme_id
                 AND lesson.status <> 'archived') AS lessonCount,
             (SELECT COUNT(*) FROM academy_lessons lesson
               WHERE lesson.organization_id = course.organization_id
                 AND lesson.course_id = course.programme_id
                 AND lesson.status = 'ready') AS readyLessonCount,
             (SELECT COUNT(*)
                FROM academy_lessons lesson
                JOIN episodes episode
                  ON episode.id = lesson.episode_id
                 AND episode.organization_id = lesson.organization_id
                 AND episode.programme_id = lesson.course_id
               WHERE lesson.organization_id = course.organization_id
                 AND lesson.course_id = course.programme_id
                 AND lesson.status = 'ready'
                 AND episode.status = 'ready') AS readyEpisodeCount,
             (SELECT COUNT(*)
                FROM academy_lessons lesson
               WHERE lesson.organization_id = course.organization_id
                 AND lesson.course_id = course.programme_id
                 AND lesson.status <> 'archived'
                 AND (
                   (lesson.lesson_type = 'video' AND lesson.video_asset_id IS NULL)
                   OR (lesson.lesson_type = 'article'
                     AND length(trim(coalesce(lesson.article_body, ''))) = 0)
                   OR lesson.lesson_type NOT IN ('video', 'article')
                 )) AS invalidLessonPayloadCount,
             (SELECT COUNT(*)
                FROM academy_lessons lesson
                LEFT JOIN media_assets asset
                  ON asset.id = lesson.video_asset_id
                 AND asset.organization_id = lesson.organization_id
               WHERE lesson.organization_id = course.organization_id
                 AND lesson.course_id = course.programme_id
                 AND lesson.status <> 'archived'
                 AND lesson.lesson_type = 'video'
                 AND (
                   asset.id IS NULL
                   OR asset.status <> 'ready'
                   OR asset.stream_access_policy <> 'signed_required'
                 )) AS insecureVideoCount,
             (CASE WHEN course.cover_asset_id IS NOT NULL AND NOT EXISTS (
                    SELECT 1 FROM media_assets cover
                    WHERE cover.id = course.cover_asset_id
                      AND cover.organization_id = course.organization_id
                      AND cover.status = 'ready'
                  ) THEN 1 ELSE 0 END
              + CASE WHEN course.trailer_asset_id IS NOT NULL AND NOT EXISTS (
                    SELECT 1 FROM media_assets trailer
                    WHERE trailer.id = course.trailer_asset_id
                      AND trailer.organization_id = course.organization_id
                      AND trailer.status = 'ready'
                      AND trailer.stream_access_policy = 'signed_required'
                  ) THEN 1 ELSE 0 END) AS invalidCourseAssetCount,
             CASE WHEN EXISTS (
               SELECT 1
               FROM academy_instructor_profiles profile
               JOIN channels instructor
                 ON instructor.id = profile.channel_id
                AND instructor.organization_id = profile.organization_id
               WHERE profile.channel_id = course.instructor_channel_id
                 AND profile.organization_id = course.organization_id
                 AND profile.verification_status = 'verified'
                 AND profile.status = 'active'
                 AND instructor.channel_type = 'instructor'
                 AND instructor.verification_status = 'verified'
                 AND instructor.publishing_status = 'active'
             ) THEN 1 ELSE 0 END AS instructorApproved
      FROM academy_courses course
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
       AND programme.channel_id = course.academy_channel_id
      WHERE course.organization_id = 'org_tngo'
        AND course.programme_id = ?
      LIMIT 1
    `)
    .bind(courseId)
    .first<SubmissionState>();
}

function parseSubmitInput(value: unknown): SubmitInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_SUBMIT_INVALID",
      "The course submission must be a JSON object.",
    );
  }
  const allowed = new Set(["expectedVersion", "rightsConfirmed"]);
  const unknownKey = Object.keys(value).find((key) => !allowed.has(key));
  if (unknownKey) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_SUBMIT_FIELD_UNKNOWN",
      `The field "${unknownKey}" is not accepted for course submission.`,
    );
  }
  return value as SubmitInput;
}

function readinessResponse(issues: string[]) {
  return Response.json(
    {
      error: "ACADEMY_COURSE_NOT_READY",
      message:
        "Complete the course brief, instructor approval and every protected lesson before submitting.",
      issues,
    },
    { status: 409, headers: { "cache-control": "no-store" } },
  );
}

function courseNotFound() {
  return Response.json(
    {
      error: "ACADEMY_COURSE_NOT_FOUND",
      message: "The course was not found.",
    },
    { status: 404, headers: { "cache-control": "no-store" } },
  );
}

function isReadinessRace(reason: unknown) {
  const message = String(reason).toLowerCase();
  return (
    message.includes("academy course review requires") ||
    message.includes("readiness_failed") ||
    message.includes("academy_courses_status_check") ||
    message.includes("academy_courses_review_lifecycle_check")
  );
}
