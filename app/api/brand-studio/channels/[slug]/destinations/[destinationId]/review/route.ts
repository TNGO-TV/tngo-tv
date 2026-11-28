import { logError } from "../../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ slug: string; destinationId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { slug, destinationId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<{ version?: number }>(request);
    const expectedVersion = Number(payload.version);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "DESTINATION_VERSION_REQUIRED",
        "Refresh this destination before reviewing it.",
        409,
      );
    }

    const db = getD1();
    const destination = await db
      .prepare(
        `
        SELECT d.id, d.status, d.version, d.connection_id AS connectionId,
               d.external_destination_ref AS externalDestinationRef,
               c.provider, c.auth_mode AS authMode, c.status AS connectionStatus,
               c.external_account_ref AS externalAccountRef
        FROM channel_distribution_destinations d
        JOIN channel_distribution_connections c
          ON c.id = d.connection_id
         AND c.organization_id = d.organization_id
         AND c.channel_id = d.channel_id
        WHERE d.id = ? AND d.organization_id = 'org_tngo' AND d.channel_id = ?
        LIMIT 1
      `,
      )
      .bind(destinationId, auth.channel.id)
      .first<{
        id: string;
        status: string;
        version: number;
        connectionId: string;
        externalDestinationRef: string;
        provider: string;
        authMode: string;
        connectionStatus: string;
        externalAccountRef: string | null;
      }>();

    if (
      !destination ||
      destination.status !== "pending_review" ||
      destination.version !== expectedVersion ||
      destination.connectionStatus !== "connected" ||
      destination.authMode !== "oauth" ||
      !destination.externalAccountRef ||
      destination.externalDestinationRef !== destination.externalAccountRef
    ) {
      throw new BrandStudioInputError(
        "DESTINATION_REVIEW_CONFLICT",
        "This connected account changed or is not awaiting owner review.",
        409,
      );
    }

    const now = new Date().toISOString();
    const reviewAudit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "owner",
      channelId: auth.channel.id,
      action: "distribution_destination.owner_identity_approved",
      entityType: "channel_distribution_destination",
      entityId: destination.id,
      request,
      payload: {
        provider: destination.provider,
        connectionId: destination.connectionId,
        externalAccountRef: destination.externalAccountRef,
        automaticDispatch: false,
      },
      guard: {
        clause:
          "EXISTS (SELECT 1 FROM channel_distribution_destinations WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ? AND status = 'ready' AND version = ?)",
        binds: [destination.id, auth.channel.id, expectedVersion + 1],
      },
    });
    const results = await db.batch([
      db
        .prepare(
          `
          UPDATE channel_distribution_destinations
          SET status = 'ready', last_verified_at = ?, updated_by = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'pending_review' AND version = ?
        `,
        )
        .bind(now, auth.principal.actor, now, destination.id, auth.channel.id, expectedVersion),
      db
        .prepare(
          `
          UPDATE channel_distribution_connections
          SET last_verified_at = ?, updated_by = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'connected' AND auth_mode = 'oauth'
            AND EXISTS (
              SELECT 1 FROM channel_distribution_destinations
              WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
                AND connection_id = channel_distribution_connections.id
                AND status = 'ready' AND version = ?
            )
        `,
        )
        .bind(
          now,
          auth.principal.actor,
          now,
          destination.connectionId,
          auth.channel.id,
          destination.id,
          auth.channel.id,
          expectedVersion + 1,
        ),
      reviewAudit,
    ]);

    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1 ||
      Number(results[2]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "DESTINATION_REVIEW_CONFLICT",
        "This connected account changed. Refresh before reviewing it.",
        409,
      );
    }

    return Response.json(
      {
        destination: {
          id: destination.id,
          status: "ready",
          version: expectedVersion + 1,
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
      logError("studio.destinations.review-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
