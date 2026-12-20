import { logError } from "./log";
import { getCustomerContext, ownerIdentityAllowed } from "./customer-context";
import {
  invitationEmail,
  invitationRole,
  invitationTokenPattern,
  invitationOnboarding,
  randomInvitationToken,
  type InvitationRole,
} from "../domain/invitations";
import { sha256Hex } from "./crypto";
import { BrandStudioInputError } from "./brand-studio";
import type { EmailTransport } from "./email/transport";
import {
  INVITATION_REQUIRED_MESSAGE,
  MEMBERSHIP_BY_INVITATION_ONLY,
} from "../domain/membership-plans";

export type InvitationInvite = {
  id: string;
  email: string;
  role: InvitationRole;
  status: string;
  expiresAt: string;
  channelInvitationId: string | null;
  acceptedUserId: string | null;
};
const inviteSelect = `SELECT id,email,role,status,expires_at AS expiresAt,channel_invitation_id AS channelInvitationId,accepted_user_id AS acceptedUserId FROM invitations`;
export async function findInvitationInvite(
  db: D1Database,
  hash: string,
  now = new Date().toISOString(),
) {
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  return db
    .prepare(
      `${inviteSelect} WHERE token_hash=? AND status='invited' AND expires_at>? AND (role<>'brand' OR EXISTS(SELECT 1 FROM channel_invitations ci WHERE ci.id=invitations.channel_invitation_id AND ci.status='pending' AND ci.token_sha256=invitations.token_hash))`,
    )
    .bind(hash, now)
    .first<InvitationInvite>();
}
export async function issueInvitationInvite(
  db: D1Database,
  input: {
    email: unknown;
    role: unknown;
    brand?: unknown;
    accountUserId?: unknown;
    evidenceReference?: unknown;
  },
  actor: string,
) {
  const email = invitationEmail(input.email),
    role = invitationRole(input.role);
  if (!email || !role)
    throw new BrandStudioInputError("INVITATION_INVALID", "Choose an email and role.");
  const channel =
    role === "brand"
      ? await db
          .prepare(
            `SELECT c.id FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id AND w.status='active' WHERE c.id=? AND c.organization_id='org_tngo' AND c.channel_type='manufacturer'`,
          )
          .bind(typeof input.brand === "string" ? input.brand : "")
          .first<{ id: string }>()
      : null;
  if (role === "brand" && !channel)
    throw new BrandStudioInputError("BRAND_REQUIRED", "Choose a brand.");
  const intendedAccount = typeof input.accountUserId === "string" ? input.accountUserId : "";
  const evidenceReference =
    typeof input.evidenceReference === "string" ? input.evidenceReference : "";
  if (
    (intendedAccount || evidenceReference) &&
    (!/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(intendedAccount) ||
      !/^[A-Za-z0-9:_./-]{3,200}$/.test(evidenceReference))
  )
    throw new BrandStudioInputError(
      "INVITATION_BINDING_REQUIRED",
      "Provide a verified Trigger account and owner review reference.",
    );
  const storedContact = intendedAccount ? "" : email;
  const token = randomInvitationToken(),
    hash = await sha256Hex(token);
  const now = new Date().toISOString(),
    expiresAt = new Date(Date.now() + 14 * 86400000).toISOString();
  const id = `invitation_${crypto.randomUUID()}`,
    channelId = channel ? `channel_invitation_${crypto.randomUUID()}` : null;
  const statements = [
    db
      .prepare(
        `UPDATE invitations SET status='expired',updated_at=? WHERE email=? AND status='invited' AND expires_at<=?`,
      )
      .bind(now, email, now),
  ];
  if (channel) {
    statements.push(
      db
        .prepare(
          `UPDATE channel_invitations SET status='expired',version=version+1,updated_at=? WHERE channel_id=? AND invited_email=? AND status='pending' AND expires_at<=?`,
        )
        .bind(now, channel.id, email, now),
    );
    statements.push(
      db
        .prepare(
          `INSERT INTO channel_invitations (id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,version,created_at,updated_at) VALUES (?,'org_tngo',?,?,'brand_admin',?,'pending',?,?,1,?,?)`,
        )
        .bind(channelId, channel.id, storedContact, hash, expiresAt, actor, now, now),
    );
  }
  statements.push(
    db
      .prepare(
        `INSERT INTO invitations (id,email,role,channel_invitation_id,token_hash,status,expires_at,invited_by,created_at,updated_at) VALUES (?,?,?,?,?,'invited',?,?,?,?)`,
      )
      .bind(id, storedContact, role, channelId, hash, expiresAt, actor, now, now),
  );
  if (intendedAccount) {
    for (const [table, record] of [
      ["invitations", id],
      ...(channelId ? [["channel_invitations", channelId]] : []),
    ])
      statements.push(
        db
          .prepare(
            "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) VALUES(?,?,?,?)",
          )
          .bind(table, record, intendedAccount, evidenceReference),
      );
  }
  try {
    await db.batch(statements);
  } catch {
    throw new BrandStudioInputError(
      "INVITATION_CONFLICT",
      "An invitation or membership already exists.",
      409,
    );
  }
  return { id, email, role, expiresAt, token };
}
export async function acceptInvitationInvite(
  db: D1Database,
  hash: string,
  user: { email: string; accountUserId: string },
) {
  const now = new Date().toISOString();
  const invite = await findInvitationInvite(db, hash, now);
  if (!invite)
    throw new BrandStudioInputError(
      "INVITATION_UNAVAILABLE",
      "This invitation is unavailable.",
      410,
    );
  const binding = await db
    .prepare(
      "SELECT account_user_id FROM account_identity_bindings WHERE table_name='invitations' AND record_id=? AND evidence_reference<>''",
    )
    .bind(invite.id)
    .first<{ account_user_id: string }>();
  if (!binding || binding.account_user_id !== user.accountUserId)
    throw new BrandStudioInputError(
      "INVITATION_RECIPIENT_MISMATCH",
      "This invitation requires the verified intended account. Ask its owner to review the binding.",
      403,
    );
  // The role comes only from D1. A single conditional write + trigger consumes
  // the invite and grants any channel membership atomically, including races.
  const claim = crypto.randomUUID();
  let result;
  try {
    result = await db
      .prepare(
        `UPDATE invitations SET status='accepted',accepted_user_id=?,accepted_at=?,claim_id=?,updated_at=? WHERE id=? AND token_hash=? AND status='invited' AND expires_at>? AND EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='invitations' AND b.record_id=invitations.id AND b.account_user_id=? AND b.evidence_reference<>'') RETURNING role`,
      )
      .bind(user.accountUserId, now, claim, now, invite.id, hash, now, user.accountUserId)
      .first<{ role: InvitationRole }>();
  } catch {
    throw new BrandStudioInputError("INVITATION_CONFLICT", "This invitation is unavailable.", 409);
  }
  if (!result)
    throw new BrandStudioInputError(
      "INVITATION_UNAVAILABLE",
      "This invitation is unavailable.",
      410,
    );
  return { role: result.role, next: invitationOnboarding[result.role] };
}
export async function revokeInvitationInvite(db: D1Database, id: string) {
  const result = await db
    .prepare(
      `UPDATE invitations SET status='revoked',updated_at=? WHERE id=? AND status='invited' RETURNING id`,
    )
    .bind(new Date().toISOString(), id)
    .first();
  if (!result)
    throw new BrandStudioInputError(
      "INVITATION_UNAVAILABLE",
      "This invitation is unavailable.",
      409,
    );
}
export async function invitationRateLimit(
  db: D1Database,
  key: string,
  max: number,
  now = Date.now(),
) {
  const window = Math.floor(now / 3600000);
  const result = await db
    .prepare(
      `INSERT INTO invitation_rate_limits(key,window,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET window=excluded.window,count=CASE WHEN invitation_rate_limits.window=excluded.window THEN invitation_rate_limits.count+1 ELSE 1 END WHERE invitation_rate_limits.window<>excluded.window OR invitation_rate_limits.count<? RETURNING count`,
    )
    .bind(key, window, max)
    .first();
  if (!result) throw new BrandStudioInputError("RATE_LIMITED", "Please try again later.", 429);
}
export async function requestInvitationAccess(
  db: D1Database,
  input: { email: unknown; role: unknown },
  ip: string,
  mail: EmailTransport,
  owner: string,
) {
  const email = invitationEmail(input.email),
    role = invitationRole(input.role);
  if (!email || !role)
    throw new BrandStudioInputError("WAITLIST_INVALID", "Choose an email and role.");
  await invitationRateLimit(db, `waitlist:ip:${await sha256Hex(ip)}`, 5);
  await invitationRateLimit(db, `waitlist:email:${await sha256Hex(email)}`, 2);
  const id = `waitlist_${crypto.randomUUID()}`,
    now = new Date().toISOString();
  const created = await db
    .prepare(
      `INSERT INTO invitation_waitlist(id,email,role,created_at) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id`,
    )
    .bind(id, email, role, now)
    .first();
  if (created && owner) {
    try {
      await mail.send({ to: owner, subject: "TNGO access request", text: `${email}\n${role}` });
      await db
        .prepare(`UPDATE invitation_waitlist SET notified_at=? WHERE id=?`)
        .bind(now, id)
        .run();
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== "AbortError")
        logError("studio.invitation.notify", error);
      /* Persisted and visible for retry; never discard the access request. */
    }
  }
}
export function invitationCookieHash(request: Request) {
  const value = /(?:^|;\s*)tngo_invite=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.get("cookie") ?? "",
  );
  return value?.[1] ?? "";
}
export function invitationInviteCookie(hash: string, secure: boolean) {
  return `tngo_invite=${hash}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${hash ? 14 * 86400 : 0}${secure ? "; Secure" : ""}`;
}
export async function invitationTokenHash(token: unknown) {
  if (typeof token !== "string" || !invitationTokenPattern.test(token))
    throw new BrandStudioInputError("INVITATION_INVALID", "This invitation is unavailable.", 410);
  return sha256Hex(token);
}

/** Whether the signed-in user is TNGO staff or has accepted an invitation. */
export async function invitationAccessStatus(db: D1Database) {
  const context = getCustomerContext(),
    user = context?.user;
  if (!user) return { accepted: false, role: null };
  const staff = await db
    .prepare(
      `SELECT role FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner','staff')`,
    )
    .bind(user.accountUserId)
    .first<{ role: string }>();
  if (staff && (staff.role === "staff" || ownerIdentityAllowed(user.email, user.accountUserId)))
    return { accepted: true, role: staff.role };
  const grant = await db
    .prepare(`SELECT role FROM invitations WHERE accepted_user_id=? AND status='accepted'`)
    .bind(user.accountUserId)
    .first<{ role: string }>();
  return { accepted: Boolean(grant), role: grant?.role ?? null };
}

/**
 * While membership is by invitation only, answers 403 for a signed-in account that is neither
 * TNGO staff nor the holder of an accepted invitation; otherwise null.
 */
export async function invitationRequired(db: D1Database, headers?: HeadersInit) {
  if (!MEMBERSHIP_BY_INVITATION_ONLY || (await invitationAccessStatus(db)).accepted) return null;
  return Response.json(
    { code: "INVITATION_REQUIRED", message: INVITATION_REQUIRED_MESSAGE },
    { status: 403, headers: headers ?? { "cache-control": "private, no-store" } },
  );
}
