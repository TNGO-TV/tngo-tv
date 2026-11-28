import { logError } from "../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../lib/server/invitations-auth";
import { dispatchInvitationInvite } from "../../../../../lib/server/invitation-delivery";
import { sesReadiness, type SesEnvironment } from "../../../../../lib/server/email/ses";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await sesReadiness(env as SesEnvironment), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.invitations.dispatch-get", error, { request, status: 503 });
    return Response.json({ ready: false, reason: "SES bindings unavailable" }, { status: 503 });
  }
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    return Response.json(
      await dispatchInvitationInvite(getD1(), env as SesEnvironment, new URL(request.url).origin),
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.invitations.dispatch-post", error, { request, status: 503 });
    return Response.json({ blocked: true, reason: "SES bindings unavailable" }, { status: 503 });
  }
}
