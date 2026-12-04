import { logError } from "../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../lib/server/invitations-auth";
import { dispatchInvitationInvite } from "../../../../../lib/server/invitation-delivery";
import {
  sesConfigured,
  sesReadiness,
  type SesEnvironment,
} from "../../../../../lib/server/email/ses";
const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const bindings = env as SesEnvironment;
  if (!sesConfigured(bindings))
    return Response.json(
      { configured: false, ready: false, reason: "SES configuration is incomplete." },
      { headers },
    );
  try {
    return Response.json({ configured: true, ...(await sesReadiness(bindings)) }, { headers });
  } catch (error) {
    logError("invitation.readiness", error, { request, status: 503 });
    return Response.json(
      { configured: true, ready: false, reason: "SES account readiness could not be verified." },
      { status: 503, headers },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const url = new URL(request.url);
  const rate = Number(url.searchParams.get("perSecond") ?? 1);
  const size = Number(url.searchParams.get("batchSize") ?? 1);
  if (
    !Number.isFinite(rate) ||
    rate < 0.1 ||
    rate > 100 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 25
  )
    return Response.json({ error: "INVALID_DISPATCH_LIMITS" }, { status: 400, headers });
  try {
    if (request.signal.aborted) return Response.json({ stopped: true, sentCount: 0 }, { headers });
    const db = getD1();
    const quota = await sesReadiness(env as SesEnvironment);
    const limit =
      quota.ready && quota.max24HourSend !== -1
        ? Math.min(size, quota.max24HourSend - quota.sentLast24Hours)
        : size;
    let sentCount = 0;
    for (let i = 0; i < limit; i++) {
      if (request.signal.aborted) break;
      const result = await dispatchInvitationInvite(
        db,
        env as SesEnvironment,
        url.origin,
        rate,
        quota,
      );
      const { cause, ...summary } = result;
      if (cause)
        logError(result.sent ? "invitation.tracking" : "invitation.delivery", cause, { request });
      if (result.sent) sentCount++;
      if (!result.sent || i + 1 === limit)
        return Response.json({ ...summary, sentCount }, { headers });
      await new Promise((resolve) => setTimeout(resolve, result.retryAfterMs));
    }
    return Response.json({ stopped: true, sentCount }, { headers });
  } catch (error) {
    logError("invitation.dispatch", error, { request, status: 503 });
    return Response.json(
      { blocked: true, reason: "Invitation delivery unavailable." },
      { status: 503, headers },
    );
  }
}
