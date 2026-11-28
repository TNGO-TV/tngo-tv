import { logError } from "../../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../../lib/server/brand-studio";
import { exactPlanDestinationsReadySql } from "../../../../../../../../lib/server/distribution-readiness";

type RouteContext = { params: Promise<{ slug: string; planId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { slug, planId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<{ version?: number }>(request);
    const expectedVersion = Number(payload.version);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "PLAN_VERSION_REQUIRED",
        "Refresh this plan before submitting it.",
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
               pv.snapshot_sha256 AS snapshotSha256,
               pv.destination_set_sha256 AS destinationSetSha256,
               (SELECT COUNT(*)
                  FROM media_distribution_plan_version_destinations pvd
                 WHERE pvd.plan_version_id = pv.id
                   AND pvd.organization_id = p.organization_id
                   AND pvd.channel_id = p.channel_id) AS destinationCount,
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
        snapshotSha256: string;
        destinationSetSha256: string;
        destinationCount: number;
        destinationsReady: number;
      }>();
    if (!plan) {
      throw new BrandStudioInputError("PLAN_NOT_FOUND", "This plan is outside the channel.", 404);
    }
    if (plan.version !== expectedVersion || plan.status !== "draft") {
      throw new BrandStudioInputError(
        "PLAN_VERSION_CONFLICT",
        "This plan changed. Refresh before submitting it.",
        409,
      );
    }
    if (!new Set(["passed", "warning"]).has(plan.screeningStatus) || plan.destinationCount < 1) {
      throw new BrandStudioInputError(
        "PLAN_SCREENING_BLOCKED",
        "The exact plan version has not passed TNGO metadata screening.",
        409,
      );
    }
    if (!plan.destinationsReady) {
      throw new BrandStudioInputError(
        "PLAN_DESTINATION_NOT_READY",
        "Every exact destination must still be securely connected before this plan can be submitted.",
        409,
      );
    }

    const now = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "media_distribution_plan.submitted",
      entityType: "media_distribution_plan",
      entityId: plan.id,
      request,
      payload: {
        planVersionId: plan.planVersionId,
        snapshotSha256: plan.snapshotSha256,
        destinationSetSha256: plan.destinationSetSha256,
        automaticDispatch: false,
      },
      guard: {
        clause: `EXISTS (
          SELECT 1 FROM media_distribution_plans
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'pending_review' AND version = ? AND automatic_dispatch = 0
            AND updated_by = ? AND updated_at = ?
        )`,
        binds: [plan.id, auth.channel.id, expectedVersion + 1, auth.principal.actor, now],
      },
    });
    let results;
    try {
      const atomicDestinationsReady = exactPlanDestinationsReadySql("media_distribution_plans");
      results = await db.batch([
        db
          .prepare(
            `
          UPDATE media_distribution_plans
          SET status = CASE
                WHEN ${atomicDestinationsReady} THEN 'pending_review'
                ELSE 'destination_readiness_failed'
              END,
              version = version + 1, updated_by = ?, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'draft' AND version = ? AND automatic_dispatch = 0
        `,
          )
          .bind(auth.principal.actor, now, plan.id, auth.channel.id, expectedVersion),
        audit,
      ]);
    } catch (reason) {
      if (
        String(reason).includes("invalid distribution plan transition") ||
        String(reason).includes("media_distribution_plans_status_check")
      ) {
        throw new BrandStudioInputError(
          "PLAN_DESTINATION_NOT_READY",
          "A destination changed while this plan was being submitted. Reconnect it and refresh before trying again.",
          409,
        );
      }
      throw reason;
    }
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "PLAN_VERSION_CONFLICT",
        "This plan changed. Refresh before submitting it.",
        409,
      );
    }
    return Response.json(
      {
        plan: { id: plan.id, status: "pending_review", version: expectedVersion + 1 },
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
      logError("studio.plans.submit-post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
