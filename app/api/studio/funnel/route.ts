import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../lib/server/invitations-auth";
import {
  funnelCounts,
  flushInvitationFunnel,
  type InvitationAnalyticsEnvironment,
} from "../../../../lib/server/funnel";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  return Response.json(
    { counts: await funnelCounts(getD1()) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  return Response.json(
    await flushInvitationFunnel(getD1(), env as InvitationAnalyticsEnvironment),
    { headers: { "cache-control": "private, no-store" } },
  );
}
