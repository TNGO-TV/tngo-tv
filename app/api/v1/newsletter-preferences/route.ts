import { logError } from "../../../../lib/server/log";
import {
  getNewsletterPreference,
  saveNewsletterPreference,
  markNewsletterProviderLinkStatus,
  NewsletterPreferenceError,
} from "../../../../lib/server/newsletter-preferences";
import { forwardNewsletterToTriggerCrm } from "../../../../lib/server/trigger-crm-intake";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { JsonBodyError, readJsonBody } from "../../../../lib/server/json-body";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

export async function GET(request?: Request) {
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError(
      "AUTHENTICATION_REQUIRED",
      "Sign in with a verified email to manage newsletter preferences.",
      401,
    );
  try {
    return Response.json(await getNewsletterPreference(user), {
      headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" },
    });
  } catch (reason) {
    if (reason instanceof NewsletterPreferenceError)
      return apiError(reason.code, "Your newsletter preference is unavailable.", reason.status);
    const failure = reason as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.newsletter.read", reason, { request, status: 503 });
    }
    return apiError(
      "PREFERENCE_UNAVAILABLE",
      "Your newsletter preference is temporarily unavailable.",
      503,
    );
  }
}

export async function POST(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError(
      "AUTHENTICATION_REQUIRED",
      "Sign in with a verified email to manage newsletter preferences.",
      401,
    );
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  if (
    request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !==
    "application/json"
  )
    return apiError("INVALID_REQUEST", "Send the preference as JSON.", 415);
  try {
    const body = await readJsonBody(request, 2048);
    const result = await saveNewsletterPreference(
      body,
      request.headers.get("idempotency-key"),
      user,
    );
    if (result.status === "subscribed" && !result.replayed) {
      const forwarded = await forwardNewsletterToTriggerCrm(
        {
          email: user.email,
          name: user.fullName || user.displayName || "",
          ref: "tngo-tv",
        },
        { request },
      );
      if (forwarded.forwarded) {
        await markNewsletterProviderLinkStatus(user.accountUserId, "linked");
      } else if (
        forwarded.reason === "timeout" ||
        forwarded.reason === "network_error" ||
        forwarded.reason === "upstream_error"
      ) {
        await markNewsletterProviderLinkStatus(user.accountUserId, "pending_review");
      }
    }
    return Response.json(result, {
      status: result.replayed ? 200 : 201,
      headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" },
    });
  } catch (reason) {
    if (reason instanceof JsonBodyError)
      return apiError(
        reason.code,
        "Invalid newsletter preference request.",
        reason.code === "PAYLOAD_TOO_LARGE" ? 413 : 400,
      );
    if (reason instanceof NewsletterPreferenceError)
      return apiError(
        reason.code,
        reason.code === "CONSENT_REQUIRED"
          ? "Confirm newsletter consent before subscribing."
          : "The newsletter preference could not be saved.",
        reason.status,
      );
    const failure = reason as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.newsletter.write", reason, { request, status: 503 });
    }
    return apiError("SAVE_FAILED", "The newsletter preference could not be saved.", 503);
  }
}
