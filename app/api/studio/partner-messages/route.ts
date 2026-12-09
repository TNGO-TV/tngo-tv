import { getD1 } from "../../../../db";
import { validatePartnerMessageInput } from "../../../../lib/domain/partner-messages";
import { sha256Hex } from "../../../../lib/server/crypto";
import {
  type OwnerPartnerMessageRow,
  ownerPartnerMessage,
  ownerPartnerMessageSelect,
} from "../../../../lib/server/partner-messages";
import { apiError, requestId } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { wroteRow } from "../../../../lib/server/d1-changes";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const result = await getD1()
    .prepare(
      `
      ${ownerPartnerMessageSelect}
      WHERE pm.organization_id = ? AND pm.status != 'deleted'
      ORDER BY
        CASE pm.slot_key
          WHEN 'home_after_origin' THEN 1
          WHEN 'home_after_hunting' THEN 2
          ELSE 3
        END,
        pm.position,
        pm.updated_at DESC
    `,
    )
    .bind(auth.organizationId)
    .all<OwnerPartnerMessageRow>();

  return Response.json(
    { messages: result.results.map(ownerPartnerMessage) },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!/^[a-zA-Z0-9:_-]{8,120}$/.test(idempotencyKey)) {
    return apiError("IDEMPOTENCY_KEY_REQUIRED", "A valid idempotency key is required.");
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return apiError("INVALID_JSON", "The request body must be a JSON object.");
  }
  const validated = validatePartnerMessageInput(payload);
  if (!validated.value) return apiError("INVALID_PARTNER_MESSAGE", validated.error);
  const input = validated.value;
  const releaseReview = input.status === "active" || input.status === "scheduled";
  if (releaseReview && payload.publicationConfirmed !== true) {
    return apiError(
      "PUBLICATION_REVIEW_REQUIRED",
      "Review the exact copy, artwork, destination, disclosure and rights before activating or scheduling this revision.",
    );
  }
  const requestSha256 = await sha256Hex(JSON.stringify(input));
  const db = getD1();
  const replay = await db
    .prepare(
      `
      ${ownerPartnerMessageSelect}
      WHERE pm.organization_id = ? AND pm.created_by = ? AND pm.create_idempotency_key = ?
      LIMIT 1
    `,
    )
    .bind(auth.organizationId, auth.actor, idempotencyKey)
    .first<OwnerPartnerMessageRow & { createRequestSha256?: string }>();
  if (replay) {
    const recorded = await db
      .prepare("SELECT create_request_sha256 AS requestSha256 FROM partner_messages WHERE id = ?")
      .bind(replay.id)
      .first<{ requestSha256: string }>();
    if (recorded?.requestSha256 !== requestSha256) {
      return apiError(
        "IDEMPOTENCY_CONFLICT",
        "This retry key was already used with different partner-message content.",
        409,
      );
    }
    return Response.json(
      { message: ownerPartnerMessage(replay), replayed: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (input.desktopAssetId) {
    const asset = await db
      .prepare(
        `
        SELECT id FROM media_assets
        WHERE id = ? AND organization_id = ?
          AND kind = 'partner_banner_image' AND status = 'ready'
        LIMIT 1
      `,
      )
      .bind(input.desktopAssetId, auth.organizationId)
      .first<{ id: string }>();
    if (!asset)
      return apiError("PARTNER_ASSET_NOT_FOUND", "Select a ready first-party banner image.", 404);
  }

  const id = `partner_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const rid = requestId(request);
  const results = await db.batch([
    db
      .prepare(
        `
        INSERT OR IGNORE INTO partner_messages
          (id, organization_id, internal_name, partner_name, disclosure_label,
           headline, body, cta_label, desktop_asset_id, alt_text,
           destination_url, destination_host, slot_key, position,
           presentation_theme, status, starts_at, ends_at,
           create_idempotency_key, create_request_sha256, version,
           created_by, updated_by, created_at, updated_at, archived_at, deleted_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, NULL, NULL
        WHERE EXISTS (
          SELECT 1 FROM organization_memberships
          WHERE organization_id = ? AND user_email = ?
            AND status = 'active' AND role IN ('owner', 'platform_owner')
        )
      `,
      )
      .bind(
        id,
        auth.organizationId,
        input.internalName,
        input.partnerName,
        input.disclosureLabel,
        input.headline,
        input.body,
        input.ctaLabel,
        input.desktopAssetId,
        input.altText,
        input.destinationUrl,
        input.destinationHost,
        input.slotKey,
        input.position,
        input.presentationTheme,
        input.status,
        input.startsAt,
        input.endsAt,
        idempotencyKey,
        requestSha256,
        auth.actor,
        auth.actor,
        now,
        now,
        auth.organizationId,
        auth.actor,
      ),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'partner_message.created', 'partner_message', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM partner_messages
          WHERE id = ? AND organization_id = ?
        )
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        id,
        rid,
        JSON.stringify({
          slotKey: input.slotKey,
          status: input.status,
          publicationReview: releaseReview
            ? {
                version: 1,
                contentSha256: requestSha256,
                rightsConfirmed: true,
                disclosureConfirmed: true,
              }
            : null,
          destinationHost: input.destinationHost,
          assetId: input.desktopAssetId,
        }),
        now,
        id,
        auth.organizationId,
      ),
    db
      .prepare(
        `
        INSERT INTO outbox_events
          (id, organization_id, topic, aggregate_type, aggregate_id,
           payload_json, available_at, attempts, created_at)
        SELECT ?, ?, 'homepage.partner_message.changed', 'partner_message', ?, ?, ?, 0, ?
        WHERE EXISTS (
          SELECT 1 FROM partner_messages
          WHERE id = ? AND organization_id = ?
        )
      `,
      )
      .bind(
        `outbox_${crypto.randomUUID()}`,
        auth.organizationId,
        id,
        JSON.stringify({ messageId: id, version: 1, status: input.status }),
        now,
        now,
        id,
        auth.organizationId,
      ),
  ]);

  const winner = await db
    .prepare(
      `
      SELECT id, create_request_sha256 AS requestSha256
      FROM partner_messages
      WHERE organization_id = ? AND created_by = ? AND create_idempotency_key = ?
      LIMIT 1
    `,
    )
    .bind(auth.organizationId, auth.actor, idempotencyKey)
    .first<{ id: string; requestSha256: string }>();
  if (!winner) {
    const currentAuth = await requireStudioOwner(request);
    if (currentAuth.response) return currentAuth.response;
    return apiError(
      "PARTNER_MESSAGE_CREATE_FAILED",
      "The partner message could not be recorded.",
      500,
    );
  }
  if (winner.requestSha256 !== requestSha256) {
    return apiError(
      "IDEMPOTENCY_CONFLICT",
      "This retry key was already used with different partner-message content.",
      409,
    );
  }
  const createdNow = wroteRow(results[0]) && winner.id === id;
  const created = await db
    .prepare(`${ownerPartnerMessageSelect} WHERE pm.id = ? AND pm.organization_id = ? LIMIT 1`)
    .bind(winner.id, auth.organizationId)
    .first<OwnerPartnerMessageRow>();
  return Response.json(
    {
      message: created ? ownerPartnerMessage(created) : { id: winner.id, version: 1 },
      replayed: !createdNow,
    },
    { status: createdNow ? 201 : 200, headers: { "cache-control": "private, no-store" } },
  );
}
