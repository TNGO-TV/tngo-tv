import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { validOdooBridgeAuthorization } from "../../../../../lib/server/odoo-bridge-auth";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../../lib/server/odoo-bridge-body";
import { acknowledgeOdooEnquiry, reportOdooEnquiryFailure, nextOdooEnquiries, OdooEnquiryDeliveryError, readOdooEnquiry } from "../../../../../lib/server/odoo-enquiry-delivery";
import { parseTngoEnquiryRouting } from "../../../../../lib/server/tngo-enquiry-routing";
import { acknowledgeOdooEnquiryReconciliation, nextOdooEnquiryReconciliations, readOdooEnquiryReconciliation, OdooEnquiryReconciliationError, type ReconciliationReceipt } from "../../../../../lib/server/odoo-enquiry-reconciliation";
import { apiError } from "../../../../../lib/server/request";

export async function POST(request: Request) {
  if (!/^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CRM_TOKEN ?? "")) return apiError("DELIVERY_UNAVAILABLE", "Enquiry delivery is unavailable.", 503);
  if (!validOdooBridgeAuthorization(request, env.TNGO_ODOO_CRM_TOKEN)) return apiError("UNAUTHORIZED", "Bridge authorization is required.", 401);
  try {
    const body = await readOdooBridgeJson(request, 8192);
    if (!body || typeof body !== "object" || Array.isArray(body) || !("operation" in body)) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
    const input = body as Record<string, unknown>;
    const permitted = input.operation === "next" || input.operation === "next-reconciliations" ? ["operation"]
      : input.operation === "read" ? ["operation", "eventId", "expectedVersion"]
      : input.operation === "report-failure" ? ["operation","eventId","expectedVersion","attemptId","phase","code"]
      : input.operation === "ack" ? ["operation", "eventId", "expectedVersion", "sourceSha256", "leadId"]
      : input.operation === "read-reconciliation" ? ["operation", "requestId", "expectedVersion"]
      : input.operation === "ack-reconciliation" ? ["operation", "requestId", "expectedVersion", "sourceSha256", "previousSourceSha256", "previousFingerprint", "currentFingerprint", "outcome", "leadId"] : [];
    if (!permitted.length || Object.keys(input).length !== permitted.length || Object.keys(input).some(key => !permitted.includes(key))) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
    if (input.operation !== "next" && input.operation !== "next-reconciliations"
      && (typeof (String(input.operation).endsWith("-reconciliation") ? input.requestId : input.eventId) !== "string"
        || typeof input.expectedVersion !== "number")) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
    const allowedRouteIds = parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON)?.routes.map(route => route.routeId) ?? [];
    // Begin each machine request on the primary; do not export a stale replica snapshot.
    const db = getD1().withSession("first-primary");
    let result;
    if (input.operation === "next") result = await nextOdooEnquiries(db, allowedRouteIds);
    else if (input.operation === "next-reconciliations") result = await nextOdooEnquiryReconciliations(db, allowedRouteIds);
    else if (input.operation === "read-reconciliation") result = await readOdooEnquiryReconciliation(db, input.requestId as string, input.expectedVersion as number, allowedRouteIds);
    else if (input.operation === "ack-reconciliation") {
      const receipt = { ...input };
      delete receipt.operation;
      result = await acknowledgeOdooEnquiryReconciliation(db, receipt as ReconciliationReceipt, allowedRouteIds);
    }
    else if (input.operation === "read") result = await readOdooEnquiry(db, input.eventId as string, input.expectedVersion as number, allowedRouteIds);
    else if(input.operation==="report-failure"){
      if(typeof input.attemptId!=="string"||typeof input.code!=="string"||!(input.phase==="export"||input.phase==="acknowledgement"))
        throw new OdooEnquiryDeliveryError("INVALID_REQUEST",400);
      result=await reportOdooEnquiryFailure(db,{eventId:input.eventId as string,expectedVersion:input.expectedVersion as number,attemptId:input.attemptId,phase:input.phase,code:input.code},allowedRouteIds);
    }
    else {
      if (typeof input.sourceSha256 !== "string" || typeof input.leadId !== "number") throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
      result = await acknowledgeOdooEnquiry(db, { eventId: input.eventId as string, expectedVersion: input.expectedVersion as number, sourceSha256: input.sourceSha256, leadId: input.leadId }, allowedRouteIds);
    }
    return Response.json(result, { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  } catch (reason) {
    if (reason instanceof OdooBridgeBodyError) return apiError(reason.code, "Invalid bridge request.", reason.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (reason instanceof OdooEnquiryDeliveryError) return apiError(reason.code, "The enquiry delivery request could not be completed.", reason.status);
    if (reason instanceof OdooEnquiryReconciliationError) return apiError(reason.code, "The enquiry reconciliation request could not be completed.", reason.status);
    return apiError("DELIVERY_UNAVAILABLE", "Enquiry delivery is unavailable.", 503);
  }
}
