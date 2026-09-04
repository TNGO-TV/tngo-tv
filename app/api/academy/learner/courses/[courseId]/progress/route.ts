import { getD1 } from "../../../../../../../db";
import {
  AcademyLearnerInputError,
  academyLearnerCourseNotFound,
  academyLearnerError,
  academyLearnerId,
  readAcademyLearnerJson,
  requireAcademyLearner,
} from "../../../../../../../lib/server/academy-learner";
import { sha256Hex } from "../../../../../../../lib/server/crypto";
import { requestId } from "../../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ courseId: string }> };

type ProgressInput = {
  lessonId?: unknown;
  eventId?: unknown;
  progressPercent?: unknown;
  expectedVersion?: unknown;
};

type EnrollmentRow = {
  id: string;
  status: "active" | "completed";
  version: number;
};

type ProgressRow = {
  id: string;
  status: "in_progress" | "completed";
  progressPercent: number;
  version: number;
  startedAt: string;
  completedAt: string | null;
  lastEventId: string;
  lastEventSha256: string;
};

type EventAuditRow = {
  actorEmail: string;
  entityId: string;
  payloadJson: string;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { courseId: rawCourseId } = await context.params;
  const courseId = academyLearnerId(rawCourseId);
  if (!courseId) return academyLearnerCourseNotFound();

  try {
    const input = parseProgressInput(
      await readAcademyLearnerJson<unknown>(request, 8 * 1024),
    );
    const lessonId = academyLearnerId(String(input.lessonId ?? ""));
    if (!lessonId) {
      throw new AcademyLearnerInputError(
        "ACADEMY_LESSON_NOT_FOUND",
        "The lesson was not found.",
        404,
      );
    }
    const eventId = boundedEventId(input.eventId);
    const progressPercent = Number(input.progressPercent);
    const expectedVersion = Number(input.expectedVersion);
    if (
      !Number.isSafeInteger(progressPercent) ||
      progressPercent < 0 ||
      progressPercent > 100
    ) {
      throw new AcademyLearnerInputError(
        "ACADEMY_PROGRESS_PERCENT_INVALID",
        "Lesson progress must be a whole number from 0 to 100.",
      );
    }
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      throw new AcademyLearnerInputError(
        "ACADEMY_PROGRESS_VERSION_REQUIRED",
        "Refresh the lesson before recording progress.",
        409,
      );
    }

    const db = getD1();
    const enrollment = await loadFreeEnrollment(
      db,
      courseId,
      auth.principal.accountUserId,
      auth.principal.actor,
    );
    if (!enrollment) return academyLearnerCourseNotFound();

    const lesson = await loadPublishedLesson(db, courseId, lessonId);
    if (!lesson) {
      throw new AcademyLearnerInputError(
        "ACADEMY_LESSON_NOT_FOUND",
        "The lesson was not found.",
        404,
      );
    }

    const eventPayload = JSON.stringify({
      version: 1,
      eventId,
      courseId,
      enrollmentId: enrollment.id,
      lessonId,
      progressPercent,
      expectedVersion,
      accountUserId: auth.principal.accountUserId,
      userEmail: auth.principal.actor,
    });
    const eventSha256 = await sha256Hex(eventPayload);
    const eventAuditId = `audit_academy_progress_${await sha256Hex(eventId)}`;
    const priorEvent = await loadEventAudit(db, eventAuditId);
    if (priorEvent) {
      return replayedEventResponse(
        db,
        priorEvent,
        eventSha256,
        enrollment.id,
        lessonId,
        auth.principal.actor,
      );
    }

    if (enrollment.status === "completed") {
      throw new AcademyLearnerInputError(
        "ACADEMY_ENROLLMENT_COMPLETED",
        "This course enrollment is already complete.",
        409,
      );
    }

    const current = await loadProgress(db, enrollment.id, lessonId);
    if (
      (current && Number(current.version) !== expectedVersion) ||
      (!current && expectedVersion !== 0)
    ) {
      throw progressConflict();
    }
    if (current?.status === "completed") {
      throw new AcademyLearnerInputError(
        "ACADEMY_LESSON_ALREADY_COMPLETED",
        "This lesson is already complete.",
        409,
      );
    }
    if (current && progressPercent < Number(current.progressPercent)) {
      throw new AcademyLearnerInputError(
        "ACADEMY_PROGRESS_CANNOT_DECREASE",
        "Lesson progress cannot move backwards.",
        409,
      );
    }

    const now = new Date().toISOString();
    const nextStatus = progressPercent === 100 ? "completed" : "in_progress";
    const progressId = current?.id ?? `academy_progress_${crypto.randomUUID()}`;
    const progressWrite = current
      ? updateProgressStatement(db, {
          accountUserId: auth.principal.accountUserId,
          actor: auth.principal.actor,
          courseId,
          enrollmentId: enrollment.id,
          eventAuditId,
          eventId,
          eventSha256,
          expectedVersion,
          lessonId,
          nextStatus,
          now,
          progressId,
          progressPercent,
        })
      : insertProgressStatement(db, {
          accountUserId: auth.principal.accountUserId,
          actor: auth.principal.actor,
          courseId,
          enrollmentId: enrollment.id,
          eventAuditId,
          eventId,
          eventSha256,
          lessonId,
          nextStatus,
          now,
          progressId,
          progressPercent,
        });

    const auditPayload = JSON.stringify({
      eventSha256,
      courseId,
      enrollmentId: enrollment.id,
      lessonId,
      progressPercent,
      expectedVersion,
    });
    let results: D1Result<unknown>[];
    try {
      results = await db.batch([
        progressWrite,
        progressAuditStatement(db, {
          actor: auth.principal.actor,
          auditPayload,
          enrollmentId: enrollment.id,
          eventAuditId,
          eventId,
          eventSha256,
          lessonId,
          now,
          progressId,
          request,
        }),
        completeEnrollmentStatement(db, {
          accountUserId: auth.principal.accountUserId,
          actor: auth.principal.actor,
          courseId,
          enrollmentId: enrollment.id,
          eventId,
          eventSha256,
          lessonId,
          now,
          progressId,
        }),
      ]);
    } catch (reason) {
      if (isAcademyProgressConstraint(reason)) throw progressConflict();
      throw reason;
    }

    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1 ||
      Number(results[2]?.meta.changes ?? 0) > 1
    ) {
      const racedEvent = await loadEventAudit(db, eventAuditId);
      if (racedEvent) {
        return replayedEventResponse(
          db,
          racedEvent,
          eventSha256,
          enrollment.id,
          lessonId,
          auth.principal.actor,
        );
      }
      throw progressConflict();
    }

    const [saved, savedEnrollment] = await Promise.all([
      loadProgress(db, enrollment.id, lessonId),
      loadFreeEnrollment(
        db,
        courseId,
        auth.principal.accountUserId,
        auth.principal.actor,
      ),
    ]);
    if (!saved || !savedEnrollment) throw progressConflict();
    return progressResponse(saved, savedEnrollment.status, false);
  } catch (reason) {
    return academyLearnerError(reason);
  }
}

type ProgressWrite = {
  accountUserId: string;
  actor: string;
  courseId: string;
  enrollmentId: string;
  eventAuditId: string;
  eventId: string;
  eventSha256: string;
  lessonId: string;
  nextStatus: "in_progress" | "completed";
  now: string;
  progressId: string;
  progressPercent: number;
};

function insertProgressStatement(db: D1Database, input: ProgressWrite) {
  return db
    .prepare(`
      INSERT INTO academy_lesson_progress
        (id, organization_id, enrollment_id, lesson_episode_id, status,
         progress_percent, last_event_id, last_event_sha256, occurred_at,
         started_at, completed_at, version, updated_at)
      SELECT ?, 'org_tngo', enrollment.id, lesson.episode_id, ?, ?, ?, ?,
             ?, ?, ?, 1, ?
      FROM academy_enrollments enrollment
      JOIN academy_courses course
        ON course.programme_id = enrollment.course_id
       AND course.organization_id = enrollment.organization_id
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
      JOIN academy_lessons lesson
        ON lesson.course_id = enrollment.course_id
       AND lesson.organization_id = enrollment.organization_id
      JOIN academy_modules module
        ON module.id = lesson.module_id
       AND module.organization_id = lesson.organization_id
       AND module.course_id = lesson.course_id
      JOIN episodes episode
        ON episode.id = lesson.episode_id
       AND episode.organization_id = lesson.organization_id
       AND episode.programme_id = lesson.course_id
      JOIN content_revisions revision
        ON revision.id = episode.published_revision_id
       AND revision.organization_id = episode.organization_id
       AND revision.subject_type = 'episode'
       AND revision.subject_id = episode.id
       AND revision.status = 'approved'
      WHERE enrollment.id = ?
        AND enrollment.organization_id = 'org_tngo'
        AND enrollment.account_user_id = ?
        AND enrollment.user_email = ?
        AND enrollment.status = 'active'
        AND enrollment.course_id = ?
        AND enrollment.entitlement_id IS NULL
        AND course.status = 'published'
        AND course.published_at IS NOT NULL
        AND course.access_model = 'free'
        AND course.price_minor = 0
        AND course.automatic_publish = 0
        AND course.automatic_syndication = 0
        AND programme.status = 'published'
        AND programme.rights_confirmed = 1
        AND EXISTS (
          SELECT 1
          FROM channels instructor
          JOIN academy_instructor_profiles profile
            ON profile.channel_id = instructor.id
           AND profile.organization_id = instructor.organization_id
          WHERE instructor.id = course.instructor_channel_id
            AND instructor.organization_id = course.organization_id
            AND instructor.channel_type = 'instructor'
            AND instructor.verification_status = 'verified'
            AND instructor.publishing_status = 'active'
            AND profile.verification_status = 'verified'
            AND profile.status = 'active'
        )
        AND lesson.episode_id = ?
        AND lesson.status = 'published'
        AND module.status = 'published'
        AND episode.status = 'published'
        AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id = ?)
        AND NOT EXISTS (
          SELECT 1 FROM academy_lesson_progress existing
          WHERE existing.organization_id = enrollment.organization_id
            AND existing.enrollment_id = enrollment.id
            AND existing.lesson_episode_id = lesson.episode_id
        )
    `)
    .bind(
      input.progressId,
      input.nextStatus,
      input.progressPercent,
      input.eventId,
      input.eventSha256,
      input.now,
      input.now,
      input.nextStatus === "completed" ? input.now : null,
      input.now,
      input.enrollmentId,
      input.accountUserId,
      input.actor,
      input.courseId,
      input.lessonId,
      input.eventAuditId,
    );
}

function updateProgressStatement(
  db: D1Database,
  input: ProgressWrite & { expectedVersion: number },
) {
  return db
    .prepare(`
      UPDATE academy_lesson_progress
      SET status = ?, progress_percent = ?, last_event_id = ?,
          last_event_sha256 = ?, occurred_at = ?, completed_at = ?,
          version = version + 1, updated_at = ?
      WHERE id = ?
        AND organization_id = 'org_tngo'
        AND enrollment_id = ?
        AND lesson_episode_id = ?
        AND status = 'in_progress'
        AND version = ?
        AND progress_percent <= ?
        AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id = ?)
        AND EXISTS (
          SELECT 1
          FROM academy_enrollments enrollment
          JOIN academy_courses course
            ON course.programme_id = enrollment.course_id
           AND course.organization_id = enrollment.organization_id
          JOIN programmes programme
            ON programme.id = course.programme_id
           AND programme.organization_id = course.organization_id
          WHERE enrollment.id = academy_lesson_progress.enrollment_id
            AND enrollment.organization_id = academy_lesson_progress.organization_id
            AND enrollment.account_user_id = ?
            AND enrollment.user_email = ?
            AND enrollment.status = 'active'
            AND enrollment.course_id = ?
            AND enrollment.entitlement_id IS NULL
            AND course.status = 'published'
            AND course.published_at IS NOT NULL
            AND course.access_model = 'free'
            AND course.price_minor = 0
            AND course.automatic_publish = 0
            AND course.automatic_syndication = 0
            AND programme.status = 'published'
            AND programme.rights_confirmed = 1
            AND EXISTS (
              SELECT 1
              FROM channels instructor
              JOIN academy_instructor_profiles profile
                ON profile.channel_id = instructor.id
               AND profile.organization_id = instructor.organization_id
              WHERE instructor.id = course.instructor_channel_id
                AND instructor.organization_id = course.organization_id
                AND instructor.channel_type = 'instructor'
                AND instructor.verification_status = 'verified'
                AND instructor.publishing_status = 'active'
                AND profile.verification_status = 'verified'
                AND profile.status = 'active'
            )
        )
    `)
    .bind(
      input.nextStatus,
      input.progressPercent,
      input.eventId,
      input.eventSha256,
      input.now,
      input.nextStatus === "completed" ? input.now : null,
      input.now,
      input.progressId,
      input.enrollmentId,
      input.lessonId,
      input.expectedVersion,
      input.progressPercent,
      input.eventAuditId,
      input.accountUserId,
      input.actor,
      input.courseId,
    );
}

type AuditWrite = {
  actor: string;
  auditPayload: string;
  enrollmentId: string;
  eventAuditId: string;
  eventId: string;
  eventSha256: string;
  lessonId: string;
  now: string;
  progressId: string;
  request: Request;
};

function progressAuditStatement(db: D1Database, input: AuditWrite) {
  return db
    .prepare(`
      INSERT OR IGNORE INTO audit_events
        (id, organization_id, actor_email, action, entity_type, entity_id,
         request_id, payload_json, created_at)
      SELECT ?, 'org_tngo', ?, 'academy.lesson.progress.recorded',
             'academy_lesson_progress', ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM academy_lesson_progress progress
        WHERE progress.id = ?
          AND progress.organization_id = 'org_tngo'
          AND progress.enrollment_id = ?
          AND progress.lesson_episode_id = ?
          AND progress.last_event_id = ?
          AND progress.last_event_sha256 = ?
      )
    `)
    .bind(
      input.eventAuditId,
      input.actor,
      input.progressId,
      requestId(input.request),
      input.auditPayload,
      input.now,
      input.progressId,
      input.enrollmentId,
      input.lessonId,
      input.eventId,
      input.eventSha256,
    );
}

type EnrollmentCompletion = {
  accountUserId: string;
  actor: string;
  courseId: string;
  enrollmentId: string;
  eventId: string;
  eventSha256: string;
  lessonId: string;
  now: string;
  progressId: string;
};

function completeEnrollmentStatement(
  db: D1Database,
  input: EnrollmentCompletion,
) {
  return db
    .prepare(`
      UPDATE academy_enrollments
      SET status = 'completed', completed_at = ?, updated_by = ?,
          version = version + 1, updated_at = ?
      WHERE id = ?
        AND organization_id = 'org_tngo'
        AND course_id = ?
        AND account_user_id = ?
        AND user_email = ?
        AND status = 'active'
        AND EXISTS (
          SELECT 1 FROM academy_lesson_progress progress
          WHERE progress.id = ?
            AND progress.enrollment_id = academy_enrollments.id
            AND progress.lesson_episode_id = ?
            AND progress.last_event_id = ?
            AND progress.last_event_sha256 = ?
        )
        AND EXISTS (
          SELECT 1
          FROM academy_lessons lesson
          JOIN academy_modules module
            ON module.id = lesson.module_id
           AND module.organization_id = lesson.organization_id
           AND module.course_id = lesson.course_id
          WHERE lesson.organization_id = academy_enrollments.organization_id
            AND lesson.course_id = academy_enrollments.course_id
            AND lesson.status = 'published'
            AND module.status = 'published'
        )
        AND NOT EXISTS (
          SELECT 1
          FROM academy_lessons lesson
          JOIN academy_modules module
            ON module.id = lesson.module_id
           AND module.organization_id = lesson.organization_id
           AND module.course_id = lesson.course_id
          WHERE lesson.organization_id = academy_enrollments.organization_id
            AND lesson.course_id = academy_enrollments.course_id
            AND lesson.status = 'published'
            AND module.status = 'published'
            AND NOT EXISTS (
              SELECT 1 FROM academy_lesson_progress progress
              WHERE progress.organization_id = lesson.organization_id
                AND progress.enrollment_id = academy_enrollments.id
                AND progress.lesson_episode_id = lesson.episode_id
                AND progress.status = 'completed'
                AND progress.progress_percent = 100
            )
        )
    `)
    .bind(
      input.now,
      input.actor,
      input.now,
      input.enrollmentId,
      input.courseId,
      input.accountUserId,
      input.actor,
      input.progressId,
      input.lessonId,
      input.eventId,
      input.eventSha256,
    );
}

async function loadFreeEnrollment(
  db: D1Database,
  courseId: string,
  accountUserId: string,
  actor: string,
) {
  return db
    .prepare(`
      SELECT enrollment.id, enrollment.status, enrollment.version
      FROM academy_enrollments enrollment
      JOIN academy_courses course
        ON course.programme_id = enrollment.course_id
       AND course.organization_id = enrollment.organization_id
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
      JOIN channels instructor
        ON instructor.id = course.instructor_channel_id
       AND instructor.organization_id = course.organization_id
      JOIN academy_instructor_profiles profile
        ON profile.channel_id = instructor.id
       AND profile.organization_id = instructor.organization_id
      WHERE enrollment.organization_id = 'org_tngo'
        AND enrollment.course_id = ?
        AND enrollment.account_user_id = ?
        AND enrollment.user_email = ?
        AND enrollment.status IN ('active', 'completed')
        AND enrollment.entitlement_id IS NULL
        AND course.status = 'published'
        AND course.published_at IS NOT NULL
        AND course.access_model = 'free'
        AND course.price_minor = 0
        AND course.automatic_publish = 0
        AND course.automatic_syndication = 0
        AND programme.status = 'published'
        AND programme.rights_confirmed = 1
        AND instructor.channel_type = 'instructor'
        AND instructor.verification_status = 'verified'
        AND instructor.publishing_status = 'active'
        AND profile.verification_status = 'verified'
        AND profile.status = 'active'
      LIMIT 1
    `)
    .bind(courseId, accountUserId, actor)
    .first<EnrollmentRow>();
}

async function loadPublishedLesson(
  db: D1Database,
  courseId: string,
  lessonId: string,
) {
  return db
    .prepare(`
      SELECT lesson.episode_id AS id
      FROM academy_lessons lesson
      JOIN academy_modules module
        ON module.id = lesson.module_id
       AND module.organization_id = lesson.organization_id
       AND module.course_id = lesson.course_id
      JOIN episodes episode
        ON episode.id = lesson.episode_id
       AND episode.organization_id = lesson.organization_id
       AND episode.programme_id = lesson.course_id
      JOIN content_revisions revision
        ON revision.id = episode.published_revision_id
       AND revision.organization_id = episode.organization_id
       AND revision.subject_type = 'episode'
       AND revision.subject_id = episode.id
       AND revision.status = 'approved'
      WHERE lesson.organization_id = 'org_tngo'
        AND lesson.course_id = ?
        AND lesson.episode_id = ?
        AND lesson.status = 'published'
        AND module.status = 'published'
        AND episode.status = 'published'
      LIMIT 1
    `)
    .bind(courseId, lessonId)
    .first<{ id: string }>();
}

async function loadProgress(
  db: D1Database,
  enrollmentId: string,
  lessonId: string,
) {
  return db
    .prepare(`
      SELECT id, status, progress_percent AS progressPercent, version,
             started_at AS startedAt, completed_at AS completedAt,
             last_event_id AS lastEventId,
             last_event_sha256 AS lastEventSha256
      FROM academy_lesson_progress
      WHERE organization_id = 'org_tngo'
        AND enrollment_id = ?
        AND lesson_episode_id = ?
      LIMIT 1
    `)
    .bind(enrollmentId, lessonId)
    .first<ProgressRow>();
}

async function loadEventAudit(db: D1Database, eventAuditId: string) {
  return db
    .prepare(`
      SELECT actor_email AS actorEmail, entity_id AS entityId,
             payload_json AS payloadJson
      FROM audit_events
      WHERE id = ?
        AND organization_id = 'org_tngo'
        AND action = 'academy.lesson.progress.recorded'
      LIMIT 1
    `)
    .bind(eventAuditId)
    .first<EventAuditRow>();
}

async function replayedEventResponse(
  db: D1Database,
  event: EventAuditRow,
  expectedEventSha256: string,
  enrollmentId: string,
  lessonId: string,
  actor: string,
) {
  let eventSha256 = "";
  try {
    const payload = JSON.parse(event.payloadJson) as { eventSha256?: unknown };
    eventSha256 =
      typeof payload.eventSha256 === "string" ? payload.eventSha256 : "";
  } catch {
    eventSha256 = "";
  }
  if (
    event.actorEmail !== actor ||
    event.entityId.length === 0 ||
    eventSha256 !== expectedEventSha256
  ) {
    throw new AcademyLearnerInputError(
      "ACADEMY_PROGRESS_EVENT_CONFLICT",
      "That progress event identifier has already been used.",
      409,
    );
  }
  const [saved, savedEnrollment] = await Promise.all([
    loadProgress(db, enrollmentId, lessonId),
    db
      .prepare(`
        SELECT status FROM academy_enrollments
        WHERE id = ? AND organization_id = 'org_tngo'
          AND user_email = ? AND status IN ('active', 'completed')
        LIMIT 1
      `)
      .bind(enrollmentId, actor)
      .first<{ status: "active" | "completed" }>(),
  ]);
  if (!saved || !savedEnrollment || saved.id !== event.entityId) {
    throw progressConflict();
  }
  return progressResponse(saved, savedEnrollment.status, true);
}

function progressResponse(
  progress: ProgressRow,
  enrollmentStatus: "active" | "completed",
  replayed: boolean,
) {
  return Response.json(
    {
      progress: {
        id: progress.id,
        status: progress.status,
        percent: Number(progress.progressPercent),
        version: Number(progress.version),
        startedAt: progress.startedAt,
        completedAt: progress.completedAt,
      },
      enrollmentStatus,
      replayed,
      playback: { available: false, paidAccessAvailable: false },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

function parseProgressInput(value: unknown): ProgressInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AcademyLearnerInputError(
      "ACADEMY_PROGRESS_INVALID",
      "Lesson progress must be a JSON object.",
    );
  }
  const allowed = new Set([
    "lessonId",
    "eventId",
    "progressPercent",
    "expectedVersion",
  ]);
  const unknownKey = Object.keys(value).find((key) => !allowed.has(key));
  if (unknownKey) {
    throw new AcademyLearnerInputError(
      "ACADEMY_PROGRESS_FIELD_UNKNOWN",
      `The field "${unknownKey}" is not accepted for lesson progress.`,
    );
  }
  return value as ProgressInput;
}

function boundedEventId(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[a-z0-9][a-z0-9_.:-]{15,127}$/i.test(value.trim())
  ) {
    throw new AcademyLearnerInputError(
      "ACADEMY_PROGRESS_EVENT_ID_REQUIRED",
      "A valid progress retry identifier is required.",
    );
  }
  return value.trim();
}

function progressConflict() {
  return new AcademyLearnerInputError(
    "ACADEMY_PROGRESS_VERSION_CONFLICT",
    "This lesson progress changed. Refresh before trying again.",
    409,
  );
}

function isAcademyProgressConstraint(reason: unknown) {
  const message = String(reason).toLowerCase();
  return (
    message.includes("academy lesson progress") ||
    message.includes("constraint")
  );
}
