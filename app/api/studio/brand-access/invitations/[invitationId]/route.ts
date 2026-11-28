import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../lib/server/request";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
} from "../../../../../../lib/server/brand-studio";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ invitationId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const { invitationId } = await context.params;
    const payload = await readBoundedJson<{ action?: string; expectedVersion?: number }>(
      request,
      4 * 1024,
    );
    if (payload.action !== "revoke") {
      throw new BrandStudioInputError(
        "INVITATION_ACTION_INVALID",
        "Only pending-invitation revocation is supported.",
      );
    }
    const expectedVersion = Number(payload.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "INVITATION_VERSION_REQUIRED",
        "Refresh the invitation before revoking it.",
      );
    }

    const db = getD1();
    const invitation = await db
      .prepare(
        `
        SELECT ci.id, ci.channel_id AS channelId, ci.invited_email AS invitedEmail,
               ci.role, ci.status, ci.version, c.slug AS channelSlug,
               c.name AS channelName
        FROM channel_invitations ci
        JOIN channels c
          ON c.id = ci.channel_id AND c.organization_id = ci.organization_id
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = c.id
         AND workspace.organization_id = c.organization_id
        WHERE ci.id = ? AND ci.organization_id = ?
        LIMIT 1
      `,
      )
      .bind(invitationId, auth.organizationId)
      .first<{
        id: string;
        channelId: string;
        invitedEmail: string;
        role: string;
        status: string;
        version: number;
        channelSlug: string;
        channelName: string;
      }>();
    if (!invitation) {
      return apiError("INVITATION_NOT_FOUND", "The channel invitation was not found.", 404);
    }
    if (invitation.status !== "pending") {
      throw new BrandStudioInputError(
        "INVITATION_NOT_PENDING",
        "Only a pending invitation may be revoked.",
        409,
      );
    }
    if (invitation.version !== expectedVersion) {
      throw new BrandStudioInputError(
        "INVITATION_VERSION_CONFLICT",
        "This invitation changed. Refresh and try again.",
        409,
      );
    }

    const now = new Date().toISOString();
    const nextVersion = expectedVersion + 1;
    const auditPayload = JSON.stringify({
      invitationId,
      channelId: invitation.channelId,
      invitedEmail: invitation.invitedEmail,
      role: invitation.role,
      fromStatus: invitation.status,
      toStatus: "revoked",
      version: nextVersion,
    });
    const auditPayloadSha256 = await sha256Hex(auditPayload);
    const results = await db.batch([
      db
        .prepare(
          `
          UPDATE channel_invitations
          SET status = 'revoked', revoked_by = ?, revoked_at = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ? AND channel_id = ?
            AND status = 'pending' AND version = ?
        `,
        )
        .bind(
          auth.actor,
          now,
          now,
          invitationId,
          auth.organizationId,
          invitation.channelId,
          expectedVersion,
        ),
      db
        .prepare(
          `
          INSERT INTO channel_audit_events
            (id, organization_id, channel_id, actor_email, actor_role,
             action, entity_type, entity_id, request_id,
             payload_json, payload_sha256, occurred_at, created_at)
          SELECT ?, ?, ?, ?, 'owner', 'brand_access.invitation_revoked',
                 'channel_invitation', ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM channel_invitations
            WHERE id = ? AND organization_id = ? AND channel_id = ?
              AND status = 'revoked' AND version = ? AND revoked_by = ?
          )
        `,
        )
        .bind(
          `channel_audit_${crypto.randomUUID()}`,
          auth.organizationId,
          invitation.channelId,
          auth.actor,
          invitationId,
          requestId(request),
          auditPayload,
          auditPayloadSha256,
          now,
          now,
          invitationId,
          auth.organizationId,
          invitation.channelId,
          nextVersion,
          auth.actor,
        ),
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "INVITATION_VERSION_CONFLICT",
        "This invitation changed. Refresh and try again.",
        409,
      );
    }

    return Response.json(
      { invitation: { id: invitationId, status: "revoked", version: nextVersion } },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.brand-access.invitations-patch", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
