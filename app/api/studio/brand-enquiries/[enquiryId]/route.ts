import { getD1 } from "../../../../../db";
import { apiError, requestId } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ enquiryId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { enquiryId } = await context.params;
  let payload: { status?: string; expectedVersion?: number };
  try {
    payload = (await request.json()) as { status?: string; expectedVersion?: number };
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const status = payload.status?.trim() ?? "";
  if (!new Set(["reviewed", "forwarded", "closed", "spam"]).has(status)) {
    return apiError("ENQUIRY_STATUS_INVALID", "Choose a supported enquiry status.");
  }
  const expectedVersion = Number(payload.expectedVersion);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return apiError("ENQUIRY_VERSION_REQUIRED", "Refresh the enquiry before updating it.");
  }
  const db = getD1();
  const current = await db
    .prepare(`
      SELECT status, version FROM brand_enquiries
      WHERE id = ? AND organization_id = ? LIMIT 1
    `)
    .bind(enquiryId, auth.organizationId)
    .first<{ status: string; version: number }>();
  if (!current) return apiError("ENQUIRY_NOT_FOUND", "The enquiry was not found.", 404);
  if (current.version !== expectedVersion) {
    return apiError("ENQUIRY_VERSION_CONFLICT", "This enquiry changed. Refresh and try again.", 409);
  }
  const now = new Date().toISOString();
  try {
    // D1 batches are transactional. Record the version being changed before the
    // update so a losing compare-and-swap cannot produce a spurious audit event.
    const results = await db.batch([
      db.prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'brand_enquiry.status_changed', 'brand_enquiry', ?, ?, ?, ?
        FROM brand_enquiries
        WHERE id = ? AND organization_id = ? AND version = ?
      `).bind(
        `audit_${crypto.randomUUID()}`, auth.organizationId, auth.actor,
        enquiryId, requestId(request),
        JSON.stringify({ fromStatus: current.status, toStatus: status }), now,
        enquiryId, auth.organizationId, expectedVersion,
      ),
      db.prepare(`
        UPDATE brand_enquiries
        SET status = ?, version = version + 1, handled_by = ?, handled_at = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND version = ?
      `).bind(status, auth.actor, now, now, enquiryId, auth.organizationId, expectedVersion),
    ]);
    if (Number(results[1]?.meta.changes ?? 0) !== 1) {
      return apiError("ENQUIRY_VERSION_CONFLICT", "This enquiry changed. Refresh and try again.", 409);
    }
  } catch {
    return apiError("ENQUIRY_SAVE_FAILED", "The enquiry could not be updated safely. Refresh and retry.", 503);
  }
  return Response.json(
    { enquiry: { id: enquiryId, status, version: expectedVersion + 1 } },
    { headers: { "cache-control": "private, no-store" } },
  );
}
