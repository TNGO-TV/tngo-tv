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
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    if (auth.principal.isOwner || auth.channel.role !== "brand_admin") {
      throw new BrandStudioInputError(
        "BRAND_ADMIN_CONFIRMATION_REQUIRED",
        "A brand administrator must final-confirm the owner-approved plan.",
        403,
      );
    }
    const payload = await readBoundedJson<{ version?: number }>(request);
    const expectedVersion = Number(payload.version);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "PLAN_VERSION_REQUIRED",
        "Refresh this plan before confirming it.",
        409,
      );
    }

    const db = getD1();
    const selectedDestinationsReady = exactPlanDestinationsReadySql("p");
    const plan = await db
      .prepare(
        `
        SELECT p.id, p.status, p.version, pv.id AS planVersionId,
               pv.snapshot_sha256 AS snapshotSha256,
               pv.destination_set_sha256 AS destinationSetSha256,
               pv.scheduled_for AS scheduledFor,
               ae.id AS approvalEventId,
               CASE WHEN ${selectedDestinationsReady} THEN 1 ELSE 0 END AS destinationsReady
        FROM media_distribution_plans p
        JOIN media_distribution_plan_versions pv
          ON pv.plan_id = p.id
         AND pv.organization_id = p.organization_id
         AND pv.channel_id = p.channel_id
         AND pv.revision_number = p.current_version_number
        JOIN media_distribution_approval_events ae
          ON ae.plan_id = p.id AND ae.plan_version_id = pv.id
         AND ae.organization_id = p.organization_id
         AND ae.channel_id = p.channel_id
         AND ae.event_type = 'approved' AND ae.actor_role = 'platform_owner'
         AND ae.actor_email <> ?
        LEFT JOIN media_distribution_final_confirmations fc
          ON fc.plan_id = p.id AND fc.plan_version_id = pv.id
        WHERE p.id = ? AND p.organization_id = 'org_tngo' AND p.channel_id = ?
          AND p.automatic_dispatch = 0 AND fc.id IS NULL
        LIMIT 1
      `,
      )
      .bind(auth.principal.actor, planId, auth.channel.id)
      .first<{
        id: string;
        status: string;
        version: number;
        planVersionId: string;
        snapshotSha256: string;
        destinationSetSha256: string;
        scheduledFor: string | null;
        approvalEventId: string;
        destinationsReady: number;
      }>();
    if (!plan) {
      throw new BrandStudioInputError("PLAN_NOT_FOUND", "This plan is outside the channel.", 404);
    }
    if (plan.version !== expectedVersion || plan.status !== "awaiting_final_confirmation") {
      throw new BrandStudioInputError(
        "PLAN_VERSION_CONFLICT",
        "This plan changed. Refresh before confirming it.",
        409,
      );
    }
    if (!plan.destinationsReady) {
      throw new BrandStudioInputError(
        "PLAN_DESTINATION_NOT_READY",
        "Every exact destination must still be securely connected before final confirmation.",
        409,
      );
    }

    const confirmationSha256 = await sha256Hex(
      JSON.stringify({
        planId: plan.id,
        planVersionId: plan.planVersionId,
        approvalEventId: plan.approvalEventId,
        actor: auth.principal.actor,
        actorRole: "brand_admin",
        snapshotSha256: plan.snapshotSha256,
        destinationSetSha256: plan.destinationSetSha256,
        scheduledFor: plan.scheduledFor,
        automaticDispatch: false,
      }),
    );
    const confirmationId = `media_distribution_confirmation_${crypto.randomUUID()}`;
    const confirmationRequestId = requestId(request);
    const now = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "brand_admin",
      channelId: auth.channel.id,
      action: "media_distribution_plan.brand_confirmed",
      entityType: "media_distribution_plan",
      entityId: plan.id,
      request,
      payload: {
        planVersionId: plan.planVersionId,
        approvalEventId: plan.approvalEventId,
        confirmationId,
        confirmationSha256,
        automaticDispatch: false,
      },
      guard: {
        clause: `EXISTS (
          SELECT 1
          FROM media_distribution_plans p
          JOIN media_distribution_final_confirmations fc
            ON fc.plan_id = p.id AND fc.organization_id = p.organization_id
           AND fc.channel_id = p.channel_id
          WHERE p.id = ? AND p.organization_id = 'org_tngo' AND p.channel_id = ?
            AND p.status = 'confirmed' AND p.version = ? AND p.automatic_dispatch = 0
            AND p.updated_by = ? AND p.updated_at = ?
            AND fc.id = ? AND fc.plan_version_id = ? AND fc.confirmation_sha256 = ?
        )`,
        binds: [
          plan.id,
          auth.channel.id,
          expectedVersion + 1,
          auth.principal.actor,
          now,
          confirmationId,
          plan.planVersionId,
          confirmationSha256,
        ],
      },
    });
    let results;
    try {
      const atomicDestinationsReady = exactPlanDestinationsReadySql("confirmation_plan");
      results = await db.batch([
        db
          .prepare(
            `
            INSERT INTO media_distribution_final_confirmations
              (id, organization_id, channel_id, plan_id, plan_version_id,
               approval_event_id, actor_email, actor_role, snapshot_sha256,
               destination_set_sha256, scheduled_for, confirmation_sha256,
               request_id, created_at)
            SELECT ?, 'org_tngo', ?, ?, ?, ?, ?,
                   CASE
                     WHEN ${atomicDestinationsReady} THEN 'brand_admin'
                     ELSE 'destination_readiness_failed'
                   END,
                   ?, ?, ?, ?, ?, ?
            FROM media_distribution_plans confirmation_plan
            WHERE confirmation_plan.id = ?
              AND confirmation_plan.organization_id = 'org_tngo'
              AND confirmation_plan.channel_id = ?
              AND confirmation_plan.status = 'awaiting_final_confirmation'
              AND confirmation_plan.version = ?
              AND confirmation_plan.automatic_dispatch = 0
          `,
          )
          .bind(
            confirmationId,
            auth.channel.id,
            plan.id,
            plan.planVersionId,
            plan.approvalEventId,
            auth.principal.actor,
            plan.snapshotSha256,
            plan.destinationSetSha256,
            plan.scheduledFor,
            confirmationSha256,
            confirmationRequestId,
            now,
            plan.id,
            auth.channel.id,
            expectedVersion,
          ),
        db
          .prepare(
            `
          UPDATE media_distribution_plans
          SET status = 'confirmed', version = version + 1,
              updated_by = ?, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'awaiting_final_confirmation' AND version = ?
            AND automatic_dispatch = 0
            AND EXISTS (
              SELECT 1 FROM media_distribution_final_confirmations
              WHERE id = ? AND plan_id = media_distribution_plans.id
                AND plan_version_id = ?
            )
        `,
          )
          .bind(
            auth.principal.actor,
            now,
            plan.id,
            auth.channel.id,
            expectedVersion,
            confirmationId,
            plan.planVersionId,
          ),
        audit,
      ]);
    } catch (reason) {
      if (String(reason).includes("media_distribution_final_confirmations_role_check")) {
        throw new BrandStudioInputError(
          "PLAN_DESTINATION_NOT_READY",
          "A destination changed while this plan was being confirmed. Reconnect it and refresh before trying again.",
          409,
        );
      }
      throw reason;
    }
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1 ||
      Number(results[2]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "PLAN_VERSION_CONFLICT",
        "This plan changed. Refresh before confirming it.",
        409,
      );
    }
    return Response.json(
      {
        plan: { id: plan.id, status: "confirmed", version: expectedVersion + 1 },
        dispatch: { enabled: false, state: "screened_ready_not_sent" },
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
      logError("studio.plans.final-confirm-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
