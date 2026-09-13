import { getD1 } from "../../../../../../db";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyOwner,
} from "../../../../../../lib/server/academy-studio";
import {
  type AcademyWorkflowSnapshot,
  academyCourseReadiness,
  academySnapshotHash,
  academyWorkflowSnapshot,
} from "../../../../../../lib/server/academy-workflow";
import { channelAuditStatement } from "../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { stripeTestConfigurationStatus } from "../../../../../../lib/server/stripe-academy";

type RouteContext = { params: Promise<{ courseId: string }> };
type ReviewAction = "approve" | "request_changes" | "publish";

type ReviewInput = {
  action?: unknown;
  expectedVersion?: unknown;
  reasonCodes?: unknown;
  notes?: unknown;
};

type CourseReviewRow = {
  programmeId: string;
  academyChannelId: string;
  instructorChannelId: string | null;
  status: string;
  version: number;
  accessModel: string;
  priceMinor: number;
  currency: string;
  reviewSnapshotJson: string | null;
  reviewSnapshotSha256: string | null;
  reviewEvidenceJson: string | null;
  reviewEvidenceSha256: string | null;
  submittedBy: string | null;
  submittedAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  programmeStatus: string;
  programmeVersion: number;
  rightsConfirmed: number | boolean;
  revisionId: string | null;
  revisionNumber: number | null;
  revisionStatus: string | null;
  revisionSnapshotJson: string | null;
  revisionSnapshotSha256: string | null;
  approvalDecisionCount: number;
};

type LiveCourseState = {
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

type VerifiedReview = {
  locked: AcademyWorkflowSnapshot;
  current: AcademyWorkflowSnapshot;
  state: LiveCourseState;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAcademyOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { courseId } = await context.params;
  if (!courseId.trim() || courseId.length > 200) return courseNotFound();

  try {
    const input = parseReviewInput(
      await readAcademyStudioJson<unknown>(request, 12 * 1024),
    );
    const expectedVersion = Number(input.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_REQUIRED",
        "Refresh this course before recording an editorial decision.",
        409,
      );
    }
    const action = reviewAction(input.action);
    const reasonCodes = boundedReasonCodes(input.reasonCodes);
    const notes = boundedNotes(input.notes);
    const db = getD1();
    const course = await loadCourseReview(db, courseId);
    if (!course) return courseNotFound();
    if (course.version !== expectedVersion) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "This course changed. Refresh before recording the decision.",
        409,
      );
    }

    if (action === "approve") {
      return await approveCourse(
        request,
        auth.actor,
        auth.accountUserId,
        course,
        reasonCodes,
        notes,
        db,
      );
    }
    if (action === "request_changes") {
      return await requestCourseChanges(
        request,
        auth.actor,
        auth.accountUserId,
        course,
        reasonCodes,
        notes,
        db,
      );
    }
    return await publishCourse(
      request,
      auth.actor,
      auth.accountUserId,
      course,
      reasonCodes,
      notes,
      db,
    );
  } catch (reason) {
    return academyStudioError(reason);
  }
}

async function approveCourse(
  request: Request,
  actor: string,
  accountUserId: string,
  course: CourseReviewRow,
  suppliedReasonCodes: string[],
  notes: string,
  db: D1Database,
) {
  assertCourseState(course, "pending_review", "approving");
  const verified = await verifyLockedReview(course, db);
  const issues = liveReviewIssues(verified);
  if (issues.length > 0) return readinessResponse(issues);
  if (
    course.programmeStatus !== "pending_review" ||
    !Boolean(course.rightsConfirmed) ||
    course.revisionStatus !== "submitted"
  ) {
    throw reviewIntegrityError();
  }

  const now = new Date().toISOString();
  const decisionId = `decision_academy_course_${crypto.randomUUID()}`;
  const reasonCodes =
    suppliedReasonCodes.length > 0
      ? suppliedReasonCodes
      : [
          "course_snapshot_verified",
          "instructor_verified",
          "rights_confirmed",
        ];
  const decisionNotes =
    notes || "Exact Academy course snapshot approved by the TNGO owner.";
  const evidence = {
    decisionId,
    action: "approve",
    courseId: course.programmeId,
    revisionId: course.revisionId,
    reviewSnapshotSha256: course.reviewSnapshotSha256,
    actor,
    accountUserId,
    reasonCodes,
    notes: decisionNotes,
    rightsConfirmed: true,
    instructorApproved: true,
    automaticPublish: false,
    automaticSyndication: false,
    decidedAt: now,
  };
  const evidenceJson = JSON.stringify(evidence);
  const evidenceSha256 = await sha256Hex(evidenceJson);
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: course.instructorChannelId ?? course.academyChannelId,
    action: "academy.course.approved",
    entityType: "academy_course",
    entityId: course.programmeId,
    request,
    payload: {
      decisionId,
      revisionId: course.revisionId,
      reviewSnapshotSha256: course.reviewSnapshotSha256,
      reviewEvidenceSha256: evidenceSha256,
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
          JOIN editorial_decisions decision
            ON decision.id = ?
           AND decision.organization_id = course.organization_id
          WHERE course.programme_id = ?
            AND course.organization_id = 'org_tngo'
            AND course.status = 'approved'
            AND course.version = ?
            AND course.review_snapshot_sha256 = ?
            AND course.review_evidence_sha256 = ?
            AND course.reviewed_by = ?
            AND course.reviewed_at = ?
            AND course.automatic_publish = 0
            AND course.automatic_syndication = 0
            AND programme.status = 'approved'
            AND programme.rights_confirmed = 1
            AND decision.revision_id = ?
            AND decision.decision = 'approved'
        )
      `,
      binds: [
        decisionId,
        course.programmeId,
        course.version + 1,
        course.reviewSnapshotSha256,
        evidenceSha256,
        actor,
        now,
        course.revisionId,
      ],
    },
  });

  let results: D1Result<unknown>[];
  try {
    results = await db.batch([
      db
        .prepare(`
          UPDATE content_revisions
          SET status = 'approved'
          WHERE id = ?
            AND organization_id = 'org_tngo'
            AND subject_type = 'academy_course'
            AND subject_id = ?
            AND status = 'submitted'
            AND snapshot_sha256 = ?
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = content_revisions.subject_id
                AND course.organization_id = content_revisions.organization_id
                AND course.status = 'pending_review'
                AND course.version = ?
                AND course.review_snapshot_sha256 = content_revisions.snapshot_sha256
            )
        `)
        .bind(
          course.revisionId,
          course.programmeId,
          course.reviewSnapshotSha256,
          course.version,
        ),
      db
        .prepare(`
          INSERT INTO editorial_decisions
            (id, organization_id, revision_id, reviewer_email, decision,
             reason_codes_json, notes, created_at)
          SELECT ?, 'org_tngo', revision.id, ?, 'approved', ?, ?, ?
          FROM content_revisions revision
          WHERE revision.id = ?
            AND revision.organization_id = 'org_tngo'
            AND revision.subject_type = 'academy_course'
            AND revision.subject_id = ?
            AND revision.status = 'approved'
            AND revision.snapshot_sha256 = ?
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = revision.subject_id
                AND course.organization_id = revision.organization_id
                AND course.status = 'pending_review'
                AND course.version = ?
            )
        `)
        .bind(
          decisionId,
          actor,
          JSON.stringify(reasonCodes),
          decisionNotes,
          now,
          course.revisionId,
          course.programmeId,
          course.reviewSnapshotSha256,
          course.version,
        ),
      db
        .prepare(`
          UPDATE programmes
          SET status = 'approved', version = version + 1, updated_at = ?
          WHERE id = ?
            AND organization_id = 'org_tngo'
            AND status = 'pending_review'
            AND rights_confirmed = 1
            AND version = ?
            AND EXISTS (
              SELECT 1 FROM editorial_decisions decision
              WHERE decision.id = ?
                AND decision.organization_id = programmes.organization_id
                AND decision.revision_id = ?
                AND decision.decision = 'approved'
            )
        `)
        .bind(
          now,
          course.programmeId,
          course.programmeVersion,
          decisionId,
          course.revisionId,
        ),
      db
        .prepare(`
          UPDATE academy_courses
          SET status = CASE
                WHEN EXISTS (
                  SELECT 1 FROM programmes programme
                  WHERE programme.id = academy_courses.programme_id
                    AND programme.organization_id = academy_courses.organization_id
                    AND programme.status = 'approved'
                    AND programme.rights_confirmed = 1
                )
                AND EXISTS (
                  SELECT 1 FROM editorial_decisions decision
                  WHERE decision.id = ?
                    AND decision.organization_id = academy_courses.organization_id
                    AND decision.revision_id = ?
                    AND decision.decision = 'approved'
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
                    AND instructor.verification_status = 'verified'
                    AND instructor.publishing_status = 'active'
                )
                THEN 'approved'
                ELSE 'review_failed'
              END,
              review_evidence_json = ?,
              review_evidence_sha256 = ?,
              reviewed_by = ?,
              reviewed_at = ?,
              updated_by = ?,
              version = version + 1,
              updated_at = ?,
              automatic_publish = 0,
              automatic_syndication = 0
          WHERE programme_id = ?
            AND organization_id = 'org_tngo'
            AND status = 'pending_review'
            AND version = ?
            AND review_snapshot_sha256 = ?
            AND automatic_publish = 0
            AND automatic_syndication = 0
        `)
        .bind(
          decisionId,
          course.revisionId,
          evidenceJson,
          evidenceSha256,
          actor,
          now,
          actor,
          now,
          course.programmeId,
          course.version,
          course.reviewSnapshotSha256,
        ),
      audit,
    ]);
  } catch (reason) {
    throw lifecycleRace(reason, "approving");
  }
  assertAtomicResults(results, 5, "approving");

  return Response.json(
    {
      course: {
        id: course.programmeId,
        status: "approved",
        version: course.version + 1,
      },
      review: {
        decisionId,
        revisionId: course.revisionId,
        evidenceSha256,
        reviewedAt: now,
      },
      publication: {
        published: false,
        automaticPublish: false,
        automaticSyndication: false,
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

async function requestCourseChanges(
  request: Request,
  actor: string,
  accountUserId: string,
  course: CourseReviewRow,
  suppliedReasonCodes: string[],
  notes: string,
  db: D1Database,
) {
  assertCourseState(course, "pending_review", "requesting changes to");
  await verifyLockedReview(course, db);
  if (
    course.programmeStatus !== "pending_review" ||
    course.revisionStatus !== "submitted"
  ) {
    throw reviewIntegrityError();
  }

  const now = new Date().toISOString();
  const decisionId = `decision_academy_course_${crypto.randomUUID()}`;
  const reasonCodes =
    suppliedReasonCodes.length > 0
      ? suppliedReasonCodes
      : ["changes_requested"];
  const decisionNotes =
    notes || "TNGO owner returned the locked course snapshot for changes.";
  const decisionEvidenceSha256 = await sha256Hex(
    JSON.stringify({
      decisionId,
      action: "request_changes",
      courseId: course.programmeId,
      revisionId: course.revisionId,
      reviewSnapshotSha256: course.reviewSnapshotSha256,
      actor,
      accountUserId,
      reasonCodes,
      notes: decisionNotes,
      automaticPublish: false,
      automaticSyndication: false,
      decidedAt: now,
    }),
  );
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: course.instructorChannelId ?? course.academyChannelId,
    action: "academy.course.changes_requested",
    entityType: "academy_course",
    entityId: course.programmeId,
    request,
    payload: {
      decisionId,
      revisionId: course.revisionId,
      reviewSnapshotSha256: course.reviewSnapshotSha256,
      decisionEvidenceSha256,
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
          JOIN editorial_decisions decision
            ON decision.id = ?
           AND decision.organization_id = course.organization_id
          JOIN content_revisions revision
            ON revision.id = decision.revision_id
           AND revision.organization_id = decision.organization_id
          WHERE course.programme_id = ?
            AND course.organization_id = 'org_tngo'
            AND course.status = 'draft'
            AND course.version = ?
            AND course.review_snapshot_json IS NULL
            AND course.review_snapshot_sha256 IS NULL
            AND course.automatic_publish = 0
            AND course.automatic_syndication = 0
            AND programme.status = 'draft'
            AND programme.rights_confirmed = 0
            AND revision.id = ?
            AND revision.status = 'changes_requested'
            AND decision.decision = 'changes_requested'
        )
      `,
      binds: [
        decisionId,
        course.programmeId,
        course.version + 1,
        course.revisionId,
      ],
    },
  });

  let results: D1Result<unknown>[];
  try {
    results = await db.batch([
      db
        .prepare(`
          UPDATE content_revisions
          SET status = 'changes_requested'
          WHERE id = ?
            AND organization_id = 'org_tngo'
            AND subject_type = 'academy_course'
            AND subject_id = ?
            AND status = 'submitted'
            AND snapshot_sha256 = ?
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = content_revisions.subject_id
                AND course.organization_id = content_revisions.organization_id
                AND course.status = 'pending_review'
                AND course.version = ?
            )
        `)
        .bind(
          course.revisionId,
          course.programmeId,
          course.reviewSnapshotSha256,
          course.version,
        ),
      db
        .prepare(`
          INSERT INTO editorial_decisions
            (id, organization_id, revision_id, reviewer_email, decision,
             reason_codes_json, notes, created_at)
          SELECT ?, 'org_tngo', revision.id, ?, 'changes_requested', ?, ?, ?
          FROM content_revisions revision
          WHERE revision.id = ?
            AND revision.organization_id = 'org_tngo'
            AND revision.subject_type = 'academy_course'
            AND revision.subject_id = ?
            AND revision.status = 'changes_requested'
            AND revision.snapshot_sha256 = ?
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = revision.subject_id
                AND course.organization_id = revision.organization_id
                AND course.status = 'pending_review'
                AND course.version = ?
            )
        `)
        .bind(
          decisionId,
          actor,
          JSON.stringify(reasonCodes),
          decisionNotes,
          now,
          course.revisionId,
          course.programmeId,
          course.reviewSnapshotSha256,
          course.version,
        ),
      db
        .prepare(`
          UPDATE programmes
          SET status = 'draft',
              rights_confirmed = 0,
              version = version + 1,
              updated_at = ?
          WHERE id = ?
            AND organization_id = 'org_tngo'
            AND status = 'pending_review'
            AND version = ?
            AND EXISTS (
              SELECT 1 FROM editorial_decisions decision
              WHERE decision.id = ?
                AND decision.organization_id = programmes.organization_id
                AND decision.revision_id = ?
                AND decision.decision = 'changes_requested'
            )
        `)
        .bind(
          now,
          course.programmeId,
          course.programmeVersion,
          decisionId,
          course.revisionId,
        ),
      db
        .prepare(`
          UPDATE academy_courses
          SET status = CASE
                WHEN EXISTS (
                  SELECT 1 FROM programmes programme
                  WHERE programme.id = academy_courses.programme_id
                    AND programme.organization_id = academy_courses.organization_id
                    AND programme.status = 'draft'
                    AND programme.rights_confirmed = 0
                )
                AND EXISTS (
                  SELECT 1 FROM editorial_decisions decision
                  WHERE decision.id = ?
                    AND decision.organization_id = academy_courses.organization_id
                    AND decision.revision_id = ?
                    AND decision.decision = 'changes_requested'
                )
                THEN 'draft'
                ELSE 'transition_failed'
              END,
              review_snapshot_json = NULL,
              review_snapshot_sha256 = NULL,
              review_evidence_json = NULL,
              review_evidence_sha256 = NULL,
              submitted_by = NULL,
              submitted_at = NULL,
              reviewed_by = NULL,
              reviewed_at = NULL,
              publish_evidence_sha256 = NULL,
              published_by = NULL,
              published_at = NULL,
              archived_by = NULL,
              archived_at = NULL,
              updated_by = ?,
              version = version + 1,
              updated_at = ?,
              automatic_publish = 0,
              automatic_syndication = 0
          WHERE programme_id = ?
            AND organization_id = 'org_tngo'
            AND status = 'pending_review'
            AND version = ?
            AND review_snapshot_sha256 = ?
            AND automatic_publish = 0
            AND automatic_syndication = 0
        `)
        .bind(
          decisionId,
          course.revisionId,
          actor,
          now,
          course.programmeId,
          course.version,
          course.reviewSnapshotSha256,
        ),
      audit,
    ]);
  } catch (reason) {
    throw lifecycleRace(reason, "requesting changes to");
  }
  assertAtomicResults(results, 5, "requesting changes to");

  return Response.json(
    {
      course: {
        id: course.programmeId,
        status: "draft",
        version: course.version + 1,
        rightsConfirmed: false,
      },
      review: {
        decisionId,
        revisionId: course.revisionId,
        decisionEvidenceSha256,
        reviewedAt: now,
      },
      publication: {
        published: false,
        automaticPublish: false,
        automaticSyndication: false,
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

async function publishCourse(
  request: Request,
  actor: string,
  accountUserId: string,
  course: CourseReviewRow,
  suppliedReasonCodes: string[],
  notes: string,
  db: D1Database,
) {
  assertCourseState(course, "approved", "publishing");
  const freeRelease = course.accessModel === "free" && Number(course.priceMinor) === 0;
  const paidRelease = course.accessModel === "paid"
    && Number.isSafeInteger(Number(course.priceMinor))
    && Number(course.priceMinor) > 0
    && course.currency === "USD";
  if (!freeRelease && !paidRelease) {
    throw new AcademyStudioInputError(
      "ACADEMY_COMMERCE_NOT_CONFIGURED",
      "This course does not have a supported Academy access model and exact USD price.",
      409,
    );
  }
  let commerceConfigured = false;
  if (paidRelease) {
    const provider = stripeTestConfigurationStatus();
    const commerce = provider.checkoutConfigured
      ? await db.prepare(`
          SELECT 1 AS ready
          FROM academy_course_commerce
          WHERE organization_id = 'org_tngo'
            AND course_id = ?
            AND provider = 'stripe'
            AND mode = 'test'
            AND status = 'active'
            AND price_minor = ?
            AND currency = 'USD'
            AND automatic_activation = 0
          LIMIT 1
        `).bind(course.programmeId, Number(course.priceMinor)).first<{ ready: number }>()
      : null;
    if (!commerce) {
      throw new AcademyStudioInputError(
        "ACADEMY_COMMERCE_NOT_CONFIGURED",
        "Activate Stripe test checkout for this exact USD price before publishing the paid course.",
        409,
      );
    }
    commerceConfigured = true;
  }
  const verified = await verifyLockedReview(course, db);
  const issues = liveReviewIssues(verified);
  if (issues.length > 0) return readinessResponse(issues);
  if (
    course.programmeStatus !== "approved" ||
    !Boolean(course.rightsConfirmed) ||
    course.revisionStatus !== "approved" ||
    course.approvalDecisionCount < 1 ||
    !course.reviewEvidenceJson ||
    !course.reviewEvidenceSha256 ||
    (await sha256Hex(course.reviewEvidenceJson)) !==
      course.reviewEvidenceSha256
  ) {
    throw reviewIntegrityError();
  }

  const lessonCount = verified.state.lessonCount;
  const moduleCount = verified.state.moduleCount;
  const now = new Date().toISOString();
  const revisionNonce = crypto.randomUUID();
  const reasonCodes =
    suppliedReasonCodes.length > 0
      ? suppliedReasonCodes
      : [paidRelease ? "paid_test_course_release" : "free_course_release", "owner_confirmed"];
  const publishEvidence = {
    action: "publish",
    courseId: course.programmeId,
    courseRevisionId: course.revisionId,
    reviewSnapshotSha256: course.reviewSnapshotSha256,
    reviewEvidenceSha256: course.reviewEvidenceSha256,
    actor,
    accountUserId,
    reasonCodes,
    notes,
    accessModel: course.accessModel,
    lessonCount,
    moduleCount,
    episodeRevisionNonce: revisionNonce,
    commerceConfigured,
    commerceMode: paidRelease ? "test" : null,
    automaticPublish: false,
    automaticSyndication: false,
    publishedAt: now,
  };
  const publishEvidenceSha256 = await sha256Hex(
    JSON.stringify(publishEvidence),
  );
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: course.instructorChannelId ?? course.academyChannelId,
    action: "academy.course.published",
    entityType: "academy_course",
    entityId: course.programmeId,
    request,
    payload: {
      publishEvidence,
      courseRevisionId: course.revisionId,
      reviewSnapshotSha256: course.reviewSnapshotSha256,
      reviewEvidenceSha256: course.reviewEvidenceSha256,
      publishEvidenceSha256,
      lessonCount,
      moduleCount,
      accessModel: course.accessModel,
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
          WHERE course.programme_id = ?
            AND course.organization_id = 'org_tngo'
            AND course.status = 'published'
            AND course.version = ?
            AND course.publish_evidence_sha256 = ?
            AND course.published_by = ?
            AND course.published_at = ?
            AND (
              (course.access_model = 'free' AND course.price_minor = 0)
              OR (
                course.access_model = 'paid'
                AND course.price_minor > 0
                AND course.currency = 'USD'
                AND EXISTS (
                  SELECT 1 FROM academy_course_commerce commerce
                  WHERE commerce.course_id = course.programme_id
                    AND commerce.organization_id = course.organization_id
                    AND commerce.provider = 'stripe'
                    AND commerce.mode = 'test'
                    AND commerce.status = 'active'
                    AND commerce.price_minor = course.price_minor
                    AND commerce.currency = course.currency
                )
              )
            )
            AND course.automatic_publish = 0
            AND course.automatic_syndication = 0
            AND programme.status = 'published'
            AND programme.rights_confirmed = 1
            AND NOT EXISTS (
              SELECT 1 FROM academy_modules module
              WHERE module.organization_id = course.organization_id
                AND module.course_id = course.programme_id
                AND module.status NOT IN ('published', 'archived')
            )
            AND NOT EXISTS (
              SELECT 1 FROM academy_lessons lesson
              WHERE lesson.organization_id = course.organization_id
                AND lesson.course_id = course.programme_id
                AND lesson.status NOT IN ('published', 'archived')
            )
            AND NOT EXISTS (
              SELECT 1
              FROM academy_lessons lesson
              LEFT JOIN content_revisions revision
                ON revision.id =
                   ('revision_academy_episode_' || lesson.episode_id || '_' || ?)
               AND revision.organization_id = lesson.organization_id
               AND revision.subject_type = 'episode'
               AND revision.subject_id = lesson.episode_id
               AND revision.status = 'approved'
              WHERE lesson.organization_id = course.organization_id
                AND lesson.course_id = course.programme_id
                AND lesson.status = 'published'
                AND revision.id IS NULL
            )
        )
      `,
      binds: [
        course.programmeId,
        course.version + 1,
        publishEvidenceSha256,
        actor,
        now,
        revisionNonce,
      ],
    },
  });

  let results: D1Result<unknown>[];
  try {
    results = await db.batch([
      db
        .prepare(`
          INSERT INTO content_revisions
            (id, organization_id, subject_type, subject_id, revision_number,
             snapshot_json, snapshot_sha256, status, created_by,
             submitted_at, created_at)
          SELECT 'revision_academy_episode_' || lesson.episode_id || '_' || ?,
                 'org_tngo', 'episode', lesson.episode_id,
                 COALESCE((
                   SELECT MAX(previous.revision_number) + 1
                   FROM content_revisions previous
                   WHERE previous.organization_id = lesson.organization_id
                     AND previous.subject_type = 'episode'
                     AND previous.subject_id = lesson.episode_id
                 ), 1),
                 ?, ?, 'approved', ?, ?, ?
          FROM academy_lessons lesson
          JOIN episodes episode
            ON episode.id = lesson.episode_id
           AND episode.organization_id = lesson.organization_id
           AND episode.programme_id = lesson.course_id
          WHERE lesson.organization_id = 'org_tngo'
            AND lesson.course_id = ?
            AND lesson.status = 'ready'
            AND episode.status = 'ready'
            AND EXISTS (
              SELECT 1
              FROM academy_courses course
              JOIN programmes programme
                ON programme.id = course.programme_id
               AND programme.organization_id = course.organization_id
              WHERE course.programme_id = lesson.course_id
                AND course.organization_id = lesson.organization_id
                AND course.status = 'approved'
                AND course.version = ?
                AND course.review_snapshot_sha256 = ?
                AND course.review_evidence_sha256 = ?
                AND (
                  (course.access_model = 'free' AND course.price_minor = 0)
                  OR (
                    course.access_model = 'paid'
                    AND course.price_minor > 0
                    AND course.currency = 'USD'
                    AND EXISTS (
                      SELECT 1 FROM academy_course_commerce commerce
                      WHERE commerce.course_id = course.programme_id
                        AND commerce.organization_id = course.organization_id
                        AND commerce.provider = 'stripe'
                        AND commerce.mode = 'test'
                        AND commerce.status = 'active'
                        AND commerce.price_minor = course.price_minor
                        AND commerce.currency = course.currency
                    )
                  )
                )
                AND course.automatic_publish = 0
                AND course.automatic_syndication = 0
                AND programme.status = 'approved'
                AND programme.rights_confirmed = 1
            )
        `)
        .bind(
          revisionNonce,
          course.reviewSnapshotJson,
          course.reviewSnapshotSha256,
          actor,
          now,
          now,
          course.programmeId,
          course.version,
          course.reviewSnapshotSha256,
          course.reviewEvidenceSha256,
        ),
      db
        .prepare(`
          UPDATE episodes
          SET status = 'published',
              published_revision_id =
                'revision_academy_episode_' || episodes.id || '_' || ?,
              version = version + 1,
              updated_at = ?
          WHERE organization_id = 'org_tngo'
            AND programme_id = ?
            AND status = 'ready'
            AND EXISTS (
              SELECT 1 FROM academy_lessons lesson
              WHERE lesson.episode_id = episodes.id
                AND lesson.organization_id = episodes.organization_id
                AND lesson.course_id = episodes.programme_id
                AND lesson.status = 'ready'
            )
            AND EXISTS (
              SELECT 1 FROM content_revisions revision
              WHERE revision.id =
                    ('revision_academy_episode_' || episodes.id || '_' || ?)
                AND revision.organization_id = episodes.organization_id
                AND revision.subject_type = 'episode'
                AND revision.subject_id = episodes.id
                AND revision.status = 'approved'
                AND revision.snapshot_sha256 = ?
            )
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = episodes.programme_id
                AND course.organization_id = episodes.organization_id
                AND course.status = 'approved'
                AND course.version = ?
            )
        `)
        .bind(
          revisionNonce,
          now,
          course.programmeId,
          revisionNonce,
          course.reviewSnapshotSha256,
          course.version,
        ),
      db
        .prepare(`
          UPDATE academy_lessons
          SET status = 'published',
              updated_by = ?,
              version = version + 1,
              updated_at = ?
          WHERE organization_id = 'org_tngo'
            AND course_id = ?
            AND status = 'ready'
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = academy_lessons.course_id
                AND course.organization_id = academy_lessons.organization_id
                AND course.status = 'approved'
                AND course.version = ?
            )
            AND EXISTS (
              SELECT 1 FROM episodes episode
              JOIN content_revisions revision
                ON revision.id = episode.published_revision_id
               AND revision.organization_id = episode.organization_id
               AND revision.subject_type = 'episode'
               AND revision.subject_id = episode.id
               AND revision.status = 'approved'
              WHERE episode.id = academy_lessons.episode_id
                AND episode.organization_id = academy_lessons.organization_id
                AND episode.programme_id = academy_lessons.course_id
                AND episode.status = 'published'
                AND revision.snapshot_sha256 = ?
            )
            AND (
              academy_lessons.lesson_type <> 'video'
              OR EXISTS (
                SELECT 1 FROM media_assets asset
                WHERE asset.id = academy_lessons.video_asset_id
                  AND asset.organization_id = academy_lessons.organization_id
                  AND asset.status = 'ready'
                  AND asset.stream_access_policy = 'signed_required'
              )
            )
        `)
        .bind(
          actor,
          now,
          course.programmeId,
          course.version,
          course.reviewSnapshotSha256,
        ),
      db
        .prepare(`
          UPDATE academy_modules
          SET status = 'published',
              updated_by = ?,
              version = version + 1,
              updated_at = ?
          WHERE organization_id = 'org_tngo'
            AND course_id = ?
            AND status = 'draft'
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = academy_modules.course_id
                AND course.organization_id = academy_modules.organization_id
                AND course.status = 'approved'
                AND course.version = ?
            )
            AND EXISTS (
              SELECT 1 FROM academy_lessons lesson
              WHERE lesson.module_id = academy_modules.id
                AND lesson.organization_id = academy_modules.organization_id
                AND lesson.course_id = academy_modules.course_id
                AND lesson.status = 'published'
            )
            AND NOT EXISTS (
              SELECT 1 FROM academy_lessons lesson
              WHERE lesson.module_id = academy_modules.id
                AND lesson.organization_id = academy_modules.organization_id
                AND lesson.course_id = academy_modules.course_id
                AND lesson.status NOT IN ('published', 'archived')
            )
        `)
        .bind(actor, now, course.programmeId, course.version),
      db
        .prepare(`
          UPDATE programmes
          SET status = 'published', version = version + 1, updated_at = ?
          WHERE id = ?
            AND organization_id = 'org_tngo'
            AND status = 'approved'
            AND rights_confirmed = 1
            AND version = ?
            AND EXISTS (
              SELECT 1 FROM academy_courses course
              WHERE course.programme_id = programmes.id
                AND course.organization_id = programmes.organization_id
                AND course.status = 'approved'
                AND course.version = ?
            )
            AND NOT EXISTS (
              SELECT 1 FROM academy_modules module
              WHERE module.organization_id = programmes.organization_id
                AND module.course_id = programmes.id
                AND module.status NOT IN ('published', 'archived')
            )
            AND NOT EXISTS (
              SELECT 1 FROM academy_lessons lesson
              WHERE lesson.organization_id = programmes.organization_id
                AND lesson.course_id = programmes.id
                AND lesson.status NOT IN ('published', 'archived')
            )
        `)
        .bind(
          now,
          course.programmeId,
          course.programmeVersion,
          course.version,
        ),
      db
        .prepare(`
          UPDATE academy_courses
          SET status = CASE
                WHEN (
                  (access_model = 'free' AND price_minor = 0)
                  OR (
                    access_model = 'paid'
                    AND price_minor > 0
                    AND currency = 'USD'
                    AND EXISTS (
                      SELECT 1 FROM academy_course_commerce commerce
                      WHERE commerce.course_id = academy_courses.programme_id
                        AND commerce.organization_id = academy_courses.organization_id
                        AND commerce.provider = 'stripe'
                        AND commerce.mode = 'test'
                        AND commerce.status = 'active'
                        AND commerce.price_minor = academy_courses.price_minor
                        AND commerce.currency = academy_courses.currency
                    )
                  )
                )
                  AND EXISTS (
                    SELECT 1 FROM programmes programme
                    WHERE programme.id = academy_courses.programme_id
                      AND programme.organization_id = academy_courses.organization_id
                      AND programme.status = 'published'
                      AND programme.rights_confirmed = 1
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
                      AND instructor.verification_status = 'verified'
                      AND instructor.publishing_status = 'active'
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM academy_modules module
                    WHERE module.organization_id = academy_courses.organization_id
                      AND module.course_id = academy_courses.programme_id
                      AND module.status NOT IN ('published', 'archived')
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM academy_lessons lesson
                    WHERE lesson.organization_id = academy_courses.organization_id
                      AND lesson.course_id = academy_courses.programme_id
                      AND lesson.status NOT IN ('published', 'archived')
                  )
                  THEN 'published'
                  ELSE 'release_failed'
                END,
              publish_evidence_sha256 = ?,
              published_by = ?,
              published_at = ?,
              updated_by = ?,
              version = version + 1,
              updated_at = ?,
              automatic_publish = 0,
              automatic_syndication = 0
          WHERE programme_id = ?
            AND organization_id = 'org_tngo'
            AND status = 'approved'
            AND version = ?
            AND review_snapshot_sha256 = ?
            AND review_evidence_sha256 = ?
            AND automatic_publish = 0
            AND automatic_syndication = 0
        `)
        .bind(
          publishEvidenceSha256,
          actor,
          now,
          actor,
          now,
          course.programmeId,
          course.version,
          course.reviewSnapshotSha256,
          course.reviewEvidenceSha256,
        ),
      audit,
    ]);
  } catch (reason) {
    throw lifecycleRace(reason, "publishing");
  }

  const expectedChanges = [
    lessonCount,
    lessonCount,
    lessonCount,
    moduleCount,
    1,
    1,
    1,
  ];
  if (
    results.length !== expectedChanges.length ||
    results.some(
      (result, index) =>
        Number(result.meta.changes ?? 0) !== expectedChanges[index],
    )
  ) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_VERSION_CONFLICT",
      "The approved course changed during publication. Refresh before trying again.",
      409,
    );
  }

  return Response.json(
    {
      course: {
        id: course.programmeId,
        status: "published",
        version: course.version + 1,
        accessModel: course.accessModel,
      },
      publication: {
        published: true,
        publishedAt: now,
        evidenceSha256: publishEvidenceSha256,
        episodeCount: lessonCount,
        automaticPublish: false,
        automaticSyndication: false,
        commerceConfigured,
        commerceMode: paidRelease ? "test" : null,
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

async function loadCourseReview(db: D1Database, courseId: string) {
  return db
    .prepare(`
      SELECT course.programme_id AS programmeId,
             course.academy_channel_id AS academyChannelId,
             course.instructor_channel_id AS instructorChannelId,
             course.status,
             course.version,
             course.access_model AS accessModel,
             course.price_minor AS priceMinor,
             course.currency,
             course.review_snapshot_json AS reviewSnapshotJson,
             course.review_snapshot_sha256 AS reviewSnapshotSha256,
             course.review_evidence_json AS reviewEvidenceJson,
             course.review_evidence_sha256 AS reviewEvidenceSha256,
             course.submitted_by AS submittedBy,
             course.submitted_at AS submittedAt,
             course.reviewed_by AS reviewedBy,
             course.reviewed_at AS reviewedAt,
             programme.status AS programmeStatus,
             programme.version AS programmeVersion,
             programme.rights_confirmed AS rightsConfirmed,
             revision.id AS revisionId,
             revision.revision_number AS revisionNumber,
             revision.status AS revisionStatus,
             revision.snapshot_json AS revisionSnapshotJson,
             revision.snapshot_sha256 AS revisionSnapshotSha256,
             (SELECT COUNT(*)
                FROM editorial_decisions decision
               WHERE decision.organization_id = course.organization_id
                 AND decision.revision_id = revision.id
                 AND decision.decision = 'approved') AS approvalDecisionCount
      FROM academy_courses course
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
       AND programme.channel_id = course.academy_channel_id
      LEFT JOIN content_revisions revision
        ON revision.id = (
          SELECT candidate.id
          FROM content_revisions candidate
          WHERE candidate.organization_id = course.organization_id
            AND candidate.subject_type = 'academy_course'
            AND candidate.subject_id = course.programme_id
            AND candidate.snapshot_sha256 = course.review_snapshot_sha256
          ORDER BY candidate.revision_number DESC
          LIMIT 1
        )
      WHERE course.organization_id = 'org_tngo'
        AND course.programme_id = ?
      LIMIT 1
    `)
    .bind(courseId)
    .first<CourseReviewRow>();
}

async function verifyLockedReview(
  course: CourseReviewRow,
  db: D1Database,
): Promise<VerifiedReview> {
  if (
    !course.reviewSnapshotJson ||
    !course.reviewSnapshotSha256 ||
    !course.revisionId ||
    course.revisionSnapshotJson !== course.reviewSnapshotJson ||
    course.revisionSnapshotSha256 !== course.reviewSnapshotSha256 ||
    (await sha256Hex(course.reviewSnapshotJson)) !==
      course.reviewSnapshotSha256
  ) {
    throw reviewIntegrityError();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(course.reviewSnapshotJson) as unknown;
  } catch {
    throw reviewIntegrityError();
  }
  if (!isWorkflowSnapshot(parsed)) throw reviewIntegrityError();
  if (
    parsed.course.id !== course.programmeId ||
    parsed.course.academyChannelId !== course.academyChannelId ||
    parsed.course.instructorChannelId !== course.instructorChannelId ||
    parsed.course.status !== "pending_review" ||
    !parsed.course.rightsConfirmed ||
    (await academySnapshotHash(parsed)) !== course.reviewSnapshotSha256
  ) {
    throw reviewIntegrityError();
  }

  const [current, state] = await Promise.all([
    academyWorkflowSnapshot(course.programmeId, db),
    liveCourseState(db, course.programmeId),
  ]);
  if (!current || !state) throw reviewIntegrityError();
  const comparableCurrent: AcademyWorkflowSnapshot = {
    ...current,
    course: {
      ...current.course,
      status: parsed.course.status,
      version: parsed.course.version,
    },
  };
  if (
    (await academySnapshotHash(comparableCurrent)) !==
    course.reviewSnapshotSha256
  ) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_SNAPSHOT_CHANGED",
      "The locked course no longer matches its submitted snapshot. Return it to draft before making changes.",
      409,
    );
  }
  return { locked: parsed, current, state };
}

async function liveCourseState(db: D1Database, courseId: string) {
  return db
    .prepare(`
      SELECT (SELECT COUNT(*) FROM academy_modules module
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
      WHERE course.organization_id = 'org_tngo'
        AND course.programme_id = ?
      LIMIT 1
    `)
    .bind(courseId)
    .first<LiveCourseState>();
}

function liveReviewIssues(verified: VerifiedReview) {
  const issues = new Set(academyCourseReadiness(verified.current));
  if (
    verified.state.moduleCount < 1 ||
    verified.state.draftModuleCount !== verified.state.moduleCount
  ) {
    issues.add("MODULES_NOT_READY");
  }
  if (
    verified.state.lessonCount < 1 ||
    verified.state.readyLessonCount !== verified.state.lessonCount ||
    verified.state.readyEpisodeCount !== verified.state.lessonCount
  ) {
    issues.add("LESSONS_NOT_READY");
  }
  if (verified.state.invalidLessonPayloadCount > 0) {
    issues.add("LESSON_CONTENT_INCOMPLETE");
  }
  if (verified.state.insecureVideoCount > 0) {
    issues.add("PROTECTED_VIDEO_NOT_READY");
  }
  if (verified.state.invalidCourseAssetCount > 0) {
    issues.add("COURSE_ARTWORK_NOT_READY");
  }
  if (!Boolean(verified.state.instructorApproved)) {
    issues.add("APPROVED_INSTRUCTOR_REQUIRED");
  }
  return [...issues];
}

function assertCourseState(
  course: CourseReviewRow,
  expectedStatus: string,
  action: string,
) {
  if (course.status !== expectedStatus) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_VERSION_CONFLICT",
      `This course is no longer ready for ${action}. Refresh before continuing.`,
      409,
    );
  }
}

function parseReviewInput(value: unknown): ReviewInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_REVIEW_INVALID",
      "The course review must be a JSON object.",
    );
  }
  const allowed = new Set([
    "action",
    "expectedVersion",
    "reasonCodes",
    "notes",
  ]);
  const unknownKey = Object.keys(value).find((key) => !allowed.has(key));
  if (unknownKey) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_REVIEW_FIELD_UNKNOWN",
      `The field "${unknownKey}" is not accepted for course review.`,
    );
  }
  return value as ReviewInput;
}

function reviewAction(value: unknown): ReviewAction {
  if (
    value !== "approve" &&
    value !== "request_changes" &&
    value !== "publish"
  ) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_REVIEW_ACTION_INVALID",
      "Choose approve, request changes or publish.",
    );
  }
  return value;
}

function boundedReasonCodes(value: unknown) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 12) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_REASON_CODES_INVALID",
      "Provide no more than 12 short reason codes.",
    );
  }
  return value.map((item) => {
    if (
      typeof item !== "string" ||
      !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(item.trim())
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_REASON_CODES_INVALID",
        "Each review reason code must be short text using letters, numbers, dashes or underscores.",
      );
    }
    return item.trim().toLowerCase();
  });
}

function boundedNotes(value: unknown) {
  if (value == null) return "";
  if (typeof value !== "string" || value.trim().length > 2_000) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_REVIEW_NOTES_INVALID",
      "Review notes must contain no more than 2,000 characters.",
    );
  }
  return value.trim();
}

function isWorkflowSnapshot(value: unknown): value is AcademyWorkflowSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as {
    course?: Record<string, unknown>;
    modules?: unknown;
  };
  return (
    Boolean(candidate.course) &&
    typeof candidate.course?.id === "string" &&
    typeof candidate.course?.academyChannelId === "string" &&
    (typeof candidate.course?.instructorChannelId === "string" ||
      candidate.course?.instructorChannelId === null) &&
    typeof candidate.course?.status === "string" &&
    typeof candidate.course?.version === "number" &&
    typeof candidate.course?.rightsConfirmed === "boolean" &&
    Array.isArray(candidate.modules)
  );
}

function assertAtomicResults(
  results: D1Result<unknown>[],
  expectedLength: number,
  action: string,
) {
  if (
    results.length !== expectedLength ||
    results.some((result) => Number(result.meta.changes ?? 0) !== 1)
  ) {
    throw new AcademyStudioInputError(
      "ACADEMY_COURSE_VERSION_CONFLICT",
      `The course changed while ${action} it. Refresh before trying again.`,
      409,
    );
  }
}

function lifecycleRace(reason: unknown, action: string) {
  const message = String(reason).toLowerCase();
  if (
    message.includes("academy") ||
    message.includes("review_failed") ||
    message.includes("transition_failed") ||
    message.includes("release_failed") ||
    message.includes("constraint")
  ) {
    return new AcademyStudioInputError(
      "ACADEMY_COURSE_VERSION_CONFLICT",
      `The course changed while ${action} it. Refresh before trying again.`,
      409,
    );
  }
  return reason;
}

function reviewIntegrityError() {
  return new AcademyStudioInputError(
    "ACADEMY_COURSE_REVIEW_INTEGRITY_FAILED",
    "The submitted course evidence could not be verified. Return the course to draft and submit a fresh review snapshot.",
    409,
  );
}

function readinessResponse(issues: string[]) {
  return Response.json(
    {
      error: "ACADEMY_COURSE_NOT_READY",
      message:
        "The course, instructor or protected lesson media is no longer ready for this decision.",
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
