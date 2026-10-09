import { getNewsletterPreference, saveNewsletterPreference, NewsletterPreferenceError } from "../../../../lib/server/newsletter-preferences";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../lib/server/odoo-bridge-body";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { getD1 } from "../../../../db";
import { testSiteNewsletterMailing, workerSettings } from "../../../../lib/server/test-site-billing";

export async function GET() {
  const user = getCustomerContext()?.user;
  if (!user) return apiError("AUTHENTICATION_REQUIRED", "Sign in with a verified email to manage newsletter preferences.", 401);
  try {
    return Response.json(await getNewsletterPreference(user), { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch (reason) {
    if (reason instanceof NewsletterPreferenceError) return apiError(reason.code, "Your newsletter preference is unavailable.", reason.status);
    return apiError("PREFERENCE_UNAVAILABLE", "Your newsletter preference is temporarily unavailable.", 503);
  }
}

export async function POST(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user) return apiError("AUTHENTICATION_REQUIRED", "Sign in with a verified email to manage newsletter preferences.", 401);
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return apiError("INVALID_REQUEST", "Send the preference as JSON.", 415);
  try {
    const body = await readOdooBridgeJson(request, 2048);
    const result = await saveNewsletterPreference(body, request.headers.get("idempotency-key"), user);
    // Test site only: deliver to the Odoo test copy now; failures stay queued for the next save.
    try {
      const mailing = testSiteNewsletterMailing(workerSettings(), new URL(request.url).origin, getD1().withSession("first-primary"));
      if (mailing) await mailing.deliverPending();
    } catch { /* never fails the saved preference */ }
    return Response.json(result, { status: result.replayed ? 200 : 201, headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch (reason) {
    if (reason instanceof OdooBridgeBodyError) return apiError(reason.code, "Invalid newsletter preference request.", reason.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (reason instanceof NewsletterPreferenceError) return apiError(reason.code, reason.code === "CONSENT_REQUIRED" ? "Confirm newsletter consent before subscribing." : "The newsletter preference could not be saved.", reason.status);
    return apiError("SAVE_FAILED", "The newsletter preference could not be saved.", 503);
  }
}
