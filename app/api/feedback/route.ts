import { logError } from "../../../lib/server/log";
import { invitationRateLimit } from "../../../lib/server/invitations";
import {
  recordInvitationFunnel,
  type InvitationAnalyticsEnvironment,
} from "../../../lib/server/funnel";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getCustomerContext } from "../../../lib/server/customer-context";
import { requireSameOrigin, apiError } from "../../../lib/server/request";
import { invitationAccessStatus } from "../../../lib/server/invitations";
import { feedbackDetails, saveMemberFeedback } from "../../../lib/server/member-feedback";
import { getMediaBucket } from "../../../lib/server/storage";
import { brandStudioError, BrandStudioInputError } from "../../../lib/server/brand-studio";
import { sendTngoEmail } from "../../../lib/server/email/messages";
import type { SesEnvironment } from "../../../lib/server/email/ses";
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  try {
    await invitationRateLimit(getD1(), `feedback-body:${user.accountUserId}`, 30);
    const reader = request.body?.getReader();
    if (!reader) throw new BrandStudioInputError("FEEDBACK_INVALID", "Check your feedback.");
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 6 * 1024 * 1024) {
        await reader.cancel();
        throw new BrandStudioInputError(
          "FEEDBACK_TOO_LARGE",
          "Choose a screenshot under 5 MB.",
          413,
        );
      }
      chunks.push(value);
    }
    const data = await new Response(new Blob(chunks as BlobPart[]), {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
    const details = feedbackDetails(
        { message: data.get("message"), url: data.get("url"), width: data.get("width") },
        new URL(request.url).origin,
      ),
      file = data.get("screenshot");
    const access = await invitationAccessStatus(getD1());
    const result = await saveMemberFeedback(
      getD1(),
      getMediaBucket(),
      { accountUserId: user.accountUserId, role: access.role ?? "viewer" },
      details,
      file instanceof File && file.size
        ? { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type }
        : undefined,
    );
    try {
      await recordInvitationFunnel(
        getD1(),
        env as InvitationAnalyticsEnvironment,
        "feedback_sent",
        user.accountUserId,
      );
    } catch (error) {
      if (
        !request.signal.aborted &&
        !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
      )
        logError("public.feedback.funnel", error, { request });

      /* Feedback remains saved. */
    }
    try {
      await sendTngoEmail(env as SesEnvironment, "feedback-received", {
        to: user.email,
        accountUserId: user.accountUserId,
        url: new URL("/account", request.url).href,
      });
    } catch (error) {
      if (
        !request.signal.aborted &&
        !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
      )
        logError("public.feedback.notify", error, { request });

      /* Saved feedback does not depend on mail delivery. */
    }
    return Response.json(result, {
      status: 201,
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("public.feedback.submit", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
