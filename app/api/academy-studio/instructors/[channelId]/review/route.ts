import { actorUserId } from "../../../../../../lib/server/request";
import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyOwner,
} from "../../../../../../lib/server/academy-studio";
import { channelAuditStatement } from "../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { wroteRow } from "../../../../../../lib/server/d1-changes";

type RouteContext = { params: Promise<{ channelId: string }> };

type ReviewInput = {
  action?: unknown;
  displayName?: unknown;
  headline?: unknown;
};

type InstructorReviewRow = {
  channelId: string;
  name: string;
  slug: string;
  verificationStatus: string;
  publishingStatus: string;
  channelVersion: number;
  profileVerificationStatus: string | null;
  profileStatus: string | null;
  displayName: string | null;
  headline: string | null;
  profileVersion: number | null;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAcademyOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { channelId } = await context.params;
  if (!/^channel_instructor_[a-z0-9-]{20,100}$/i.test(channelId) || channelId.length > 140) {
    return instructorNotFound();
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return academyStudioError(
      new AcademyStudioInputError(
        "IDEMPOTENCY_KEY_REQUIRED",
        "A 16 to 128 character review idempotency key is required.",
      ),
    );
  }

  try {
    const payload = await readAcademyStudioJson<ReviewInput>(request, 12 * 1024);
    assertExactKeys(payload, ["action", "displayName", "headline"]);
    if (payload.action !== "approve") {
      throw new AcademyStudioInputError(
        "ACADEMY_INSTRUCTOR_REVIEW_ACTION_INVALID",
        "The instructor review action must be approve.",
      );
    }

    const displayName = requiredString(payload.displayName, "displayName", 2, 120);
    const headline = optionalString(payload.headline, "headline", 240);
    const db = getD1();
    const instructor = await db
      .prepare(
        `
        SELECT channel.id AS channelId,
               channel.name,
               channel.slug,
               channel.verification_status AS verificationStatus,
               channel.publishing_status AS publishingStatus,
               channel.version AS channelVersion,
               profile.verification_status AS profileVerificationStatus,
               profile.status AS profileStatus,
               profile.display_name AS displayName,
               profile.headline,
               profile.version AS profileVersion
        FROM channels channel
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = channel.id
         AND workspace.organization_id = channel.organization_id
         AND workspace.status = 'active'
        LEFT JOIN academy_instructor_profiles profile
          ON profile.channel_id = channel.id
         AND profile.organization_id = channel.organization_id
        WHERE channel.id = ?
          AND channel.organization_id = 'org_tngo'
          AND channel.channel_type = 'instructor'
        LIMIT 1
      `,
      )
      .bind(channelId)
      .first<InstructorReviewRow>();

    if (!instructor) return instructorNotFound();

    const alreadyApproved =
      instructor.verificationStatus === "verified" &&
      instructor.publishingStatus === "active" &&
      instructor.profileVerificationStatus === "verified" &&
      instructor.profileStatus === "active";

    if (alreadyApproved) {
      if (instructor.displayName !== displayName || (instructor.headline ?? "") !== headline) {
        throw new AcademyStudioInputError(
          "ACADEMY_INSTRUCTOR_ALREADY_APPROVED",
          "This instructor is already approved. Refresh before changing the profile.",
          409,
        );
      }
      return instructorResponse(instructor, displayName, headline, true);
    }

    if (
      instructor.profileVerificationStatus !== null &&
      (instructor.profileVerificationStatus !== "pending" || instructor.profileStatus !== "draft")
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_INSTRUCTOR_REVIEW_CONFLICT",
        "This instructor profile is no longer awaiting first approval.",
        409,
      );
    }

    const now = new Date().toISOString();
    const decisionId = `academy_instructor_decision_${crypto.randomUUID()}`;
    const evidence = {
      decisionId,
      action: "approve",
      channelId: instructor.channelId,
      displayName,
      headline,
      actor: auth.actor,
      accountUserId: auth.accountUserId,
      idempotencyKey,
      verificationStatus: "verified",
      profileStatus: "active",
      channelPublishingStatus: "active",
      automaticPublish: false,
      automaticSyndication: false,
      decidedAt: now,
    };
    const evidenceJson = JSON.stringify(evidence);
    const evidenceSha256 = await sha256Hex(evidenceJson);
    const profileVersion = instructor.profileVersion ?? 1;
    const approvedProfileVersion = profileVersion + 1;
    const channelNeedsUpdate =
      instructor.verificationStatus !== "verified" || instructor.publishingStatus !== "active";

    const statements: D1PreparedStatement[] = [];
    if (instructor.profileVersion === null) {
      statements.push(
        db
          .prepare(
            `
            INSERT OR IGNORE INTO academy_instructor_profiles
              (channel_id, organization_id, display_name, headline, biography,
               credentials_json, verification_status, status, created_by,
               updated_by, version, created_at, updated_at, actor_account_user_id)
            VALUES (?, 'org_tngo', ?, ?, '', '[]', 'pending', 'draft', ?, ?, 1, ?, ?, ?)
          `,
          )
          .bind(
            instructor.channelId,
            displayName,
            headline,
            auth.actor,
            auth.actor,
            now,
            now,
            actorUserId(),
          ),
      );
    }

    if (channelNeedsUpdate) {
      statements.push(
        db
          .prepare(
            `
            UPDATE channels
            SET verification_status = 'verified',
                publishing_status = 'active',
                version = version + 1,
                updated_at = ?
            WHERE id = ?
              AND organization_id = 'org_tngo'
              AND channel_type = 'instructor'
              AND version = ?
              AND EXISTS (
                SELECT 1
                FROM channel_studio_workspaces workspace
                WHERE workspace.channel_id = channels.id
                  AND workspace.organization_id = channels.organization_id
                  AND workspace.status = 'active'
              )
          `,
          )
          .bind(now, instructor.channelId, instructor.channelVersion),
      );
    }

    statements.push(
      db
        .prepare(
          `
          UPDATE academy_instructor_profiles
          SET display_name = ?,
              headline = ?,
              verification_status = 'verified',
              verification_evidence_json = ?,
              verification_evidence_sha256 = ?,
              verified_by = ?,
              verified_at = ?,
              status = 'active',
              updated_by = ?,
              actor_account_user_id = ?,
              version = version + 1,
              updated_at = ?
          WHERE channel_id = ?
            AND organization_id = 'org_tngo'
            AND verification_status = 'pending'
            AND status = 'draft'
            AND version = ?
            AND EXISTS (
              SELECT 1
              FROM channels channel
              JOIN channel_studio_workspaces workspace
                ON workspace.channel_id = channel.id
               AND workspace.organization_id = channel.organization_id
               AND workspace.status = 'active'
              WHERE channel.id = academy_instructor_profiles.channel_id
                AND channel.organization_id =
                    academy_instructor_profiles.organization_id
                AND channel.channel_type = 'instructor'
                AND channel.verification_status = 'verified'
                AND channel.publishing_status = 'active'
            )
        `,
        )
        .bind(
          displayName,
          headline,
          evidenceJson,
          evidenceSha256,
          auth.actor,
          now,
          auth.actor,
          actorUserId(),
          now,
          instructor.channelId,
          profileVersion,
        ),
    );

    const audit = await channelAuditStatement(db, {
      actor: auth.actor,
      actorRole: "owner",
      channelId: instructor.channelId,
      action: "academy.instructor.approved",
      entityType: "academy_instructor_profile",
      entityId: instructor.channelId,
      request,
      payload: {
        decisionId,
        profileEvidenceSha256: evidenceSha256,
        profileVersion: approvedProfileVersion,
        verificationStatus: "verified",
        profileStatus: "active",
        channelPublishingStatus: "active",
        automaticPublish: false,
        automaticSyndication: false,
      },
      guard: {
        clause: `
          EXISTS (
            SELECT 1
            FROM academy_instructor_profiles profile
            JOIN channels channel
              ON channel.id = profile.channel_id
             AND channel.organization_id = profile.organization_id
            WHERE profile.channel_id = ?
              AND profile.organization_id = 'org_tngo'
              AND profile.verification_status = 'verified'
              AND profile.status = 'active'
              AND profile.verification_evidence_sha256 = ?
              AND profile.version = ?
              AND channel.channel_type = 'instructor'
              AND channel.verification_status = 'verified'
              AND channel.publishing_status = 'active'
          )
        `,
        binds: [instructor.channelId, evidenceSha256, approvedProfileVersion],
      },
    });
    statements.push(audit);

    const results = await db.batch(statements);
    if (results.length !== statements.length || results.some((result) => !wroteRow(result))) {
      throw new AcademyStudioInputError(
        "ACADEMY_INSTRUCTOR_REVIEW_CONFLICT",
        "This instructor changed during review. Refresh before approving.",
        409,
      );
    }

    return Response.json(
      {
        instructor: {
          channelId: instructor.channelId,
          name: instructor.name,
          slug: instructor.slug,
          verificationStatus: "verified",
          publishingStatus: "active",
          profileStatus: "approved",
          displayName,
          headline,
          role: "owner",
          version: approvedProfileVersion,
        },
        idempotent: false,
        evidenceSha256,
        publication: {
          coursePublished: false,
          automaticPublish: false,
          automaticSyndication: false,
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("academy.instructors.review-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}

function assertExactKeys(payload: ReviewInput, allowed: readonly (keyof ReviewInput)[]) {
  const allowedKeys = new Set<string>(allowed);
  const unknown = Object.keys(payload).find((key) => !allowedKeys.has(key));
  if (unknown) {
    throw new AcademyStudioInputError(
      "ACADEMY_INSTRUCTOR_REVIEW_FIELD_UNKNOWN",
      `The field "${unknown}" is not accepted for instructor review.`,
    );
  }
}

function requiredString(value: unknown, field: string, minimum: number, maximum: number) {
  if (typeof value !== "string") {
    throw new AcademyStudioInputError(
      "ACADEMY_INSTRUCTOR_REVIEW_FIELD_INVALID",
      `${field} must be text.`,
    );
  }
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new AcademyStudioInputError(
      "ACADEMY_INSTRUCTOR_REVIEW_FIELD_INVALID",
      `${field} must contain ${minimum} to ${maximum} characters.`,
    );
  }
  return normalized;
}

function optionalString(value: unknown, field: string, maximum: number) {
  if (value == null) return "";
  if (typeof value !== "string") {
    throw new AcademyStudioInputError(
      "ACADEMY_INSTRUCTOR_REVIEW_FIELD_INVALID",
      `${field} must be text.`,
    );
  }
  const normalized = value.trim();
  if (normalized.length > maximum) {
    throw new AcademyStudioInputError(
      "ACADEMY_INSTRUCTOR_REVIEW_FIELD_INVALID",
      `${field} must contain no more than ${maximum} characters.`,
    );
  }
  return normalized;
}

function instructorNotFound() {
  return Response.json(
    {
      error: "ACADEMY_INSTRUCTOR_NOT_FOUND",
      message: "The instructor workspace was not found.",
    },
    { status: 404, headers: { "cache-control": "no-store" } },
  );
}

function instructorResponse(
  instructor: InstructorReviewRow,
  displayName: string,
  headline: string,
  idempotent: boolean,
) {
  return Response.json(
    {
      instructor: {
        channelId: instructor.channelId,
        name: instructor.name,
        slug: instructor.slug,
        verificationStatus: "verified",
        publishingStatus: "active",
        profileStatus: "approved",
        displayName,
        headline,
        role: "owner",
        version: instructor.profileVersion,
      },
      idempotent,
      publication: {
        coursePublished: false,
        automaticPublish: false,
        automaticSyndication: false,
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
