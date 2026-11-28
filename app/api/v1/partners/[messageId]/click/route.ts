import { getD1 } from "../../../../../../db";
import {
  isPartnerSlot,
  normalizePartnerDestination,
} from "../../../../../../lib/domain/partner-messages";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ messageId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { messageId } = await context.params;
  const url = new URL(request.url);
  const slotKey = url.searchParams.get("slot")?.trim() ?? "";
  const messageVersion = Number(url.searchParams.get("v"));
  if (
    !/^partner_[a-z0-9_-]{3,100}$/.test(messageId) ||
    !isPartnerSlot(slotKey) ||
    !Number.isSafeInteger(messageVersion) ||
    messageVersion < 1
  ) {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
  }

  const now = new Date().toISOString();
  const db = getD1();
  const live = await db
    .prepare(
      `
      SELECT destination_url AS destinationUrl
      FROM partner_messages
      WHERE id = ? AND organization_id = 'org_tngo'
        AND slot_key = ? AND version = ? AND status IN ('active', 'scheduled')
        AND destination_url IS NOT NULL AND deleted_at IS NULL
        AND (starts_at IS NULL OR starts_at <= ?)
        AND (ends_at IS NULL OR ends_at > ?)
      LIMIT 1
    `,
    )
    .bind(messageId, slotKey, messageVersion, now, now)
    .first<{ destinationUrl: string }>();
  const destination = normalizePartnerDestination(live?.destinationUrl);
  if (!live || !destination?.destinationUrl) {
    return apiError("PARTNER_MESSAGE_NOT_LIVE", "The partner message is not live.", 404);
  }

  const rid = requestId(request);
  const dedupeKey = await sha256Hex(`partner-click:${messageId}:${messageVersion}:${rid}`);
  await db
    .prepare(
      `
      INSERT OR IGNORE INTO partner_events
        (id, organization_id, message_id, message_version, slot_key,
         event_type, page_path, request_id, dedupe_key, created_at)
      VALUES (?, 'org_tngo', ?, ?, ?, 'click', '/', ?, ?, ?)
    `,
    )
    .bind(
      `partner_event_${crypto.randomUUID()}`,
      messageId,
      messageVersion,
      slotKey,
      rid,
      dedupeKey,
      now,
    )
    .run();

  return Response.json(
    { destinationUrl: destination.destinationUrl },
    {
      headers: {
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      },
    },
  );
}
