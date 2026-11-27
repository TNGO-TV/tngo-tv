import { getD1 } from "../../../../../db";
import { requireStudioOwner } from "../../../../../lib/server/studio";

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const input = (await request.json().catch(() => null)) as {
    accountId?: string;
    role?: string;
  } | null;
  if (
    !input?.accountId ||
    !/^(?:clerk:)?[a-zA-Z0-9_-]{1,180}$/.test(input.accountId) ||
    !["editor", "writer", "remove"].includes(input.role ?? "")
  ) {
    return Response.json(
      { message: "Enter the team member’s account ID and choose a role." },
      { status: 422 },
    );
  }
  const db = getD1();
  if (input.role === "remove")
    await db
      .prepare("DELETE FROM newsroom_roles WHERE account_user_id=?")
      .bind(input.accountId)
      .run();
  else
    await db
      .prepare(
        `INSERT INTO newsroom_roles(account_user_id,role) VALUES(?,?)
    ON CONFLICT(account_user_id) DO UPDATE SET role=excluded.role`,
      )
      .bind(input.accountId, input.role)
      .run();
  return Response.json(
    { updated: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}
