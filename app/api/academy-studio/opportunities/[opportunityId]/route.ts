import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import { validAcademyIdempotencyKey } from "../../../../../lib/domain/academy";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyOwner,
} from "../../../../../lib/server/academy-studio";
import { apiError, requestId } from "../../../../../lib/server/request";

type RouteContext = { params: Promise<{ opportunityId: string }> };

type Input = {
  action?: unknown;
  expectedVersion?: unknown;
};

type OpportunityRow = {
  id: string;
  academyChannelId: string;
  title: string;
  status: string;
  version: number;
  brandChannelId: string | null;
  automaticActivation: number;
};

const openAuditAction = "academy.marketing_opportunity.opened";

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAcademyOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { opportunityId } = await context.params;
  if (
    !/^academy_opportunity_[a-z0-9-]{20,100}$/i.test(opportunityId) ||
    opportunityId.length > 140
  ) {
    return opportunityNotFound();
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!validAcademyIdempotencyKey(idempotencyKey)) {
    return apiError("ACADEMY_IDEMPOTENCY_KEY_REQUIRED", "A valid retry key is required.");
  }

  try {
    const input = await readAcademyStudioJson<Input>(request, 8 * 1024);
    assertExactKeys(input, ["action", "expectedVersion"]);
    if (input.action !== "open") {
      throw new AcademyStudioInputError(
        "ACADEMY_OPPORTUNITY_ACTION_INVALID",
        "The opportunity action must be open.",
      );
    }

    const expectedVersion = Number(input.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw opportunityConflict();
    }

    const db = getD1();
    const opportunity = await findOpportunity(db, opportunityId);
    if (!opportunity) return opportunityNotFound();

    if (
      opportunity.status === "open" &&
      Number(opportunity.version) === expectedVersion + 1 &&
      opportunity.brandChannelId === null &&
      Number(opportunity.automaticActivation) === 0 &&
      (await hasOpenAudit(db, opportunityId, idempotencyKey, auth.actor))
    ) {
      return opportunityResponse(opportunity, true);
    }

    if (
      opportunity.status !== "draft" ||
      Number(opportunity.version) !== expectedVersion ||
      opportunity.brandChannelId !== null ||
      Number(opportunity.automaticActivation) !== 0
    ) {
      throw opportunityConflict();
    }

    const now = new Date().toISOString();
    const nextVersion = expectedVersion + 1;
    // Academy subjects have no channel Studio workspace; keep their audit in
    // the platform ledger without weakening the channel ledger's tenant guard.
    const audit = db
      .prepare(
        `
      INSERT INTO audit_events
        (id, organization_id, actor_email, action, entity_type, entity_id,
         request_id, payload_json)
      SELECT ?, 'org_tngo', ?, ?, 'academy_marketing_opportunity', ?, ?, ?
      WHERE
          EXISTS (
            SELECT 1
            FROM academy_marketing_opportunities opportunity
            WHERE opportunity.organization_id = 'org_tngo'
              AND opportunity.id = ?
              AND opportunity.academy_channel_id = ?
              AND opportunity.status = 'open'
              AND opportunity.version = ?
              AND opportunity.updated_by = ?
              AND opportunity.updated_at = ?
              AND opportunity.brand_channel_id IS NULL
              AND opportunity.reserved_by IS NULL
              AND opportunity.reserved_at IS NULL
              AND opportunity.activated_by IS NULL
              AND opportunity.activated_at IS NULL
              AND opportunity.automatic_activation = 0
          )
          AND NOT EXISTS (
            SELECT 1
            FROM audit_events event
            WHERE event.organization_id = 'org_tngo'
              AND event.action = 'academy.marketing_opportunity.opened'
              AND event.entity_type = 'academy_marketing_opportunity'
              AND event.entity_id = ?
          )

    `,
      )
      .bind(
        `audit_academy_opportunity_${crypto.randomUUID()}`,
        auth.actor,
        openAuditAction,
        opportunity.id,
        requestId(request),
        JSON.stringify({
          idempotencyKey,
          academyChannelId: opportunity.academyChannelId,
          previousStatus: "draft",
          status: "open",
          expectedVersion,
          version: nextVersion,
          automaticActivation: false,
          brandAssigned: false,
          reservationCreated: false,
        }),
        opportunity.id,
        opportunity.academyChannelId,
        nextVersion,
        auth.actor,
        now,
        opportunity.id,
      );

    const results = await db.batch([
      db
        .prepare(
          `
          UPDATE academy_marketing_opportunities
          SET status = 'open',
              updated_by = ?,
              updated_at = ?,
              version = version + 1
          WHERE organization_id = 'org_tngo'
            AND id = ?
            AND status = 'draft'
            AND version = ?
            AND brand_channel_id IS NULL
            AND reserved_by IS NULL
            AND reserved_at IS NULL
            AND activated_by IS NULL
            AND activated_at IS NULL
            AND automatic_activation = 0
        `,
        )
        .bind(auth.actor, now, opportunity.id, expectedVersion),
      audit,
    ]);

    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      const raced = await findOpportunity(db, opportunity.id);
      if (
        raced?.status === "open" &&
        Number(raced.version) === nextVersion &&
        raced.brandChannelId === null &&
        Number(raced.automaticActivation) === 0 &&
        (await hasOpenAudit(db, opportunity.id, idempotencyKey, auth.actor))
      ) {
        return opportunityResponse(raced, true);
      }
      throw opportunityConflict();
    }

    return opportunityResponse({ ...opportunity, status: "open", version: nextVersion }, false);
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("academy.opportunities.patch", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

async function findOpportunity(db: D1Database, opportunityId: string) {
  return db
    .prepare(
      `
      SELECT id,
             academy_channel_id AS academyChannelId,
             title,
             status,
             version,
             brand_channel_id AS brandChannelId,
             automatic_activation AS automaticActivation
      FROM academy_marketing_opportunities
      WHERE organization_id = 'org_tngo' AND id = ?
      LIMIT 1
    `,
    )
    .bind(opportunityId)
    .first<OpportunityRow>();
}

async function hasOpenAudit(
  db: D1Database,
  opportunityId: string,
  idempotencyKey: string,
  actor: string,
) {
  const audit = await db
    .prepare(
      `
      SELECT 1 AS recorded
      FROM (
        SELECT organization_id, action, entity_type, entity_id, actor_email, payload_json FROM audit_events
        UNION ALL
        SELECT organization_id, action, entity_type, entity_id, actor_email, payload_json FROM channel_audit_events
      )
      WHERE organization_id = 'org_tngo'
        AND action = ?
        AND entity_type = 'academy_marketing_opportunity'
        AND entity_id = ?
        AND actor_email = ?
        AND json_extract(payload_json, '$.idempotencyKey') = ?
      LIMIT 1
    `,
    )
    .bind(openAuditAction, opportunityId, actor, idempotencyKey)
    .first<{ recorded: number }>();
  return Boolean(audit);
}

function assertExactKeys(payload: Input, allowed: readonly (keyof Input)[]) {
  const allowedKeys = new Set<string>(allowed);
  const unknown = Object.keys(payload).find((key) => !allowedKeys.has(key));
  if (unknown) {
    throw new AcademyStudioInputError(
      "ACADEMY_OPPORTUNITY_FIELD_UNKNOWN",
      `The field "${unknown}" is not accepted for this opportunity action.`,
    );
  }
}

function opportunityConflict() {
  return new AcademyStudioInputError(
    "ACADEMY_OPPORTUNITY_VERSION_CONFLICT",
    "This opportunity changed. Refresh before opening it.",
    409,
  );
}

function opportunityNotFound() {
  return apiError("ACADEMY_OPPORTUNITY_NOT_FOUND", "The Academy opportunity was not found.", 404);
}

function opportunityResponse(opportunity: OpportunityRow, replayed: boolean) {
  return Response.json(
    {
      opportunity: {
        id: opportunity.id,
        title: opportunity.title,
        status: "open",
        version: Number(opportunity.version),
      },
      replayed,
      activation: {
        automatic: false,
        brandAssigned: false,
        reservationCreated: false,
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
