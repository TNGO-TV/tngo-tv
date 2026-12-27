import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import { sha256Hex } from "../../../../../lib/server/crypto";
import {
  actorUserId,
  apiError,
  requestId,
  requireSameOrigin,
} from "../../../../../lib/server/request";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
} from "../../../../../lib/server/brand-studio";
import { wroteRow } from "../../../../../lib/server/d1-changes";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const accountUserId = actorUserId();
  const actor = accountUserId;
  if (!accountUserId) {
    return apiError(
      "INVITATION_AUTHENTICATION_REQUIRED",
      "Sign in with the verified intended account.",
      401,
    );
  }

  try {
    const payload = await readBoundedJson<{ token?: string }>(request, 4 * 1024);
    const rawToken = typeof payload.token === "string" ? payload.token.trim() : "";
    if (!tokenPattern.test(rawToken)) {
      throw new BrandStudioInputError(
        "INVITATION_TOKEN_INVALID",
        "This invitation link is invalid or incomplete.",
      );
    }
    const tokenSha256 = await sha256Hex(rawToken);
    const now = new Date().toISOString();
    const db = getD1();
    const invitation = await db
      .prepare(
        `
      SELECT ci.id, ci.organization_id AS organizationId,
             ci.channel_id AS channelId, ci.invited_email AS invitedEmail,
             ci.role, ci.status, ci.expires_at AS expiresAt,
             ci.invited_by AS invitedBy, ci.created_at AS invitedAt,
             c.slug AS channelSlug, c.name AS channelName
      FROM channel_invitations ci
      JOIN channels c ON c.id = ci.channel_id AND c.organization_id = ci.organization_id
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = c.id
       AND workspace.organization_id = c.organization_id
       AND workspace.status = 'active'
      WHERE ci.organization_id = 'org_tngo' AND ci.token_sha256 = ?
        AND ci.status = 'pending'
      LIMIT 1
    `,
      )
      .bind(tokenSha256)
      .first<{
        id: string;
        organizationId: string;
        channelId: string;
        invitedEmail: string;
        role: "brand_admin" | "brand_editor" | "brand_viewer";
        status: string;
        expiresAt: string;
        invitedBy: string;
        invitedAt: string;
        channelSlug: string;
        channelName: string;
      }>();
    if (!invitation) {
      return apiError(
        "INVITATION_NOT_AVAILABLE",
        "This invitation is invalid, expired, revoked or already used.",
        404,
      );
    }
    const binding = await db
      .prepare(
        "SELECT account_user_id FROM account_identity_bindings WHERE table_name='channel_invitations' AND record_id=? AND evidence_reference<>''",
      )
      .bind(invitation.id)
      .first<{ account_user_id: string }>();
    if (!binding || binding.account_user_id !== accountUserId) {
      return apiError(
        "INVITATION_RECIPIENT_MISMATCH",
        "This invitation requires the verified intended account.",
        403,
      );
    }
    if (invitation.expiresAt <= now) {
      return apiError(
        "INVITATION_EXPIRED",
        "This invitation has expired. Ask the TNGO owner for a new invitation.",
        410,
      );
    }

    const membershipId = `channel_membership_${crypto.randomUUID()}`;
    const auditPayload = JSON.stringify({
      invitationId: invitation.id,
      membershipId,
      channelId: invitation.channelId,
      accountUserId,
      role: invitation.role,
      fromStatus: "pending",
      toStatus: "active",
    });
    const auditPayloadSha256 = await sha256Hex(auditPayload);

    let results;
    try {
      results = await db.batch([
        db
          .prepare(
            `
          UPDATE channel_invitations
          SET status = 'accepted', accepted_by = ?, accepted_at = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND invited_email = ? AND token_sha256 = ?
            AND status = 'pending' AND expires_at > ?
        `,
          )
          .bind(
            invitation.invitedEmail,
            now,
            now,
            invitation.id,
            invitation.channelId,
            invitation.invitedEmail,
            tokenSha256,
            now,
          ),
        db
          .prepare(
            `
          INSERT INTO channel_memberships
            (id, organization_id, channel_id, user_email, account_user_id, role, status,
             invitation_id, invited_by, invited_at, activated_by, activated_at,
             suspended_by, suspended_at, revoked_by, revoked_at,
             revocation_reason, version, created_at, updated_at)
          SELECT ?, organization_id, channel_id, '', ?, role, 'active',
                 id, invited_by, created_at, ?, ?,
                 NULL, NULL, NULL, NULL, NULL, 1, ?, ?
          FROM channel_invitations
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND invited_email = ? AND token_sha256 = ?
            AND status = 'accepted' AND accepted_by = ? AND accepted_at = ?
        `,
          )
          .bind(
            membershipId,
            accountUserId,
            actor,
            now,
            now,
            now,
            invitation.id,
            invitation.channelId,
            invitation.invitedEmail,
            tokenSha256,
            invitation.invitedEmail,
            now,
          ),
        db
          .prepare(
            `
          INSERT INTO channel_audit_events
            (id, organization_id, channel_id, actor_email, actor_role, action,
             entity_type, entity_id, request_id, payload_json, payload_sha256,
             occurred_at, created_at)
          SELECT ?, organization_id, channel_id, ?, role,
                 'brand_access.invitation_accepted', 'channel_membership', ?, ?,
                 ?, ?, ?, ?
          FROM channel_invitations
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND invited_email = ? AND token_sha256 = ?
            AND status = 'accepted' AND accepted_by = ? AND accepted_at = ?
        `,
          )
          .bind(
            `channel_audit_${crypto.randomUUID()}`,
            actor,
            membershipId,
            requestId(request),
            auditPayload,
            auditPayloadSha256,
            now,
            now,
            invitation.id,
            invitation.channelId,
            invitation.invitedEmail,
            tokenSha256,
            invitation.invitedEmail,
            now,
          ),
        db
          .prepare(
            `
          UPDATE channel_invitations
          SET status = 'revoked', revoked_by = ?, revoked_at = ?,
              version = version + 1, updated_at = ?
          WHERE organization_id = 'org_tngo' AND channel_id = ?
            AND id <> ? AND status = 'pending'
            AND id IN (
              SELECT record_id FROM account_identity_bindings
              WHERE table_name = 'channel_invitations' AND account_user_id = ?
            )
        `,
          )
          .bind(actor, now, now, invitation.channelId, invitation.id, accountUserId),
      ]);
    } catch {
      return apiError(
        "INVITATION_ACCEPTANCE_CONFLICT",
        "This invitation or channel membership changed. Refresh before trying again.",
        409,
      );
    }

    if (!wroteRow(results[0]) || !wroteRow(results[1]) || !wroteRow(results[2])) {
      return apiError(
        "INVITATION_NOT_AVAILABLE",
        "This invitation is invalid, expired, revoked or already used.",
        409,
      );
    }

    return Response.json(
      {
        membership: {
          id: membershipId,
          channelId: invitation.channelId,
          channelSlug: invitation.channelSlug,
          channelName: invitation.channelName,
          role: invitation.role,
          status: "active",
        },
      },
      {
        status: 201,
        headers: {
          "cache-control": "private, no-store",
          "referrer-policy": "no-referrer",
        },
      },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.invitations.accept-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
