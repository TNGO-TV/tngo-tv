import { getD1 } from "../../../../../../db";
import {
  AcademyLearnerInputError,
  academyLearnerCourseNotFound,
  academyLearnerError,
  academyLearnerId,
  requireAcademyLearner,
} from "../../../../../../lib/server/academy-learner";
import { requestId } from "../../../../../../lib/server/request";
import {
  getOdooPublishedCourseWithMux,
  enrolPartnerInChannel,
  findOrCreatePartner,
  odooTestCopyConfigured,
  parseOdooCourseId,
} from "../../../../../../lib/server/academy-odoo";

type RouteContext = { params: Promise<{ courseId: string }> };

type CourseAccessRow = {
  id: string;
  accessModel: "free" | "paid" | "invitation";
  priceMinor: number;
};

type EnrollmentRow = {
  id: string;
  status: "active" | "completed" | "withdrawn";
  accountUserId: string;
  userEmail: string;
  enrolledAt: string;
  completedAt: string | null;
  version: number;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { courseId: rawCourseId } = await context.params;
  const courseId = academyLearnerId(rawCourseId);
  if (!courseId) return academyLearnerCourseNotFound();

  const odooChannelId = parseOdooCourseId(courseId);
  if (odooChannelId != null && odooTestCopyConfigured()) {
    try {
      const course = await getOdooPublishedCourseWithMux(courseId, "id");
      if (!course || course.enroll !== "public") {
        return academyLearnerError(new AcademyLearnerInputError("ACADEMY_COMMERCE_UNAVAILABLE", "This course requires access before enrolment.", 409));
      }
      const email = auth.principal.actor;
      const partnerId = await findOrCreatePartner({
        email,
        name: email,
        clerkUserId: auth.principal.accountUserId,
      });
      const enrollmentOdooId = await enrolPartnerInChannel(partnerId, odooChannelId);
      return Response.json(
        {
          enrollmentId: `odoo_enroll_${enrollmentOdooId}`,
          courseId,
          status: "active",
          odooChannelPartnerId: enrollmentOdooId,
        },
        { status: 201, headers: { "cache-control": "no-store", "x-request-id": requestId(request) } },
      );
    } catch {
      return academyLearnerError(
        new AcademyLearnerInputError(
          "ACADEMY_ENROLL_UNAVAILABLE",
          "The course could not be joined.",
          503,
        ),
      );
    }
  }

  try {
    const db = getD1();
    const course = await loadPublishedCourseAccess(db, courseId);
    if (!course) return academyLearnerCourseNotFound();
    if (course.accessModel !== "free" || Number(course.priceMinor) !== 0) {
      throw new AcademyLearnerInputError(
        "ACADEMY_COMMERCE_UNAVAILABLE",
        "This class requires checkout before enrollment.",
        409,
      );
    }

    const existing = await loadEnrollment(
      db,
      courseId,
      auth.principal.accountUserId,
    );
    if (existing) {
      return existingEnrollment(existing, auth.principal.actor, courseId);
    }

    const enrollmentId = `academy_enrollment_${crypto.randomUUID()}`;
    const auditId = `audit_${enrollmentId}`;
    const now = new Date().toISOString();
    const auditPayload = JSON.stringify({
      courseId,
      enrollmentId,
      accessModel: "free",
      entitlementId: null,
    });
    const results = await db.batch([
      db
        .prepare(`
          INSERT OR IGNORE INTO academy_enrollments
            (id, organization_id, course_id, entitlement_id, account_user_id,
             user_email, status, enrolled_at, created_by, updated_by, version,
             created_at, updated_at)
          SELECT ?, 'org_tngo', course.programme_id, NULL, ?, ?, 'active', ?,
                 ?, ?, 1, ?, ?
          FROM academy_courses course
          JOIN programmes programme
            ON programme.id = course.programme_id
           AND programme.organization_id = course.organization_id
          JOIN channels instructor
            ON instructor.id = course.instructor_channel_id
           AND instructor.organization_id = course.organization_id
          JOIN academy_instructor_profiles profile
            ON profile.channel_id = instructor.id
           AND profile.organization_id = instructor.organization_id
          WHERE course.organization_id = 'org_tngo'
            AND course.programme_id = ?
            AND course.status = 'published'
            AND course.published_at IS NOT NULL
            AND ((course.access_model = 'free' AND course.price_minor = 0)
              OR (course.access_model = 'paid' AND course.paywall_enabled = 0))
            AND course.automatic_publish = 0
            AND course.automatic_syndication = 0
            AND programme.status = 'published'
            AND programme.rights_confirmed = 1
            AND instructor.channel_type = 'instructor'
            AND instructor.verification_status = 'verified'
            AND instructor.publishing_status = 'active'
            AND profile.verification_status = 'verified'
            AND profile.status = 'active'
            AND EXISTS (
              SELECT 1
              FROM academy_lessons lesson
              JOIN academy_modules module
                ON module.id = lesson.module_id
               AND module.organization_id = lesson.organization_id
               AND module.course_id = lesson.course_id
              WHERE lesson.organization_id = course.organization_id
                AND lesson.course_id = course.programme_id
                AND lesson.status = 'published'
                AND module.status = 'published'
            )
        `)
        .bind(
          enrollmentId,
          auth.principal.accountUserId,
          auth.principal.actor,
          now,
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
          courseId,
        ),
      db
        .prepare(`
          INSERT OR IGNORE INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          SELECT ?, 'org_tngo', ?, 'academy.enrollment.created',
                 'academy_enrollment', ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM academy_enrollments enrollment
            WHERE enrollment.id = ?
              AND enrollment.organization_id = 'org_tngo'
              AND enrollment.course_id = ?
              AND enrollment.account_user_id = ?
              AND enrollment.user_email = ?
              AND enrollment.status = 'active'
              AND enrollment.entitlement_id IS NULL
          )
        `)
        .bind(
          auditId,
          auth.principal.actor,
          enrollmentId,
          requestId(request),
          auditPayload,
          now,
          enrollmentId,
          courseId,
          auth.principal.accountUserId,
          auth.principal.actor,
        ),
    ]);

    if (
      Number(results[0]?.meta.changes ?? 0) === 1 &&
      Number(results[1]?.meta.changes ?? 0) === 1
    ) {
      return Response.json(
        {
          enrollment: {
            id: enrollmentId,
            courseId,
            status: "active",
            enrolledAt: now,
            completedAt: null,
            version: 1,
          },
          replayed: false,
          commerce: { configured: false, paidEnrollmentAvailable: false },
        },
        { status: 201, headers: { "cache-control": "private, no-store" } },
      );
    }

    const raced = await loadEnrollment(
      db,
      courseId,
      auth.principal.accountUserId,
    );
    if (raced) {
      return existingEnrollment(raced, auth.principal.actor, courseId);
    }
    throw enrollmentConflict();
  } catch (reason) {
    if (isAcademyConstraint(reason)) return enrollmentConflictResponse();
    return academyLearnerError(reason);
  }
}

async function loadPublishedCourseAccess(db: D1Database, courseId: string) {
  return db
    .prepare(`
      SELECT course.programme_id AS id, CASE WHEN course.access_model = 'paid' AND course.paywall_enabled = 0 THEN 'free' ELSE course.access_model END AS accessModel,
             CASE WHEN course.access_model = 'paid' AND course.paywall_enabled = 0 THEN 0 ELSE course.price_minor END AS priceMinor
      FROM academy_courses course
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
      JOIN channels instructor
        ON instructor.id = course.instructor_channel_id
       AND instructor.organization_id = course.organization_id
      JOIN academy_instructor_profiles profile
        ON profile.channel_id = instructor.id
       AND profile.organization_id = instructor.organization_id
      WHERE course.organization_id = 'org_tngo'
        AND course.programme_id = ?
        AND course.status = 'published'
        AND course.published_at IS NOT NULL
        AND programme.status = 'published'
        AND programme.rights_confirmed = 1
        AND instructor.channel_type = 'instructor'
        AND instructor.verification_status = 'verified'
        AND instructor.publishing_status = 'active'
        AND profile.verification_status = 'verified'
        AND profile.status = 'active'
      LIMIT 1
    `)
    .bind(courseId)
    .first<CourseAccessRow>();
}

async function loadEnrollment(
  db: D1Database,
  courseId: string,
  accountUserId: string,
) {
  return db
    .prepare(`
      SELECT id, status, account_user_id AS accountUserId,
             user_email AS userEmail, enrolled_at AS enrolledAt,
             completed_at AS completedAt, version
      FROM academy_enrollments
      WHERE organization_id = 'org_tngo'
        AND course_id = ?
        AND account_user_id = ?
      LIMIT 1
    `)
    .bind(courseId, accountUserId)
    .first<EnrollmentRow>();
}

function existingEnrollment(
  enrollment: EnrollmentRow,
  actor: string,
  courseId: string,
) {
  if (enrollment.userEmail !== actor) {
    throw new AcademyLearnerInputError(
      "ACADEMY_LEARNER_IDENTITY_MISMATCH",
      "This account identity no longer matches the enrollment record.",
      409,
    );
  }
  if (enrollment.status === "withdrawn") {
    throw new AcademyLearnerInputError(
      "ACADEMY_ENROLLMENT_CLOSED",
      "This enrollment has been withdrawn and cannot be reopened automatically.",
      409,
    );
  }
  return Response.json(
    {
      enrollment: {
        id: enrollment.id,
        courseId,
        status: enrollment.status,
        enrolledAt: enrollment.enrolledAt,
        completedAt: enrollment.completedAt,
        version: Number(enrollment.version),
      },
      replayed: true,
      commerce: { configured: false, paidEnrollmentAvailable: false },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

function enrollmentConflict() {
  return new AcademyLearnerInputError(
    "ACADEMY_ENROLLMENT_CONFLICT",
    "The course changed while enrollment was being created. Refresh and try again.",
    409,
  );
}

function enrollmentConflictResponse() {
  return Response.json(
    {
      error: "ACADEMY_ENROLLMENT_CONFLICT",
      message:
        "The course changed while enrollment was being created. Refresh and try again.",
    },
    { status: 409, headers: { "cache-control": "no-store" } },
  );
}

function isAcademyConstraint(reason: unknown) {
  const message = String(reason).toLowerCase();
  return message.includes("academy enrollment") || message.includes("constraint");
}
