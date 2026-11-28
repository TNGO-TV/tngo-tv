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
import { sesConfigured, type SesEnvironment } from "../../../../lib/server/email/ses";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const db = getD1();
  const [invites, brands, waitlist] = await Promise.all([
    db
      .prepare(
        `SELECT b.id,b.email,b.role,CASE WHEN b.status='invited' AND b.expires_at<=? THEN 'expired' ELSE b.status END status,b.expires_at expiresAt,c.name brand FROM invitations b LEFT JOIN channel_invitations ci ON ci.id=b.channel_invitation_id LEFT JOIN channels c ON c.id=ci.channel_id ORDER BY b.created_at DESC LIMIT 1500`,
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
        `SELECT id,email,role,created_at createdAt,notified_at notifiedAt FROM invitation_waitlist ORDER BY created_at DESC LIMIT 1500`,
      )
      .all(),
  ]);
  const delivery = await db
    .prepare("SELECT state,count(*) total FROM invitation_delivery_queue GROUP BY state")
    .all<{ state: string; total: number }>();
  return Response.json(
    {
      invites: invites.results,
      brands: brands.results,
      waitlist: waitlist.results,
      mailAvailable: sesConfigured(env as SesEnvironment),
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
        email?: unknown;
        role?: unknown;
        brand?: unknown;
      }>(request, 4096),
      db = getD1();
    await invitationRateLimit(db, `owner:invites:${auth.actor}`, 1200);
    if (input.action === "revoke") {
      await revokeInvitationInvite(db, input.id ?? "");
      return Response.json({ revoked: true });
    }
    if (!["send", "resend"].includes(input.action ?? ""))
      throw new BrandStudioInputError("ACTION_INVALID", "Choose an action.");
    // Resend replaces an unused token. Accepted grants cannot be resent or revoked.
    if (input.action === "resend") {
      const previous = await db
        .prepare(
          `SELECT email,role,ci.channel_id brand FROM invitations b LEFT JOIN channel_invitations ci ON ci.id=b.channel_invitation_id WHERE b.id=? AND b.status IN ('invited','expired','failed')`,
        )
        .bind(input.id ?? "")
        .first<{ email: string; role: string; brand: string | null }>();
      if (!previous)
        throw new BrandStudioInputError(
          "INVITATION_UNAVAILABLE",
          "This invitation is unavailable.",
          409,
        );
      await db
        .prepare(
          `UPDATE invitations SET status='revoked',updated_at=? WHERE id=? AND status IN ('invited','expired','failed')`,
        )
        .bind(new Date().toISOString(), input.id)
        .run();
      await db
        .prepare(
          "UPDATE invitation_delivery_queue SET state='failed',failure='Replaced by resend',updated_at=? WHERE invite_id=? AND state='sent'",
        )
        .bind(new Date().toISOString(), input.id)
        .run();
      input.email = previous.email;
      input.role = previous.role;
      input.brand = previous.brand;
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
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.invitations.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
