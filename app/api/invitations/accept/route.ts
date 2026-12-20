import { logError } from "../../../../lib/server/log";
import {
  recordInvitationFunnel,
  type InvitationAnalyticsEnvironment,
} from "../../../../lib/server/funnel";
import { env } from "cloudflare:workers";
import { sendTngoEmail } from "../../../../lib/server/email/messages";
import type { EmailEnvironment } from "../../../../lib/server/email/cloudflare";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import {
  acceptInvitationInvite,
  invitationCookieHash,
  invitationInviteCookie,
} from "../../../../lib/server/invitations";
import { brandStudioError } from "../../../../lib/server/brand-studio";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError("SIGN_IN_REQUIRED", "Sign in with the verified intended account.", 401);
  try {
    const result = await acceptInvitationInvite(getD1(), invitationCookieHash(request), user);
    try {
      await recordInvitationFunnel(
        getD1(),
        env as InvitationAnalyticsEnvironment,
        "invite_accepted",
        user.accountUserId,
      );
    } catch (error) {
      if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
        logError("public.invitation.funnel", error, { request });
      /* Grant remains committed. */
    }
    try {
      if (user.email)
        await sendTngoEmail(env as EmailEnvironment, "welcome", {
          to: user.email,
          accountUserId: user.accountUserId,
          url: new URL(result.next, request.url).href,
        });
    } catch (error) {
      if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
        logError("public.invitation.welcome", error, { request });
      /* Acceptance remains committed if delivery is unavailable. */
    }
    return Response.json(result, {
      status: 201,
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": invitationInviteCookie("", new URL(request.url).protocol === "https:"),
      },
    });
  } catch (error) {
    const response = brandStudioError(error);
    if (
      response.status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.invitation.accept", error, { request, status: response.status });
    return response;
  }
}
