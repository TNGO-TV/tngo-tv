import { getD1 } from "../../../../db";
import {
  classificationAllowed,
  isContentClassification,
  normalizeSlug,
  requiresSafetyReview,
} from "../../../../lib/domain/content-policy";
import {
  apiError,
  requireActor,
  requireSameOrigin,
  requestId,
} from "../../../../lib/server/request";

type CreateProgramme = {
  channelId?: string;
  title?: string;
  synopsis?: string;
  classification?: string;
  disclosure?: string;
};

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = requireActor(request);
  if (auth.response) return auth.response;

  let payload: CreateProgramme;
  try {
    payload = (await request.json()) as CreateProgramme;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }

  const channelId = payload.channelId?.trim() ?? "";
  const title = payload.title?.trim() ?? "";
  const synopsis = payload.synopsis?.trim() ?? "";
  const classification = payload.classification?.trim() ?? "";
  const disclosure = payload.disclosure?.trim() ?? "";

  if (!channelId || !title || !classification) {
    return apiError(
      "REQUIRED_FIELDS_MISSING",
      "channelId, title and classification are required.",
    );
  }
  if (title.length > 160 || synopsis.length > 2_000 || disclosure.length > 2_000) {
    return apiError("FIELD_TOO_LONG", "One or more fields exceed their maximum length.");
  }
  if (!isContentClassification(classification)) {
    return apiError("INVALID_CLASSIFICATION", "The content classification is not supported.");
  }

  const db = getD1();
  const channel = await db
    .prepare(`
      SELECT c.id, c.organization_id AS organizationId, c.channel_type AS channelType
      FROM channels c
      JOIN organization_memberships m ON m.organization_id = c.organization_id
      WHERE c.id = ? AND m.user_email = ? AND m.status = 'active'
      LIMIT 1
    `)
    .bind(channelId, auth.actor)
    .first<{ id: string; organizationId: string; channelType: string }>();

  if (!channel) {
    return apiError("CHANNEL_NOT_FOUND", "The channel is unavailable to this account.", 404);
  }
  if (!classificationAllowed(channel.channelType, classification)) {
    return apiError(
      "CLASSIFICATION_FORBIDDEN",
      "That channel cannot publish content under the selected editorial classification.",
      403,
    );
  }

  const slug = normalizeSlug(title);
  if (!slug) return apiError("INVALID_TITLE", "The title cannot produce a valid slug.");

  const existing = await db
    .prepare("SELECT id FROM programmes WHERE channel_id = ? AND slug = ? LIMIT 1")
    .bind(channelId, slug)
    .first<{ id: string }>();
  if (existing) {
    return apiError(
      "PROGRAMME_ALREADY_EXISTS",
      "A programme with this title already exists in the selected channel.",
      409,
    );
  }

  const id = `programme_${crypto.randomUUID()}`;
  const auditId = `audit_${crypto.randomUUID()}`;
  const outboxId = `outbox_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const rid = requestId(request);
  const initialReview = requiresSafetyReview(classification)
    ? "safety_review_required"
    : "editorial_review_required";

  await db.batch([
    db
      .prepare(`
        INSERT INTO programmes
          (id, organization_id, channel_id, slug, title, synopsis,
           classification, status, rights_confirmed, disclosure, version,
           created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        id,
        channel.organizationId,
        channelId,
        slug,
        title,
        synopsis,
        classification,
        "draft",
        0,
        disclosure,
        1,
        auth.actor,
        now,
        now,
      ),
    db
      .prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        auditId,
        channel.organizationId,
        auth.actor,
        "programme.created",
        "programme",
        id,
        rid,
        JSON.stringify({ classification, channelId, initialReview }),
        now,
      ),
    db
      .prepare(`
        INSERT INTO outbox_events
          (id, organization_id, topic, aggregate_type, aggregate_id,
           payload_json, available_at, attempts, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        outboxId,
        channel.organizationId,
        "catalog.programme.created",
        "programme",
        id,
        JSON.stringify({ programmeId: id, channelId }),
        now,
        0,
        now,
      ),
  ]);

  return Response.json(
    {
      programme: {
        id,
        channelId,
        slug,
        title,
        synopsis,
        classification,
        status: "draft",
        disclosure,
        version: 1,
      },
    },
    { status: 201 },
  );
}
