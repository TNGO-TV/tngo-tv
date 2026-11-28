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

type RouteContext = { params: Promise<{ membershipId: string }> };
type MembershipAction = "suspend" | "resume" | "revoke";

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const { membershipId } = await context.params;
    const payload = await readBoundedJson<{
      action?: string;
      expectedVersion?: number;
      reason?: string;
    }>(request, 6 * 1024);
    const action = payload.action as MembershipAction;
    if (!new Set<MembershipAction>(["suspend", "resume", "revoke"]).has(action)) {
      throw new BrandStudioInputError(
        "MEMBERSHIP_ACTION_INVALID",
        "Choose suspend, resume or revoke.",
      );
    }
    const expectedVersion = Number(payload.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "MEMBERSHIP_VERSION_REQUIRED",
        "Refresh the membership before changing it.",
      );
    }
    const reason = typeof payload.reason === "string" ? payload.reason.trim().slice(0, 500) : "";
    if (action === "revoke" && reason.length < 3) {
      throw new BrandStudioInputError(
        "REVOCATION_REASON_REQUIRED",
        "Enter a short reason for permanent revocation.",
      );
    }

    const db = getD1();
    const membership = await db
      .prepare(
        `
      SELECT cm.id, cm.channel_id AS channelId, cm.user_email AS userEmail,
             cm.role, cm.status, cm.version, c.slug AS channelSlug, c.name AS channelName,
             workspace.status AS workspaceStatus
      FROM channel_memberships cm
      JOIN channels c ON c.id = cm.channel_id AND c.organization_id = cm.organization_id
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = c.id
       AND workspace.organization_id = c.organization_id
      WHERE cm.id = ? AND cm.organization_id = ?
      LIMIT 1
    `,
      )
      .bind(membershipId, auth.organizationId)
      .first<{
        id: string;
        channelId: string;
        userEmail: string;
        role: string;
        status: string;
        version: number;
        channelSlug: string;
        channelName: string;
        workspaceStatus: string;
      }>();
    if (!membership) {
      return apiError("MEMBERSHIP_NOT_FOUND", "The channel membership was not found.", 404);
    }
    if (membership.version !== expectedVersion) {
      throw new BrandStudioInputError(
        "MEMBERSHIP_VERSION_CONFLICT",
        "This membership changed. Refresh and try again.",
        409,
      );
    }
    if (action === "suspend" && membership.status !== "active") {
      throw new BrandStudioInputError(
        "MEMBERSHIP_NOT_ACTIVE",
        "Only an active membership may be suspended.",
        409,
      );
    }
    if (action === "resume" && membership.status !== "suspended") {
      throw new BrandStudioInputError(
        "MEMBERSHIP_NOT_SUSPENDED",
        "Only a suspended membership may be resumed.",
        409,
      );
    }
    if (action === "resume" && membership.workspaceStatus !== "active") {
      throw new BrandStudioInputError(
        "CHANNEL_WORKSPACE_SUSPENDED",
        "Reactivate the Channel Studio workspace before resuming this membership.",
        409,
      );
    }
    if (action === "revoke" && !new Set(["active", "suspended"]).has(membership.status)) {
      throw new BrandStudioInputError(
        "MEMBERSHIP_NOT_REVOCABLE",
        "Only an active or suspended membership may be revoked.",
        409,
      );
    }

    const now = new Date().toISOString();
    const nextVersion = expectedVersion + 1;
    const nextStatus =
      action === "suspend" ? "suspended" : action === "resume" ? "active" : "revoked";
    const auditPayload = JSON.stringify({
      membershipId,
      channelId: membership.channelId,
      userEmail: membership.userEmail,
      role: membership.role,
      fromStatus: membership.status,
      toStatus: nextStatus,
      reason: action === "revoke" ? reason : undefined,
      version: nextVersion,
    });
    const auditPayloadSha256 = await sha256Hex(auditPayload);
    const update =
      action === "suspend"
        ? db
            .prepare(
              `
          UPDATE channel_memberships
          SET status = 'suspended', suspended_by = ?, suspended_at = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ? AND channel_id = ?
            AND status = 'active' AND version = ?
        `,
            )
            .bind(
              auth.actor,
              now,
              now,
              membershipId,
              auth.organizationId,
              membership.channelId,
              expectedVersion,
            )
        : action === "resume"
          ? db
              .prepare(
                `
            UPDATE channel_memberships
            SET status = 'active', suspended_by = NULL, suspended_at = NULL,
                version = version + 1, updated_at = ?
            WHERE id = ? AND organization_id = ? AND channel_id = ?
              AND status = 'suspended' AND version = ?
          `,
              )
              .bind(now, membershipId, auth.organizationId, membership.channelId, expectedVersion)
          : db
              .prepare(
                `
          UPDATE channel_memberships
          SET status = 'revoked', revoked_by = ?, revoked_at = ?, revocation_reason = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ? AND channel_id = ?
            AND status IN ('active', 'suspended') AND version = ?
        `,
              )
              .bind(
                auth.actor,
                now,
                reason,
                now,
                membershipId,
                auth.organizationId,
                membership.channelId,
                expectedVersion,
              );

    const results = await db.batch([
      update,
      db
        .prepare(
          `
        INSERT INTO channel_audit_events
          (id, organization_id, channel_id, actor_email, actor_role, action,
           entity_type, entity_id, request_id, payload_json, payload_sha256,
           occurred_at, created_at)
        SELECT ?, ?, ?, ?, 'owner', ?, 'channel_membership', ?, ?, ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM channel_memberships
          WHERE id = ? AND organization_id = ? AND channel_id = ?
            AND status = ? AND version = ?
        )
      `,
        )
        .bind(
          `channel_audit_${crypto.randomUUID()}`,
          auth.organizationId,
          membership.channelId,
          auth.actor,
          action === "suspend"
            ? "brand_access.membership_suspended"
            : action === "resume"
              ? "brand_access.membership_resumed"
              : "brand_access.membership_revoked",
          membershipId,
          requestId(request),
          auditPayload,
          auditPayloadSha256,
          now,
          now,
          membershipId,
          auth.organizationId,
          membership.channelId,
          nextStatus,
          nextVersion,
        ),
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "MEMBERSHIP_VERSION_CONFLICT",
        "This membership changed. Refresh and try again.",
        409,
      );
    }
    return Response.json(
      { membership: { id: membershipId, status: nextStatus, version: nextVersion } },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.brand-access.memberships-patch", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
