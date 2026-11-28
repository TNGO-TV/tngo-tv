import { logError } from "../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ slug: string; connectionId: string }> };
type ConnectionMutationInput = {
  action?: string;
  expectedVersion?: number;
  reason?: string;
};

type ConnectionRow = {
  id: string;
  provider: string;
  authMode: string;
  status: string;
  version: number;
  destinationCount: number;
  pendingOauthStateCount: number;
  activeSecretVersionCount: number;
  affectedPlanCount: number;
};

const MAX_REASON_LENGTH = 500;

export async function PATCH(request: Request, context: RouteContext) {
  const { slug, connectionId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<ConnectionMutationInput>(request, 4 * 1024);
    if (payload.action !== "revoke") {
      throw new BrandStudioInputError(
        "CONNECTION_ACTION_INVALID",
        "Only permanent connection revocation is supported.",
      );
    }

    const expectedVersion = Number(payload.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "CONNECTION_VERSION_REQUIRED",
        "Refresh this connection before revoking it.",
        409,
      );
    }

    const reason = typeof payload.reason === "string" ? payload.reason.trim() : "";
    if (
      reason.length < 3 ||
      reason.length > MAX_REASON_LENGTH ||
      /[\u0000-\u001f\u007f]/.test(reason)
    ) {
      throw new BrandStudioInputError(
        "CONNECTION_REVOCATION_REASON_INVALID",
        `Enter a single-line revocation reason between 3 and ${MAX_REASON_LENGTH} characters.`,
      );
    }

    if (!connectionId || connectionId.length > 200) {
      return apiError("CONNECTION_NOT_FOUND", "The distribution connection was not found.", 404);
    }

    const db = getD1();
    const connection = await db
      .prepare(
        `
        SELECT c.id, c.provider, c.auth_mode AS authMode, c.status, c.version,
               (
                 SELECT COUNT(*)
                 FROM channel_distribution_destinations d
                 WHERE d.organization_id = c.organization_id
                   AND d.channel_id = c.channel_id
                   AND d.connection_id = c.id
               ) AS destinationCount,
               (
                 SELECT COUNT(*)
                 FROM channel_oauth_states os
                 WHERE os.organization_id = c.organization_id
                   AND os.channel_id = c.channel_id
                   AND os.connection_id = c.id
                   AND os.status = 'pending'
               ) AS pendingOauthStateCount,
               (
                 SELECT COUNT(*)
                 FROM channel_secret_versions sv
                 WHERE sv.organization_id = c.organization_id
                   AND sv.channel_id = c.channel_id
                   AND sv.ciphertext IS NOT NULL
                   AND sv.kdf_salt IS NOT NULL
                   AND sv.iv IS NOT NULL
                   AND sv.destroyed_at IS NULL
                   AND (
                     (
                       sv.subject_type = 'distribution_connection'
                       AND sv.subject_id = c.id
                       AND sv.purpose = 'oauth_token_bundle'
                     )
                     OR (
                       sv.subject_type = 'distribution_destination'
                       AND sv.purpose = 'rtmp_stream_key'
                       AND EXISTS (
                         SELECT 1
                         FROM channel_distribution_destinations d
                         WHERE d.id = sv.subject_id
                           AND d.organization_id = c.organization_id
                           AND d.channel_id = c.channel_id
                           AND d.connection_id = c.id
                       )
                     )
                     OR (
                       sv.subject_type = 'oauth_state'
                       AND sv.purpose = 'pkce_verifier'
                       AND EXISTS (
                         SELECT 1
                         FROM channel_oauth_states os
                         WHERE os.id = sv.subject_id
                           AND os.organization_id = c.organization_id
                           AND os.channel_id = c.channel_id
                           AND os.connection_id = c.id
                       )
                     )
                   )
               ) AS activeSecretVersionCount,
               (
                 SELECT COUNT(*)
                 FROM media_distribution_plans p
                 JOIN media_distribution_plan_versions pv
                   ON pv.plan_id = p.id
                  AND pv.organization_id = p.organization_id
                  AND pv.channel_id = p.channel_id
                  AND pv.revision_number = p.current_version_number
                 WHERE p.organization_id = c.organization_id
                   AND p.channel_id = c.channel_id
                   AND p.automatic_dispatch = 0
                   AND p.status IN (
                     'draft', 'pending_review', 'approved',
                     'awaiting_final_confirmation', 'confirmed',
                     'scheduled', 'ready_for_dispatch'
                   )
                   AND EXISTS (
                     SELECT 1
                     FROM media_distribution_plan_version_destinations pvd
                     JOIN channel_distribution_destinations d
                       ON d.id = pvd.destination_id
                      AND d.organization_id = pvd.organization_id
                      AND d.channel_id = pvd.channel_id
                     WHERE pvd.plan_version_id = pv.id
                       AND pvd.organization_id = p.organization_id
                       AND pvd.channel_id = p.channel_id
                       AND d.connection_id = c.id
                   )
               ) AS affectedPlanCount
        FROM channel_distribution_connections c
        WHERE c.id = ? AND c.organization_id = 'org_tngo' AND c.channel_id = ?
        LIMIT 1
      `,
      )
      .bind(connectionId, auth.channel.id)
      .first<ConnectionRow>();

    if (!connection) {
      return apiError("CONNECTION_NOT_FOUND", "The distribution connection was not found.", 404);
    }
    if (connection.status === "revoked" || connection.version !== expectedVersion) {
      throw new BrandStudioInputError(
        "CONNECTION_REVOCATION_CONFLICT",
        "This connection changed or was already revoked. Refresh and try again.",
        409,
      );
    }

    const now = new Date().toISOString();
    const nextVersion = expectedVersion + 1;
    const auditId = `channel_audit_${crypto.randomUUID()}`;
    const auditPayload = JSON.stringify({
      connectionId: connection.id,
      provider: connection.provider,
      authMode: connection.authMode,
      fromStatus: connection.status,
      toStatus: "revoked",
      reason,
      version: nextVersion,
      preflightObservation: {
        observedAt: now,
        destinationCount: Number(connection.destinationCount),
        pendingOauthStateCount: Number(connection.pendingOauthStateCount),
        activeSecretVersionCount: Number(connection.activeSecretVersionCount),
        affectedPlanCount: Number(connection.affectedPlanCount),
      },
      automaticDispatch: false,
    });
    const auditPayloadSha256 = await sha256Hex(auditPayload);

    const auditGuard = `
      EXISTS (
        SELECT 1
        FROM channel_audit_events
        WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
          AND action = 'distribution_connection.revoked'
          AND entity_type = 'channel_distribution_connection'
          AND entity_id = ?
      )
    `;
    const results = await db.batch([
      db
        .prepare(
          `
          INSERT INTO channel_audit_events
            (id, organization_id, channel_id, actor_email, actor_role, action,
             entity_type, entity_id, request_id, payload_json, payload_sha256,
             occurred_at, created_at)
          SELECT ?, 'org_tngo', ?, ?, ?, 'distribution_connection.revoked',
                 'channel_distribution_connection', ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1
            FROM channel_distribution_connections
            WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
              AND status <> 'revoked' AND version = ?
          )
        `,
        )
        .bind(
          auditId,
          auth.channel.id,
          auth.principal.actor,
          auth.channel.role,
          connection.id,
          requestId(request),
          auditPayload,
          auditPayloadSha256,
          now,
          now,
          connection.id,
          auth.channel.id,
          expectedVersion,
        ),
      db
        .prepare(
          `
          UPDATE channel_distribution_connections
          SET status = 'revoked', current_secret_ref = NULL,
              external_account_ref = NULL, token_expires_at = NULL,
              scopes_json = '[]', capabilities_json = '[]',
              updated_by = ?, revoked_by = ?, revoked_at = ?,
              revocation_reason = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status <> 'revoked' AND version = ? AND ${auditGuard}
        `,
        )
        .bind(
          auth.principal.actor,
          auth.principal.actor,
          now,
          reason,
          now,
          connection.id,
          auth.channel.id,
          expectedVersion,
          auditId,
          auth.channel.id,
          connection.id,
        ),
      db
        .prepare(
          `
          UPDATE media_distribution_plans
          SET status = CASE
                WHEN status IN ('draft', 'pending_review') THEN 'cancelled'
                ELSE 'revoked'
              END,
              cancelled_by = CASE
                WHEN status IN ('draft', 'pending_review') THEN ?
                ELSE cancelled_by
              END,
              cancelled_at = CASE
                WHEN status IN ('draft', 'pending_review') THEN ?
                ELSE cancelled_at
              END,
              cancellation_reason = CASE
                WHEN status IN ('draft', 'pending_review')
                THEN 'Distribution connection revoked: ' || ?
                ELSE cancellation_reason
              END,
              revoked_by = CASE
                WHEN status NOT IN ('draft', 'pending_review') THEN ?
                ELSE revoked_by
              END,
              revoked_at = CASE
                WHEN status NOT IN ('draft', 'pending_review') THEN ?
                ELSE revoked_at
              END,
              revocation_reason = CASE
                WHEN status NOT IN ('draft', 'pending_review')
                THEN 'Distribution connection revoked: ' || ?
                ELSE revocation_reason
              END,
              updated_by = ?, version = version + 1, updated_at = ?
          WHERE organization_id = 'org_tngo' AND channel_id = ?
            AND automatic_dispatch = 0
            AND status IN (
              'draft', 'pending_review', 'approved',
              'awaiting_final_confirmation', 'confirmed',
              'scheduled', 'ready_for_dispatch'
            )
            AND EXISTS (
              SELECT 1
              FROM media_distribution_plan_versions pv
              JOIN media_distribution_plan_version_destinations pvd
                ON pvd.plan_version_id = pv.id
               AND pvd.organization_id = pv.organization_id
               AND pvd.channel_id = pv.channel_id
              JOIN channel_distribution_destinations d
                ON d.id = pvd.destination_id
               AND d.organization_id = pvd.organization_id
               AND d.channel_id = pvd.channel_id
              WHERE pv.plan_id = media_distribution_plans.id
                AND pv.organization_id = media_distribution_plans.organization_id
                AND pv.channel_id = media_distribution_plans.channel_id
                AND pv.revision_number = media_distribution_plans.current_version_number
                AND d.connection_id = ?
            )
            AND ${auditGuard}
        `,
        )
        .bind(
          auth.principal.actor,
          now,
          reason,
          auth.principal.actor,
          now,
          reason,
          auth.principal.actor,
          now,
          auth.channel.id,
          connection.id,
          auditId,
          auth.channel.id,
          connection.id,
        ),
      db
        .prepare(
          `
          UPDATE channel_distribution_destinations
          SET status = 'revoked', secret_ref = NULL, capabilities_json = '[]',
              updated_by = ?, version = version + 1, updated_at = ?
          WHERE organization_id = 'org_tngo' AND channel_id = ?
            AND connection_id = ? AND ${auditGuard}
        `,
        )
        .bind(
          auth.principal.actor,
          now,
          auth.channel.id,
          connection.id,
          auditId,
          auth.channel.id,
          connection.id,
        ),
      db
        .prepare(
          `
          UPDATE channel_oauth_states
          SET status = 'revoked'
          WHERE organization_id = 'org_tngo' AND channel_id = ?
            AND connection_id = ? AND status = 'pending' AND ${auditGuard}
        `,
        )
        .bind(auth.channel.id, connection.id, auditId, auth.channel.id, connection.id),
      db
        .prepare(
          `
          UPDATE channel_secret_versions
          SET ciphertext = NULL, kdf_salt = NULL, iv = NULL,
              destroyed_by = ?, destroyed_at = ?, destruction_reason = ?
          WHERE organization_id = 'org_tngo' AND channel_id = ?
            AND ciphertext IS NOT NULL AND kdf_salt IS NOT NULL AND iv IS NOT NULL
            AND destroyed_at IS NULL AND ${auditGuard}
            AND (
              (
                subject_type = 'distribution_connection'
                AND subject_id = ?
                AND purpose = 'oauth_token_bundle'
              )
              OR (
                subject_type = 'distribution_destination'
                AND purpose = 'rtmp_stream_key'
                AND EXISTS (
                  SELECT 1
                  FROM channel_distribution_destinations d
                  WHERE d.id = channel_secret_versions.subject_id
                    AND d.organization_id = 'org_tngo'
                    AND d.channel_id = ?
                    AND d.connection_id = ?
                )
              )
              OR (
                subject_type = 'oauth_state'
                AND purpose = 'pkce_verifier'
                AND EXISTS (
                  SELECT 1
                  FROM channel_oauth_states os
                  WHERE os.id = channel_secret_versions.subject_id
                    AND os.organization_id = 'org_tngo'
                    AND os.channel_id = ?
                    AND os.connection_id = ?
                )
              )
            )
        `,
        )
        .bind(
          auth.principal.actor,
          now,
          reason,
          auth.channel.id,
          auditId,
          auth.channel.id,
          connection.id,
          connection.id,
          auth.channel.id,
          connection.id,
          auth.channel.id,
          connection.id,
        ),
    ]);

    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "CONNECTION_REVOCATION_CONFLICT",
        "This connection changed. Refresh and try again.",
        409,
      );
    }

    return Response.json(
      {
        connection: { id: connection.id, status: "revoked", version: nextVersion },
        plans: { invalidated: Number(results[2]?.meta.changes ?? 0) },
        destinations: { revoked: Number(results[3]?.meta.changes ?? 0) },
        credentials: { destroyedVersions: Number(results[5]?.meta.changes ?? 0) },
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
      logError("studio.connections.patch", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
