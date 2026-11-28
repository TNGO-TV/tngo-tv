import { getD1 } from "../../../../../../db";
import { isPartnerSlot } from "../../../../../../lib/domain/partner-messages";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requireSameOrigin, requestId } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ messageId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { messageId } = await context.params;
  if (!/^partner_[a-z0-9_-]{3,100}$/.test(messageId)) {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
  const slotKey = typeof payload.slotKey === "string" ? payload.slotKey.trim() : "";
  const messageVersion = Number(payload.messageVersion);
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(sessionId) || !isPartnerSlot(slotKey)) {
    return apiError("INVALID_IMPRESSION", "The impression record is invalid.");
  }
  if (!Number.isSafeInteger(messageVersion) || messageVersion < 1) {
    return apiError("INVALID_IMPRESSION", "The impression version is invalid.");
  }

  const now = new Date().toISOString();
  const db = getD1();
  const live = await db
    .prepare(
      `
      SELECT id
      FROM partner_messages
      WHERE id = ? AND organization_id = 'org_tngo'
        AND slot_key = ? AND version = ? AND status IN ('active', 'scheduled')
        AND deleted_at IS NULL
        AND (starts_at IS NULL OR starts_at <= ?)
        AND (ends_at IS NULL OR ends_at > ?)
      LIMIT 1
    `,
    )
    .bind(messageId, slotKey, messageVersion, now, now)
    .first<{ id: string }>();
  if (!live) {
    return apiError("PARTNER_MESSAGE_NOT_LIVE", "The partner message is not live.", 404);
  }

  const dedupeKey = await sha256Hex(
    `partner-impression:${messageId}:${messageVersion}:${slotKey}:${sessionId}`,
  );
  await db
    .prepare(
      `
      INSERT OR IGNORE INTO partner_events
        (id, organization_id, message_id, message_version, slot_key,
         event_type, page_path, request_id, dedupe_key, created_at)
      VALUES (?, 'org_tngo', ?, ?, ?, 'impression', '/', ?, ?, ?)
    `,
    )
    .bind(
      `partner_event_${crypto.randomUUID()}`,
      messageId,
      messageVersion,
      slotKey,
      requestId(request),
      dedupeKey,
      now,
    )
    .run();
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
