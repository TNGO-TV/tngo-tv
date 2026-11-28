import { logError } from "../../../lib/server/log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getCustomerContext } from "../../../lib/server/customer-context";
import { requireSameOrigin, apiError } from "../../../lib/server/request";
import { readBoundedJson, brandStudioError } from "../../../lib/server/brand-studio";
import {
  recordInvitationFunnel,
  type InvitationAnalyticsEnvironment,
} from "../../../lib/server/funnel";
import { invitationRateLimit } from "../../../lib/server/invitations";
/** Only the signup completion signal is client writable. Other events require server success hooks. */
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  try {
    const data = await readBoundedJson<{ event?: string }>(request, 1024);
    if (data.event !== "signup_completed")
      return apiError("EVENT_INVALID", "Event unavailable.", 400);
    await invitationRateLimit(getD1(), `funnel:${user.accountUserId}`, 10);
    await recordInvitationFunnel(
      getD1(),
      env as InvitationAnalyticsEnvironment,
      "signup_completed",
      user.accountUserId,
    );
    return Response.json({ received: true });
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.funnel.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
