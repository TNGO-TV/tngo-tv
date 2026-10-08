import { getD1 } from "../../../../../db";
import { apiError, requestId } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ enquiryId: string }> };
type CurrentEnquiry = { status: string; version: number; consentConfirmed: number; hasTngoDelivery: number; hasPendingReconciliation: number };

const pendingReconciliation = `EXISTS (SELECT 1 FROM outbox_events event
  WHERE event.organization_id=brand_enquiries.organization_id AND event.aggregate_id=brand_enquiries.id
    AND event.aggregate_type='brand_enquiry' AND event.topic='tngo.enquiry.reconcile' AND event.processed_at IS NULL)`;
const reconciliationPending = () => apiError("ENQUIRY_RECONCILIATION_PENDING", "Finish the pending enquiry reconciliation before reviewing or forwarding it again. You can still close it or mark it as spam.", 409);

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { enquiryId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some(key => !["status", "expectedVersion"].includes(key))) {
    return apiError("ENQUIRY_REQUEST_INVALID", "Provide only the enquiry status and expected version.");
  }
  const payload = body as Record<string, unknown>;
  const status = payload.status;
  if (typeof status !== "string" || !["reviewed", "forwarded", "closed", "spam"].includes(status)) {
    return apiError("ENQUIRY_STATUS_INVALID", "Choose a supported enquiry status.");
  }
  const expectedVersion = payload.expectedVersion;
  if (typeof expectedVersion !== "number" || !Number.isSafeInteger(expectedVersion)
    || expectedVersion < 1 || expectedVersion >= Number.MAX_SAFE_INTEGER) {
    return apiError("ENQUIRY_VERSION_REQUIRED", "Refresh the enquiry before updating it.");
  }
  try {
    const db = getD1().withSession("first-primary");
    const current = await db.prepare(`
      SELECT enquiry.status, enquiry.version, enquiry.consent_confirmed AS consentConfirmed,
        (EXISTS (SELECT 1 FROM audit_events audit
          WHERE audit.organization_id=enquiry.organization_id AND audit.entity_id=enquiry.id
            AND audit.entity_type='brand_enquiry' AND audit.action='brand_enquiry.tngo_route_confirmed')
        OR EXISTS (SELECT 1 FROM outbox_events event
          WHERE event.organization_id=enquiry.organization_id AND event.aggregate_id=enquiry.id
            AND event.aggregate_type='brand_enquiry' AND event.topic='tngo.enquiry.export')) AS hasTngoDelivery,
        EXISTS (SELECT 1 FROM outbox_events event
          WHERE event.organization_id=enquiry.organization_id AND event.aggregate_id=enquiry.id
            AND event.aggregate_type='brand_enquiry' AND event.topic='tngo.enquiry.reconcile'
            AND event.processed_at IS NULL) AS hasPendingReconciliation
      FROM brand_enquiries enquiry WHERE enquiry.id=? AND enquiry.organization_id=? LIMIT 1
    `).bind(enquiryId, auth.organizationId).first<CurrentEnquiry>();
    if (!current) return apiError("ENQUIRY_NOT_FOUND", "The enquiry was not found.", 404);
    if (current.version !== expectedVersion) {
      return apiError("ENQUIRY_VERSION_CONFLICT", "This enquiry changed. Refresh and try again.", 409);
    }
    const advancesEligibleStatus = status === "reviewed" || status === "forwarded";
    if (advancesEligibleStatus && current.hasPendingReconciliation) return reconciliationPending();
    const now = new Date().toISOString();
    const auditId = `audit_${crypto.randomUUID()}`;
    const nextVersion = expectedVersion + 1;
    const auditPayload = JSON.stringify({ fromStatus: current.status, toStatus: status, fromVersion: expectedVersion, toVersion: nextVersion });
    // The update requires its exact audit, and the final guard rolls back an audit
    // whose update was suppressed. Losing the version comparison writes neither.
    const results = await db.batch([
      db.prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'brand_enquiry.status_changed', 'brand_enquiry', ?, ?, ?, ?
        FROM brand_enquiries
        WHERE id = ? AND organization_id = ? AND version = ? AND status = ? AND consent_confirmed = ?
          AND (? IN ('closed','spam') OR NOT ${pendingReconciliation})
      `).bind(
        auditId, auth.organizationId, auth.actor,
        enquiryId, requestId(request), auditPayload, now,
        enquiryId, auth.organizationId, expectedVersion, current.status, current.consentConfirmed, status,
      ),
      db.prepare(`
        UPDATE brand_enquiries
        SET status = ?, version = version + 1, handled_by = ?, handled_at = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND version = ? AND status = ? AND consent_confirmed = ?
          AND (? IN ('closed','spam') OR NOT ${pendingReconciliation})
          AND EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id=?
            AND action='brand_enquiry.status_changed' AND entity_type='brand_enquiry' AND entity_id=?
            AND actor_email=? AND payload_json=? AND created_at=?)
      `).bind(status, auth.actor, now, now, enquiryId, auth.organizationId, expectedVersion, current.status, current.consentConfirmed, status,
        auditId, auth.organizationId, enquiryId, auth.actor, auditPayload, now),
      db.prepare(`
        SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id=?)
          OR EXISTS (SELECT 1 FROM brand_enquiries WHERE id=? AND organization_id=?
            AND status=? AND version=? AND handled_by=? AND handled_at=? AND updated_at=?)
          THEN 1 ELSE json('') END AS complete
      `).bind(auditId, auth.organizationId, enquiryId, auth.organizationId, status, nextVersion, auth.actor, now, now),
    ]);
    if (results.some(result => !result.success)) throw new Error("Enquiry transaction failed");
    if (Number(results[1]?.meta?.changes ?? 0) !== 1) {
      if (advancesEligibleStatus) {
        const pending = await db.prepare(`SELECT id FROM brand_enquiries WHERE id=? AND organization_id=? AND ${pendingReconciliation}`)
          .bind(enquiryId, auth.organizationId).first();
        if (pending) return reconciliationPending();
      }
      return apiError("ENQUIRY_VERSION_CONFLICT", "This enquiry changed. Refresh and try again.", 409);
    }
    // This state is an owner-facing hold, never authorization to reroute, retry or
    // acknowledge a delivery. Preserve the original proof/event and exporter journal.
    const deliveryState = !current.hasTngoDelivery ? "not_applicable"
      : current.consentConfirmed !== 1 || status === "closed" || status === "spam" ? "blocked"
      : "held_reconciliation_required";
    return Response.json(
      { enquiry: { id: enquiryId, status, version: nextVersion, deliveryState } },
      { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } },
    );
  } catch {
    return apiError("ENQUIRY_SAVE_FAILED", "The enquiry could not be updated safely. Refresh and retry.", 503);
  }
}
