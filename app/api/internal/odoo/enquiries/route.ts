import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { validOdooBridgeAuthorization } from "../../../../../lib/server/odoo-bridge-auth";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../../lib/server/odoo-bridge-body";
import { acknowledgeOdooEnquiry, nextOdooEnquiries, OdooEnquiryDeliveryError, readOdooEnquiry } from "../../../../../lib/server/odoo-enquiry-delivery";
import { apiError } from "../../../../../lib/server/request";

export async function POST(request: Request) {
  if (!/^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CRM_TOKEN ?? "")) return apiError("DELIVERY_UNAVAILABLE", "Enquiry delivery is unavailable.", 503);
  if (!validOdooBridgeAuthorization(request, env.TNGO_ODOO_CRM_TOKEN)) return apiError("UNAUTHORIZED", "Bridge authorization is required.", 401);
  try {
    const body = await readOdooBridgeJson(request, 8192);
    if (!body || typeof body !== "object" || Array.isArray(body) || !("operation" in body)) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
    const input = body as Record<string, unknown>;
    const permitted = input.operation === "next" ? ["operation"] : input.operation === "read" ? ["operation", "eventId", "expectedVersion"] : input.operation === "ack" ? ["operation", "eventId", "expectedVersion", "sourceSha256", "leadId"] : [];
    if (!permitted.length || Object.keys(input).some(key => !permitted.includes(key))) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
    if (input.operation !== "next" && (typeof input.eventId !== "string" || typeof input.expectedVersion !== "number")) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
    // Begin each machine request on the primary; do not export a stale replica snapshot.
    const db = getD1().withSession("first-primary");
    let result;
    if (input.operation === "next") result = await nextOdooEnquiries(db);
    else if (input.operation === "read") result = await readOdooEnquiry(db, input.eventId as string, input.expectedVersion as number);
    else {
      if (typeof input.sourceSha256 !== "string" || typeof input.leadId !== "number") throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
      result = await acknowledgeOdooEnquiry(db, { eventId: input.eventId as string, expectedVersion: input.expectedVersion as number, sourceSha256: input.sourceSha256, leadId: input.leadId });
    }
    return Response.json(result, { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch (reason) {
    if (reason instanceof OdooBridgeBodyError) return apiError(reason.code, "Invalid bridge request.", reason.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (reason instanceof OdooEnquiryDeliveryError) return apiError(reason.code, "The enquiry delivery request could not be completed.", reason.status);
    return apiError("DELIVERY_UNAVAILABLE", "Enquiry delivery is unavailable.", 503);
  }
}
