import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../lib/server/invitations-auth";
import { invitationRoles } from "../../../../lib/domain/invitations";
import {
  brandStudioError,
  readBoundedJson,
  BrandStudioInputError,
} from "../../../../lib/server/brand-studio";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const params = new URL(request.url).searchParams,
    role = params.get("role") ?? "",
    status = params.get("status") ?? "";
  if (
    (role &&
      !([...invitationRoles, "owner", "staff", "platform_owner"] as string[]).includes(role)) ||
    (status && !["new", "seen", "fixed"].includes(status))
  )
    return Response.json({ error: "FILTER_INVALID" }, { status: 400 });
  const rows = await getD1()
    .prepare(
      "SELECT id,account_user_id userId,role,url,width,message,status,screenshot_key IS NOT NULL hasScreenshot,created_at createdAt FROM member_feedback WHERE (?='' OR role=?) AND (?='' OR status=?) ORDER BY created_at DESC LIMIT 500",
    )
    .bind(role, role, status, status)
    .all();
  return Response.json(
    { items: rows.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}
export async function PATCH(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const data = await readBoundedJson<{ id?: string; status?: string }>(request, 2048);
    if (!data.id || !["new", "seen", "fixed"].includes(data.status ?? ""))
      throw new BrandStudioInputError("FEEDBACK_INVALID", "Choose a status.");
    const result = await getD1()
      .prepare("UPDATE member_feedback SET status=?,updated_at=? WHERE id=? RETURNING id")
      .bind(data.status, new Date().toISOString(), data.id)
      .first();
    if (!result) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    return Response.json({ updated: true });
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("public.feedback.patch", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
