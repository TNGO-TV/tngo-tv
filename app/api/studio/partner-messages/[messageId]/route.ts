import { getD1 } from "../../../../../db";
import { sha256Hex } from "../../../../../lib/server/crypto";
import { validatePartnerMessageInput } from "../../../../../lib/domain/partner-messages";
import {
  type OwnerPartnerMessageRow,
  ownerPartnerMessage,
  ownerPartnerMessageSelect,
} from "../../../../../lib/server/partner-messages";
import { apiError, requestId } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { wroteRow } from "../../../../../lib/server/d1-changes";

type RouteContext = { params: Promise<{ messageId: string }> };

function supportedId(value: string) {
  return /^partner_[a-z0-9_-]{3,100}$/.test(value);
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const { messageId } = await context.params;
  if (!supportedId(messageId)) {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
  }
  const row = await getD1()
    .prepare(`${ownerPartnerMessageSelect} WHERE pm.id = ? AND pm.organization_id = ? LIMIT 1`)
    .bind(messageId, auth.organizationId)
    .first<OwnerPartnerMessageRow>();
  if (!row || row.status === "deleted") {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
  }
  return Response.json(
    { message: ownerPartnerMessage(row) },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { messageId } = await context.params;
  if (!supportedId(messageId)) {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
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
  const expectedVersion = Number(payload.version);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return apiError("VERSION_REQUIRED", "The current partner-message version is required.");
  }

  const db = getD1();
  const current = await db
    .prepare(`${ownerPartnerMessageSelect} WHERE pm.id = ? AND pm.organization_id = ? LIMIT 1`)
    .bind(messageId, auth.organizationId)
    .first<OwnerPartnerMessageRow>();
  if (!current || current.status === "deleted") {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
  }
  if (Number(current.version) !== expectedVersion) {
    return apiError(
      "VERSION_CONFLICT",
      "This partner message changed in another session. Reload before saving again.",
      409,
    );
  }

  const candidate: Record<string, unknown> = {
    internalName: provided(payload, "internalName", current.internalName),
    partnerName: provided(payload, "partnerName", current.partnerName),
    disclosureLabel: provided(payload, "disclosureLabel", current.disclosureLabel),
    headline: provided(payload, "headline", current.headline),
    body: provided(payload, "body", current.body),
    ctaLabel: provided(payload, "ctaLabel", current.ctaLabel),
    desktopAssetId: provided(payload, "desktopAssetId", current.desktopAssetId),
    altText: provided(payload, "altText", current.altText),
    destinationUrl: provided(payload, "destinationUrl", current.destinationUrl),
    slotKey: provided(payload, "slotKey", current.slotKey),
    position: provided(payload, "position", Number(current.position)),
    presentationTheme: provided(payload, "presentationTheme", current.presentationTheme),
    status: provided(payload, "status", current.status),
    startsAt: provided(payload, "startsAt", current.startsAt),
    endsAt: provided(payload, "endsAt", current.endsAt),
  };
  const validated = validatePartnerMessageInput(candidate);
  if (!validated.value) return apiError("INVALID_PARTNER_MESSAGE", validated.error);
  const input = validated.value;
  const releaseReview = input.status === "active" || input.status === "scheduled";
  if (releaseReview && payload.publicationConfirmed !== true) {
    return apiError(
      "PUBLICATION_REVIEW_REQUIRED",
      "Review the exact copy, artwork, destination, disclosure and rights before activating or scheduling this revision.",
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

  const now = new Date().toISOString();
  const nextVersion = expectedVersion + 1;
  const reviewedContentSha256 = releaseReview ? await sha256Hex(JSON.stringify(input)) : null;
  const action = lifecycleAction(current.status, input.status);
  const archivedAt = input.status === "archived" ? now : null;
  const rid = requestId(request);
  const results = await db.batch([
    db
      .prepare(
        `
        UPDATE partner_messages SET
          internal_name = ?, partner_name = ?, disclosure_label = ?,
          headline = ?, body = ?, cta_label = ?, desktop_asset_id = ?, alt_text = ?,
          destination_url = ?, destination_host = ?, slot_key = ?, position = ?,
          presentation_theme = ?, status = ?, starts_at = ?, ends_at = ?,
          version = ?, updated_by = ?, updated_at = ?, archived_at = ?
        WHERE id = ? AND organization_id = ? AND version = ? AND status != 'deleted'
          AND EXISTS (
            SELECT 1 FROM organization_memberships om
            WHERE om.organization_id = partner_messages.organization_id AND om.user_email = ?
              AND om.status = 'active' AND om.role IN ('owner', 'platform_owner')
          )
      `,
      )
      .bind(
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
        nextVersion,
        auth.actor,
        now,
        archivedAt,
        messageId,
        auth.organizationId,
        expectedVersion,
        auth.actor,
      ),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, ?, 'partner_message', ?, ?, ?, ?
        WHERE changes() = 1 AND EXISTS (
          SELECT 1 FROM partner_messages
          WHERE id = ? AND organization_id = ? AND version = ? AND updated_at = ?
        )
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        action,
        messageId,
        rid,
        JSON.stringify({
          fromStatus: current.status,
          toStatus: input.status,
          slotKey: input.slotKey,
          destinationHost: input.destinationHost,
          assetId: input.desktopAssetId,
          version: nextVersion,
          publicationReview: releaseReview
            ? {
                version: nextVersion,
                contentSha256: reviewedContentSha256,
                rightsConfirmed: true,
                disclosureConfirmed: true,
              }
            : null,
        }),
        now,
        messageId,
        auth.organizationId,
        nextVersion,
        now,
      ),
    db
      .prepare(
        `
        INSERT INTO outbox_events
          (id, organization_id, topic, aggregate_type, aggregate_id,
           payload_json, available_at, attempts, created_at)
        SELECT ?, ?, 'homepage.partner_message.changed', 'partner_message', ?, ?, ?, 0, ?
        WHERE changes() = 1 AND EXISTS (
          SELECT 1 FROM partner_messages
          WHERE id = ? AND organization_id = ? AND version = ? AND updated_at = ?
        )
      `,
      )
      .bind(
        `outbox_${crypto.randomUUID()}`,
        auth.organizationId,
        messageId,
        JSON.stringify({ messageId, version: nextVersion, status: input.status }),
        now,
        now,
        messageId,
        auth.organizationId,
        nextVersion,
        now,
      ),
  ]);
  if (!wroteRow(results[0])) {
    const currentAuth = await requireStudioOwner(request);
    if (currentAuth.response) return currentAuth.response;
    return apiError(
      "VERSION_CONFLICT",
      "This partner message changed in another session. Reload before saving again.",
      409,
    );
  }

  const updated = await db
    .prepare(`${ownerPartnerMessageSelect} WHERE pm.id = ? AND pm.organization_id = ? LIMIT 1`)
    .bind(messageId, auth.organizationId)
    .first<OwnerPartnerMessageRow>();
  return Response.json(
    { message: updated ? ownerPartnerMessage(updated) : { id: messageId, version: nextVersion } },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { messageId } = await context.params;
  if (!supportedId(messageId)) {
    return apiError("PARTNER_MESSAGE_NOT_FOUND", "The partner message was not found.", 404);
  }

  let payload: Record<string, unknown> = {};
  try {
    const body = await request.text();
    payload = body ? (JSON.parse(body) as Record<string, unknown>) : {};
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return apiError("INVALID_JSON", "The request body must be a JSON object.");
  }
  const expectedVersion = Number(payload.version);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return apiError("VERSION_REQUIRED", "The current partner-message version is required.");
  }

  const db = getD1();
  const now = new Date().toISOString();
  const nextVersion = expectedVersion + 1;
  const rid = requestId(request);
  const results = await db.batch([
    db
      .prepare(
        `
        UPDATE partner_messages SET
          status = 'deleted', version = ?, updated_by = ?, updated_at = ?, deleted_at = ?
        WHERE id = ? AND organization_id = ? AND version = ? AND status != 'deleted'
          AND EXISTS (
            SELECT 1 FROM organization_memberships om
            WHERE om.organization_id = partner_messages.organization_id AND om.user_email = ?
              AND om.status = 'active' AND om.role IN ('owner', 'platform_owner')
          )
      `,
      )
      .bind(
        nextVersion,
        auth.actor,
        now,
        now,
        messageId,
        auth.organizationId,
        expectedVersion,
        auth.actor,
      ),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'partner_message.deleted', 'partner_message', ?, ?, ?, ?
        WHERE changes() = 1 AND EXISTS (
          SELECT 1 FROM partner_messages
          WHERE id = ? AND organization_id = ? AND version = ? AND deleted_at = ?
        )
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        messageId,
        rid,
        JSON.stringify({ recoverable: true, version: nextVersion }),
        now,
        messageId,
        auth.organizationId,
        nextVersion,
        now,
      ),
    db
      .prepare(
        `
        INSERT INTO outbox_events
          (id, organization_id, topic, aggregate_type, aggregate_id,
           payload_json, available_at, attempts, created_at)
        SELECT ?, ?, 'homepage.partner_message.changed', 'partner_message', ?, ?, ?, 0, ?
        WHERE changes() = 1 AND EXISTS (
          SELECT 1 FROM partner_messages
          WHERE id = ? AND organization_id = ? AND version = ? AND deleted_at = ?
        )
      `,
      )
      .bind(
        `outbox_${crypto.randomUUID()}`,
        auth.organizationId,
        messageId,
        JSON.stringify({ messageId, version: nextVersion, status: "deleted" }),
        now,
        now,
        messageId,
        auth.organizationId,
        nextVersion,
        now,
      ),
  ]);
  if (!wroteRow(results[0])) {
    const currentAuth = await requireStudioOwner(request);
    if (currentAuth.response) return currentAuth.response;
    return apiError(
      "VERSION_CONFLICT",
      "This partner message changed or was already deleted. Reload before trying again.",
      409,
    );
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

function provided(payload: Record<string, unknown>, key: string, fallback: unknown) {
  return Object.prototype.hasOwnProperty.call(payload, key) ? payload[key] : fallback;
}

function lifecycleAction(previous: string, next: string) {
  if (previous === next) return "partner_message.updated";
  const actions: Record<string, string> = {
    active: "partner_message.activated",
    scheduled: "partner_message.scheduled",
    paused: "partner_message.paused",
    archived: "partner_message.archived",
    draft: "partner_message.returned_to_draft",
  };
  return actions[next] ?? "partner_message.updated";
}
