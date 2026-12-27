import { getD1 } from "../../../../../db";
import { requestId } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";

const NEWSROOM_SUBJECT_PATTERN = /^(?:trigger:[A-Za-z0-9._:-]{1,180}|clerk:[A-Za-z0-9_-]{1,180})$/;

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const input = (await request.json().catch(() => null)) as {
    accountId?: string;
    role?: string;
  } | null;
  const accountId = typeof input?.accountId === "string" ? input.accountId.trim() : "";
  const role = typeof input?.role === "string" ? input.role : "";
  if (
    !accountId ||
    !NEWSROOM_SUBJECT_PATTERN.test(accountId) ||
    !["editor", "writer", "remove"].includes(role)
  ) {
    return Response.json(
      { message: "Enter the team member’s account ID and choose a role." },
      { status: 422 },
    );
  }
  const db = getD1();
  const now = new Date().toISOString();
  const action = role === "remove" ? "newsroom.role_removed" : "newsroom.role_updated";
  const payloadJson = JSON.stringify({ targetAccountId: accountId, role });
  const mutation =
    role === "remove"
      ? db.prepare("DELETE FROM newsroom_roles WHERE account_user_id=?").bind(accountId)
      : db
          .prepare(
            `INSERT INTO newsroom_roles(account_user_id,role) VALUES(?,?)
    ON CONFLICT(account_user_id) DO UPDATE SET role=excluded.role`,
          )
          .bind(accountId, role);

  await db.batch([
    mutation,
    db
      .prepare(
        `INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id, request_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, 'newsroom_role', ?, ?, ?, ?)`,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        action,
        accountId,
        requestId(request),
        payloadJson,
        now,
      ),
  ]);

  return Response.json(
    { updated: true, accountId, role },
    { headers: { "cache-control": "private, no-store" } },
  );
}
