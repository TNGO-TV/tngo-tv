import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { apiError } from "../../../../../lib/server/request";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../../lib/server/odoo-bridge-body";
import { parseTngoEnquiryRouting } from "../../../../../lib/server/tngo-enquiry-routing";
import { OdooEnquiryReconciliationError, requestOdooEnquiryReconciliation, getOdooEnquiryReconciliationStatus } from "../../../../../lib/server/odoo-enquiry-reconciliation";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  if (auth.organizationId !== "org_tngo") return apiError("FORBIDDEN", "TNGo owner access is required.", 403);
  const enquiryId = new URL(request.url).searchParams.get("enquiryId") ?? "";
  if (!/^brand_enquiry_[A-Za-z0-9_.:-]+$/.test(enquiryId) || enquiryId.length > 128) return apiError("INVALID_REQUEST", "Select an enquiry.", 400);
  try {
    const routes = parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON)?.routes.map(route => route.routeId) ?? [];
    const result = await getOdooEnquiryReconciliationStatus(getD1().withSession("first-primary"), enquiryId, routes);
    return Response.json(result, { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch {
    return apiError("DELIVERY_UNAVAILABLE", "Reconciliation status is unavailable.", 503);
  }
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  if (auth.organizationId !== "org_tngo") return apiError("FORBIDDEN", "TNGo owner access is required.", 403);
  try {
    const body = await readOdooBridgeJson(request, 2048);
    if (!body || typeof body !== "object" || Array.isArray(body)
      || Object.keys(body).sort().join(",") !== "eventId,expectedVersion") throw new OdooEnquiryReconciliationError("INVALID_REQUEST", 400);
    const input = body as { eventId: string; expectedVersion: number };
    if (typeof input.eventId !== "string" || !/^outbox_tngo_enquiry_[A-Za-z0-9_.:-]+$/.test(input.eventId) || input.eventId.length > 128
      || typeof input.expectedVersion !== "number" || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new OdooEnquiryReconciliationError("INVALID_REQUEST", 400);
    }
    const routes = parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON)?.routes.map(route => route.routeId) ?? [];
    if (!routes.length) throw new OdooEnquiryReconciliationError("DELIVERY_UNAVAILABLE", 503);
    const result = await requestOdooEnquiryReconciliation(getD1().withSession("first-primary"), input, auth.actor, routes);
    return Response.json(result, { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch (error) {
    if (error instanceof OdooBridgeBodyError) return apiError(error.code, "Invalid reconciliation request.", error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (error instanceof OdooEnquiryReconciliationError) return apiError(error.code, "The enquiry cannot be reconciled in its current state.", error.status);
    return apiError("DELIVERY_UNAVAILABLE", "Reconciliation is unavailable.", 503);
  }
}
