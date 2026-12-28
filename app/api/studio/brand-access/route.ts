import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { requestId } from "../../../../lib/server/request";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
} from "../../../../lib/server/brand-studio";
import { requireInvitationOwner as requireStudioOwner } from "../../../../lib/server/invitations-auth";
import { wroteRow } from "../../../../lib/server/d1-changes";

const invitationRoles = new Set(["brand_admin", "brand_editor", "brand_viewer"]);

type InvitationRole = "brand_admin" | "brand_editor" | "brand_viewer";

type InviteRequest = {
  channelId?: string;
  email?: string;
  accountUserId?: string;
  evidenceReference?: string;
  role?: string;
  expiresInDays?: number;
};

function randomInvitationToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function acceptancePath(rawToken: string) {
  return `/channel-access#invite=${encodeURIComponent(rawToken)}`;
}

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const now = new Date().toISOString();
  const [channels, invitations, memberships] = await Promise.all([
    db
      .prepare(
        `
        SELECT c.id, c.slug, c.name, c.channel_type AS channelType
        FROM channels c
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = c.id
         AND workspace.organization_id = c.organization_id
         AND workspace.status = 'active'
        WHERE c.organization_id = ?
        ORDER BY c.name ASC
      `,
      )
      .bind(auth.organizationId)
      .all(),
    db
      .prepare(
        `
        SELECT ci.id, ci.channel_id AS channelId, c.slug AS channelSlug,
               c.name AS channelName,
               ci.role,
               CASE WHEN ci.status = 'pending' AND ci.expires_at <= ?
                    THEN 'expired' ELSE ci.status END AS status,
               ci.expires_at AS expiresAt,
               ci.accepted_at AS acceptedAt,
               ci.revoked_at AS revokedAt,
               ci.version, ci.created_at AS createdAt, ci.updated_at AS updatedAt
        FROM channel_invitations ci
        JOIN channels c
          ON c.id = ci.channel_id AND c.organization_id = ci.organization_id
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = c.id
         AND workspace.organization_id = c.organization_id
        WHERE ci.organization_id = ?
        ORDER BY ci.created_at DESC
        LIMIT 200
      `,
      )
      .bind(now, auth.organizationId)
      .all(),
    db
      .prepare(
        `
        SELECT cm.id, cm.channel_id AS channelId, c.slug AS channelSlug,
               c.name AS channelName, cm.account_user_id AS accountUserId,
               cm.role, cm.status, cm.invitation_id AS invitationId,
               cm.invited_at AS invitedAt,
               cm.activated_at AS activatedAt,
               cm.suspended_at AS suspendedAt,
               cm.revoked_at AS revokedAt,
               cm.revocation_reason AS revocationReason,
               cm.version, cm.created_at AS createdAt, cm.updated_at AS updatedAt
        FROM channel_memberships cm
        JOIN channels c
          ON c.id = cm.channel_id AND c.organization_id = cm.organization_id
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = c.id
         AND workspace.organization_id = c.organization_id
        WHERE cm.organization_id = ?
        ORDER BY CASE cm.status WHEN 'active' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END,
                 c.name ASC, cm.id ASC
        LIMIT 200
      `,
      )
      .bind(auth.organizationId)
      .all(),
  ]);

  return Response.json(
    {
      channels: channels.results,
      invitations: invitations.results,
      memberships: memberships.results,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<InviteRequest>(request, 8 * 1024);
    const channelId = typeof payload.channelId === "string" ? payload.channelId.trim() : "";
    const invitedEmail = "";
    const intendedAccount = typeof payload.accountUserId === "string" ? payload.accountUserId : "";
    const evidenceReference =
      typeof payload.evidenceReference === "string" ? payload.evidenceReference.trim() : "";
    const role = typeof payload.role === "string" ? payload.role.trim() : "";
    const expiresInDays = payload.expiresInDays === undefined ? 7 : Number(payload.expiresInDays);

    if (
      !/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(intendedAccount) ||
      !/^[A-Za-z0-9:_./-]{3,200}$/.test(evidenceReference)
    ) {
      throw new BrandStudioInputError(
        "INVITATION_BINDING_REQUIRED",
        "Provide the verified Trigger account and an owner review reference.",
      );
    }
    if (!invitationRoles.has(role)) {
      throw new BrandStudioInputError(
        "INVITATION_ROLE_INVALID",
        "Choose an approved channel role.",
      );
    }
    if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 7) {
      throw new BrandStudioInputError(
        "INVITATION_EXPIRY_INVALID",
        "Invitations may remain valid for one to seven days.",
      );
    }

    if (!channelId) {
      throw new BrandStudioInputError(
        "CHANNEL_REQUIRED",
        "Choose an active Channel Studio workspace.",
      );
    }

    const db = getD1();
    const channel = await db
      .prepare(
        `
        SELECT c.id, c.slug, c.name
        FROM channels c
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = c.id
         AND workspace.organization_id = c.organization_id
         AND workspace.status = 'active'
        WHERE c.id = ? AND c.organization_id = ?
        LIMIT 1
      `,
      )
      .bind(channelId, auth.organizationId)
      .first<{ id: string; slug: string; name: string }>();
    if (!channel) {
      throw new BrandStudioInputError(
        "CHANNEL_WORKSPACE_UNAVAILABLE",
        "That Channel Studio workspace is not active.",
        409,
      );
    }

    const existingMembership = await db
      .prepare(
        `
        SELECT status
        FROM channel_memberships
        WHERE organization_id = ? AND channel_id = ? AND account_user_id = ?
          AND status IN ('invited', 'active', 'suspended')
        LIMIT 1
      `,
      )
      .bind(auth.organizationId, channel.id, intendedAccount)
      .first<{ status: string }>();
    if (existingMembership) {
      throw new BrandStudioInputError(
        "CHANNEL_MEMBERSHIP_EXISTS",
        "This account already has an open membership for the selected channel.",
        409,
      );
    }

    const rawToken = randomInvitationToken();
    const tokenSha256 = await sha256Hex(rawToken);
    const invitationId = `channel_invitation_${crypto.randomUUID()}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = now.toISOString();
    const auditPayload = JSON.stringify({
      invitationId,
      intendedAccount,
      evidenceReference,
      channelId: channel.id,
      role,
      expiresAt,
    });
    const auditPayloadSha256 = await sha256Hex(auditPayload);
    const auditId = `channel_audit_${crypto.randomUUID()}`;

    let results;
    try {
      results = await db.batch([
        db
          .prepare(
            `
            UPDATE channel_invitations
            SET status = 'expired', version = version + 1, updated_at = ?
            WHERE organization_id = ? AND channel_id = ?
              AND status = 'pending' AND expires_at <= ?
          `,
          )
          .bind(nowIso, auth.organizationId, channel.id, nowIso),
        db
          .prepare(
            `
            UPDATE channel_invitations
            SET status = 'revoked', revoked_by = ?, revoked_at = ?,
                version = version + 1, updated_at = ?
            WHERE organization_id = ? AND channel_id = ?
              AND status = 'pending'
              AND id IN (
                SELECT record_id FROM account_identity_bindings
                WHERE table_name = 'channel_invitations' AND account_user_id = ?
              )
          `,
          )
          .bind(auth.actor, nowIso, nowIso, auth.organizationId, channel.id, intendedAccount),
        db
          .prepare(
            `
            INSERT INTO channel_invitations
              (id, organization_id, channel_id, invited_email, role,
               token_sha256, status, expires_at, invited_by,
               accepted_by, accepted_at, revoked_by, revoked_at,
               version, created_at, updated_at)
            -- Acceptance can win after the preliminary membership read. A null
            -- primary key aborts this entire replacement batch in that case.
            VALUES (CASE WHEN NOT EXISTS (
              SELECT 1 FROM channel_memberships
              WHERE organization_id=? AND channel_id=? AND account_user_id=?
                AND status IN ('invited','active','suspended')
            ) THEN ? END, ?, ?, ?, ?, ?, 'pending', ?, ?, NULL, NULL, NULL, NULL, 1, ?, ?)
          `,
          )
          .bind(
            auth.organizationId,
            channel.id,
            intendedAccount,
            invitationId,
            auth.organizationId,
            channel.id,
            invitedEmail,
            role,
            tokenSha256,
            expiresAt,
            auth.actor,
            nowIso,
            nowIso,
          ),
        db
          .prepare(
            `
            INSERT INTO channel_audit_events
              (id, organization_id, channel_id, actor_email, actor_role,
               action, entity_type, entity_id, request_id,
               payload_json, payload_sha256, occurred_at, created_at,
               actor_account_user_id)
            SELECT ?, ?, ?, ?, 'owner', 'brand_access.invitation_created',
                   'channel_invitation', ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (
              SELECT 1 FROM channel_invitations
              WHERE id = ? AND organization_id = ? AND channel_id = ?
                AND token_sha256 = ? AND status = 'pending'
            )
          `,
          )
          .bind(
            auditId,
            auth.organizationId,
            channel.id,
            auth.actor,
            invitationId,
            requestId(request),
            auditPayload,
            auditPayloadSha256,
            nowIso,
            nowIso,
            auth.actor,
            invitationId,
            auth.organizationId,
            channel.id,
            tokenSha256,
          ),
        db
          .prepare(
            "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) VALUES('channel_invitations',?,?,?)",
          )
          .bind(invitationId, intendedAccount, evidenceReference),
      ]);
    } catch {
      throw new BrandStudioInputError(
        "INVITATION_CONFLICT",
        "An active invitation or membership already exists for this account and channel.",
        409,
      );
    }

    if (!wroteRow(results[2]) || !wroteRow(results[3]) || !wroteRow(results[4])) {
      throw new BrandStudioInputError(
        "INVITATION_NOT_CREATED",
        "The invitation could not be recorded atomically.",
        409,
      );
    }

    return Response.json(
      {
        invitation: {
          id: invitationId,
          channelId: channel.id,
          channelSlug: channel.slug,
          channelName: channel.name,
          role: role as InvitationRole,
          status: "pending",
          expiresAt,
          version: 1,
          createdAt: nowIso,
        },
        acceptancePath: acceptancePath(rawToken),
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
      logError("studio.brand-access.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
