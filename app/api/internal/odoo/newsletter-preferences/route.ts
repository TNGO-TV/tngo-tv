import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { validOdooBridgeAuthorization } from "../../../../../lib/server/odoo-bridge-auth";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../../lib/server/odoo-bridge-body";
import { acknowledgeOdooNewsletterPreference, nextOdooNewsletterPreferences, OdooNewsletterDeliveryError, readOdooNewsletterPreference } from "../../../../../lib/server/odoo-newsletter-delivery";
import { apiError } from "../../../../../lib/server/request";

export async function POST(request: Request) {
  if (!/^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CRM_TOKEN ?? "")) return apiError("DELIVERY_UNAVAILABLE", "Newsletter delivery is unavailable.", 503);
  if (!validOdooBridgeAuthorization(request, env.TNGO_ODOO_CRM_TOKEN)) return apiError("UNAUTHORIZED", "Bridge authorization is required.", 401);
  try {
    const body = await readOdooBridgeJson(request, 8192);
    if (!body || typeof body !== "object" || Array.isArray(body) || !("operation" in body)) throw new OdooNewsletterDeliveryError("INVALID_REQUEST", 400);
    const input = body as Record<string, unknown>;
    const permitted = input.operation === "next" ? ["operation"] : input.operation === "read" ? ["operation", "eventId", "expectedVersion"] : input.operation === "ack" ? ["operation", "eventId", "expectedVersion", "sourceSha256", "contactId", "mailingContactId"] : [];
    if (!permitted.length || Object.keys(input).some(key => !permitted.includes(key))) throw new OdooNewsletterDeliveryError("INVALID_REQUEST", 400);
    const db = getD1().withSession("first-primary");
    let result;
    if (input.operation === "next") result = await nextOdooNewsletterPreferences(db);
    else if (input.operation === "read") result = await readOdooNewsletterPreference(db, input.eventId as string, input.expectedVersion as number);
    else result = await acknowledgeOdooNewsletterPreference(db, input as { eventId: string; expectedVersion: number; sourceSha256: string; contactId: number; mailingContactId: number });
    return Response.json(result, { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch (reason) {
    if (reason instanceof OdooBridgeBodyError) return apiError(reason.code, "Invalid bridge request.", reason.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (reason instanceof OdooNewsletterDeliveryError) return apiError(reason.code, "The newsletter delivery request could not be completed.", reason.status);
    return apiError("DELIVERY_UNAVAILABLE", "Newsletter delivery is unavailable.", 503);
  }
}
