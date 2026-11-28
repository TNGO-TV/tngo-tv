import { logError } from "../../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../../../lib/server/crypto";
import { exactPlanDestinationsReadySql } from "../../../../../../../../lib/server/distribution-readiness";
import { requestId } from "../../../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ slug: string; planId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { slug, planId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<{ version?: number }>(request);
    const expectedVersion = Number(payload.version);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "PLAN_VERSION_REQUIRED",
        "Refresh this plan before approving it.",
        409,
      );
    }
    const db = getD1();
    const selectedDestinationsReady = exactPlanDestinationsReadySql("p");
    const plan = await db
      .prepare(
        `
        SELECT p.id, p.status, p.version, pv.id AS planVersionId,
               pv.screening_status AS screeningStatus,
               pv.screening_policy_version AS screeningPolicyVersion,
               pv.screening_result_json AS screeningResultJson,
               pv.snapshot_sha256 AS snapshotSha256,
               pv.destination_set_sha256 AS destinationSetSha256,
               CASE WHEN ${selectedDestinationsReady} THEN 1 ELSE 0 END AS destinationsReady
        FROM media_distribution_plans p
        JOIN media_distribution_plan_versions pv
          ON pv.plan_id = p.id
         AND pv.organization_id = p.organization_id
         AND pv.channel_id = p.channel_id
         AND pv.revision_number = p.current_version_number
        WHERE p.id = ? AND p.organization_id = 'org_tngo' AND p.channel_id = ?
          AND p.automatic_dispatch = 0
        LIMIT 1
      `,
      )
      .bind(planId, auth.channel.id)
      .first<{
        id: string;
        status: string;
        version: number;
        planVersionId: string;
        screeningStatus: string;
        screeningPolicyVersion: string;
        screeningResultJson: string;
        snapshotSha256: string;
        destinationSetSha256: string;
        destinationsReady: number;
      }>();
    if (!plan) {
      throw new BrandStudioInputError("PLAN_NOT_FOUND", "This plan is outside the channel.", 404);
    }
    if (plan.version !== expectedVersion || plan.status !== "pending_review") {
      throw new BrandStudioInputError(
        "PLAN_VERSION_CONFLICT",
        "This plan changed. Refresh before approving it.",
        409,
      );
    }
    if (!new Set(["passed", "warning"]).has(plan.screeningStatus)) {
      throw new BrandStudioInputError(
        "PLAN_SCREENING_BLOCKED",
        "Only a screened exact plan can be approved.",
        409,
      );
    }
    if (!plan.destinationsReady) {
      throw new BrandStudioInputError(
        "PLAN_DESTINATION_NOT_READY",
        "Every exact destination must still be securely connected before this plan can be owner-approved.",
        409,
      );
    }

    const evidenceSha256 = await sha256Hex(
      JSON.stringify({
        planVersionId: plan.planVersionId,
        screeningStatus: plan.screeningStatus,
        screeningPolicyVersion: plan.screeningPolicyVersion,
        screeningResultJson: plan.screeningResultJson,
        snapshotSha256: plan.snapshotSha256,
        destinationSetSha256: plan.destinationSetSha256,
      }),
    );
    const approvalId = `media_distribution_approval_${crypto.randomUUID()}`;
    const approvalRequestId = requestId(request);
    const now = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "owner",
      channelId: auth.channel.id,
      action: "media_distribution_plan.owner_approved",
      entityType: "media_distribution_plan",
      entityId: plan.id,
      request,
      payload: {
        planVersionId: plan.planVersionId,
        approvalId,
        evidenceSha256,
        automaticDispatch: false,
      },
      guard: {
        clause: `EXISTS (
          SELECT 1
          FROM media_distribution_plans p
          JOIN media_distribution_approval_events ae
            ON ae.plan_id = p.id AND ae.organization_id = p.organization_id
           AND ae.channel_id = p.channel_id
          WHERE p.id = ? AND p.organization_id = 'org_tngo' AND p.channel_id = ?
            AND p.status = 'awaiting_final_confirmation' AND p.version = ?
            AND p.automatic_dispatch = 0 AND p.updated_by = ? AND p.updated_at = ?
            AND ae.id = ? AND ae.plan_version_id = ? AND ae.event_type = 'approved'
        )`,
        binds: [
          plan.id,
          auth.channel.id,
          expectedVersion + 1,
          auth.principal.actor,
          now,
          approvalId,
          plan.planVersionId,
        ],
      },
    });
    let results;
    try {
      const atomicDestinationsReady = exactPlanDestinationsReadySql("approval_plan");
      results = await db.batch([
        db
          .prepare(
            `
            INSERT INTO media_distribution_approval_events
              (id, organization_id, channel_id, plan_id, plan_version_id,
               event_type, actor_email, actor_role, policy_version,
               evidence_sha256, reason_codes_json, notes, request_id, created_at)
            SELECT ?, 'org_tngo', ?, ?, ?, 'approved', ?,
                   CASE
                     WHEN ${atomicDestinationsReady} THEN 'platform_owner'
                     ELSE 'destination_readiness_failed'
                   END,
                   ?, ?, ?, 'Exact screened plan approved; no dispatch authorized.',
                   ?, ?
            FROM media_distribution_plans approval_plan
            WHERE approval_plan.id = ?
              AND approval_plan.organization_id = 'org_tngo'
              AND approval_plan.channel_id = ?
              AND approval_plan.status = 'pending_review'
              AND approval_plan.version = ?
              AND approval_plan.automatic_dispatch = 0
          `,
          )
          .bind(
            approvalId,
            auth.channel.id,
            plan.id,
            plan.planVersionId,
            auth.principal.actor,
            plan.screeningPolicyVersion,
            evidenceSha256,
            JSON.stringify([]),
            approvalRequestId,
            now,
            plan.id,
            auth.channel.id,
            expectedVersion,
          ),
        db
          .prepare(
            `
          UPDATE media_distribution_plans
          SET status = 'approved', updated_by = ?, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'pending_review' AND version = ? AND automatic_dispatch = 0
            AND EXISTS (
              SELECT 1 FROM media_distribution_approval_events
              WHERE id = ? AND plan_id = media_distribution_plans.id
                AND plan_version_id = ? AND event_type = 'approved'
            )
        `,
          )
          .bind(
            auth.principal.actor,
            now,
            plan.id,
            auth.channel.id,
            expectedVersion,
            approvalId,
            plan.planVersionId,
          ),
        db
          .prepare(
            `
          UPDATE media_distribution_plans
          SET status = 'awaiting_final_confirmation', version = version + 1,
              updated_by = ?, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'approved' AND version = ? AND automatic_dispatch = 0
            AND EXISTS (
              SELECT 1 FROM media_distribution_approval_events
              WHERE id = ? AND plan_id = media_distribution_plans.id
                AND plan_version_id = ? AND event_type = 'approved'
            )
        `,
          )
          .bind(
            auth.principal.actor,
            now,
            plan.id,
            auth.channel.id,
            expectedVersion,
            approvalId,
            plan.planVersionId,
          ),
        audit,
      ]);
    } catch (reason) {
      if (String(reason).includes("media_distribution_approval_events_role_check")) {
        throw new BrandStudioInputError(
          "PLAN_DESTINATION_NOT_READY",
          "A destination changed while this plan was being approved. Reconnect it and refresh before trying again.",
          409,
        );
      }
      throw reason;
    }
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1 ||
      Number(results[2]?.meta.changes ?? 0) !== 1 ||
      Number(results[3]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "PLAN_VERSION_CONFLICT",
        "This plan changed. Refresh before approving it.",
        409,
      );
    }
    return Response.json(
      {
        plan: {
          id: plan.id,
          status: "awaiting_final_confirmation",
          version: expectedVersion + 1,
          approval: { id: approvalId, status: "approved", createdAt: now },
        },
        dispatch: { enabled: false, state: "not_sent" },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.plans.owner-approve-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
