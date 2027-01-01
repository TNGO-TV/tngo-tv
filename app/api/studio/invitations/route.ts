import { wroteRow } from "../../../../lib/server/d1-changes";
import { logError } from "../../../../lib/server/log";
import { invitationEmail, invitationRole } from "../../../../lib/domain/invitations";
import { getD1 } from "../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../lib/server/invitations-auth";
import { revokeInvitationInvite, invitationRateLimit } from "../../../../lib/server/invitations";
import {
  brandStudioError,
  readBoundedJson,
  BrandStudioInputError,
} from "../../../../lib/server/brand-studio";
import { env } from "cloudflare:workers";
import { emailConfigured, type EmailEnvironment } from "../../../../lib/server/email/cloudflare";
import { queueInvitationResend } from "../../../../lib/server/invitation-delivery";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const db = getD1();
  const [invites, brands, waitlist] = await Promise.all([
    db
      .prepare(
        `SELECT b.id,d.revision,d.decision,d.expires_at AS membershipEnds,b.accepted_user_id AS accountUserId,b.role,CASE WHEN b.status='invited' AND b.expires_at<=? THEN 'expired' ELSE b.status END status,b.created_at createdAt,b.accepted_at acceptedAt,b.updated_at updatedAt,b.expires_at expiresAt,c.name brand FROM invitations b LEFT JOIN invitation_membership_decisions d ON d.revision=(SELECT MAX(revision) FROM invitation_membership_decisions WHERE invitation_id=b.id) LEFT JOIN channel_invitations ci ON ci.id=b.channel_invitation_id LEFT JOIN channels c ON c.id=ci.channel_id ORDER BY b.created_at DESC LIMIT 1500`,
      )
      .bind(new Date().toISOString())
      .all(),
    db
      .prepare(
        `SELECT c.id,c.name FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id AND w.status='active' WHERE c.organization_id='org_tngo' AND c.channel_type='manufacturer' ORDER BY c.name`,
      )
      .all(),
    db
      .prepare(
        `SELECT id,role,created_at createdAt,notified_at notifiedAt FROM invitation_waitlist ORDER BY created_at DESC LIMIT 1500`,
      )
      .all(),
  ]);
  const delivery = await db
    .prepare(
      "SELECT state,count(*) total FROM invitation_delivery_queue WHERE superseded_at IS NULL GROUP BY state",
    )
    .all<{ state: string; total: number }>();
  return Response.json(
    {
      invites: invites.results,
      brands: brands.results,
      waitlist: waitlist.results,
      mailAvailable: emailConfigured(env as EmailEnvironment),
      delivery: Object.fromEntries((delivery.results ?? []).map((row) => [row.state, row.total])),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const input = await readBoundedJson<{
        action?: string;
        id?: string;
        confirm?: boolean;
        revision?: number;
        days?: number;
        email?: unknown;
        role?: unknown;
        brand?: unknown;
        accountUserId?: string;
        evidenceReference?: string;
      }>(request, 4096),
      db = getD1();
    await invitationRateLimit(db, `owner:invites:${auth.actor}`, 1200);
    if (input.action === "grantMembership" || input.action === "revokeMembership") {
      const grant = input.action === "grantMembership";
      if (
        input.confirm !== true ||
        typeof input.id !== "string" ||
        !input.id ||
        !Number.isSafeInteger(input.revision) ||
        typeof input.days !== "number" ||
        !Number.isSafeInteger(input.days) ||
        input.days < 0 ||
        input.days > 36500 ||
        (!grant && input.days !== 0)
      )
        throw new BrandStudioInputError(
          "MEMBERSHIP_INVALID",
          "Confirm the invitation and duration.",
          400,
        );
      const now = Date.now();
      const result = await db
        .prepare(
          `
        INSERT INTO invitation_membership_decisions(invitation_id,actor_id,decision,created_at,expires_at)
        SELECT i.id,?,?,?,? FROM invitations i
        WHERE i.id=? AND (i.status='accepted' OR (i.status='invited' AND i.expires_at>?))
        AND COALESCE((SELECT MAX(revision) FROM invitation_membership_decisions WHERE invitation_id=i.id),0)=?
        AND EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))`,
        )
        .bind(
          auth.actor,
          grant ? "grant" : "revoke",
          now,
          input.days ? now + input.days * 86400000 : null,
          input.id,
          new Date(now).toISOString(),
          input.revision,
          auth.actor,
        )
        .run();
      if (!wroteRow(result))
        throw new BrandStudioInputError(
          "MEMBERSHIP_CONFLICT",
          "Invitation unavailable or changed. Refresh and review.",
          409,
        );
      return Response.json({ saved: true }, { headers: { "cache-control": "private, no-store" } });
    }
    if (input.action === "bind") {
      const account = input.accountUserId ?? "",
        reference = input.evidenceReference ?? "";
      if (
        input.confirm !== true ||
        !/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(account) ||
        !/^[A-Za-z0-9:_./-]{3,200}$/.test(reference)
      )
        throw new BrandStudioInputError(
          "INVITATION_BINDING_REQUIRED",
          "Confirm the verified account and owner review reference.",
          400,
        );
      const now = new Date().toISOString();
      const existing = await db
        .prepare(
          "SELECT 1 FROM account_identity_bindings WHERE table_name='invitations' AND record_id=?",
        )
        .bind(input.id ?? "")
        .first();
      if (existing)
        throw new BrandStudioInputError(
          "INVITATION_ALREADY_BOUND",
          "Revoke and reissue this invitation to change its recipient.",
          409,
        );
      const results = await db.batch([
        db
          .prepare(
            "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) SELECT 'invitations',id,?,? FROM invitations WHERE id=? AND status='invited' AND expires_at>?",
          )
          .bind(account, reference, input.id ?? "", now),
        db
          .prepare(
            "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) SELECT 'channel_invitations',channel_invitation_id,?,? FROM invitations WHERE id=? AND channel_invitation_id IS NOT NULL AND status='invited' AND expires_at>?",
          )
          .bind(account, reference, input.id ?? "", now),
        db
          .prepare(
            "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) SELECT ?,'org_tngo',?,'invitation.recipient_bound','invitation',id,?,? FROM invitations WHERE id=? AND status='invited' AND expires_at>?",
          )
          .bind(
            `audit_${crypto.randomUUID()}`,
            auth.actor,
            crypto.randomUUID(),
            JSON.stringify({ accountUserId: account, evidenceReference: reference }),
            input.id ?? "",
            now,
          ),
      ]);
      if (!wroteRow(results[0]))
        throw new BrandStudioInputError(
          "INVITATION_UNAVAILABLE",
          "This invitation is unavailable.",
          409,
        );
      return Response.json({ bound: true }, { headers: { "cache-control": "private, no-store" } });
    }
    if (input.action === "revoke") {
      await revokeInvitationInvite(db, input.id ?? "");
      return Response.json({ revoked: true });
    }
    if (!["send", "resend"].includes(input.action ?? ""))
      throw new BrandStudioInputError("ACTION_INVALID", "Choose an action.");
    if (input.action === "resend") {
      await queueInvitationResend(db, input.id ?? "", auth.actor, input.confirm === true);
      return Response.json(
        { queued: true },
        { status: 202, headers: { "cache-control": "private, no-store" } },
      );
    }
    const email = invitationEmail(input.email),
      role = invitationRole(input.role);
    if (!email || !role)
      throw new BrandStudioInputError("INVITATION_INVALID", "Choose an email and role.");
    const now = new Date().toISOString();
    await db
      .prepare(
        "INSERT INTO invitation_delivery_queue(id,email,role,brand,actor,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        `delivery_${crypto.randomUUID()}`,
        email,
        role,
        typeof input.brand === "string" ? input.brand : null,
        auth.actor,
        now,
        now,
      )
      .run();
    return Response.json(
      { queued: true },
      { status: 202, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.invitations.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
