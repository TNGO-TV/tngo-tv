import { saveNewsletterPreference, NewsletterPreferenceError } from "../../../../lib/server/newsletter-preferences";
import { apiError } from "../../../../lib/server/request";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return apiError("INVALID_REQUEST", "Send the preference as JSON.", 415);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > 2048) return apiError("PAYLOAD_TOO_LARGE", "The preference request is too large.", 413);
  try {
    const body = await request.json();
    const result = await saveNewsletterPreference(body, request.headers.get("idempotency-key"));
    return Response.json(result, { status: result.replayed ? 200 : 201, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  } catch (reason) {
    if (reason instanceof NewsletterPreferenceError) return apiError(reason.code, reason.code === "CONSENT_REQUIRED" ? "Confirm newsletter consent before subscribing." : "The newsletter preference could not be saved.", reason.status);
    return apiError("SAVE_FAILED", "The newsletter preference could not be saved.", 503);
  }
}
