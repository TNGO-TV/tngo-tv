import { getD1 } from "../../../../../db";
import { loadMediaReviewPayload } from "../../../../../lib/server/media-review";
import { apiError, requestId } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { wroteRow } from "../../../../../lib/server/d1-changes";

type RouteContext = { params: Promise<{ mediaId: string }> };

const allowedKeys = new Set([
  "expectedVersion",
  "curatedTitle",
  "curatedSynopsis",
  "channelSection",
  "displayOrder",
  "cardArtworkPath",
  "status",
]);
const editableKeys = new Set([
  "curatedTitle",
  "curatedSynopsis",
  "channelSection",
  "displayOrder",
  "cardArtworkPath",
  "status",
]);

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { mediaId } = await context.params;
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(mediaId)) {
    return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  }

  const body = await readEditorialPayload(request);
  if (body.response) return body.response;
  const payload = body.payload;
  const keys = Object.keys(payload);
  if (keys.some((key) => !allowedKeys.has(key)) || !keys.some((key) => editableKeys.has(key))) {
    return apiError("INVALID_EDITORIAL_PATCH", "Send only supported editorial fields.");
  }
  const expectedVersion = Number(payload.expectedVersion);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
    return apiError(
      "EDITORIAL_VERSION_REQUIRED",
      "Refresh this film before saving its presentation.",
    );
  }

  const currentPayload = await loadMediaReviewPayload(auth.organizationId, mediaId);
  const current = currentPayload.items[0];
  const channelChoices =
    current && currentPayload.channels.find((channel) => channel.slug === current.channel.slug);
  if (!current || !channelChoices) {
    return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  }
  if (current.release.automaticPublish || current.release.automaticSyndication) {
    return apiError(
      "AUTOMATIC_RELEASE_FORBIDDEN",
      "Automatic publishing and syndication must remain disabled.",
      409,
    );
  }
  if (current.editorial.version !== expectedVersion) {
    return apiError(
      "EDITORIAL_VERSION_CONFLICT",
      "This film changed in another session. Refresh the review desk before saving.",
      409,
    );
  }

  const curatedTitle = normalizeTitle(
    payload.curatedTitle === undefined ? current.editorial.curatedTitle : payload.curatedTitle,
  );
  if (!curatedTitle) {
    return apiError(
      "EDITORIAL_TITLE_INVALID",
      "Enter a public title between 1 and 160 characters.",
    );
  }
  const curatedSynopsis = normalizeSynopsis(
    payload.curatedSynopsis === undefined
      ? current.editorial.curatedSynopsis
      : payload.curatedSynopsis,
  );
  if (curatedSynopsis === null) {
    return apiError("EDITORIAL_SYNOPSIS_INVALID", "Keep the synopsis within 4,000 characters.");
  }
  const channelSection = normalizeSingleLine(
    payload.channelSection === undefined
      ? current.editorial.channelSection
      : payload.channelSection,
    80,
  );
  if (!channelSection || !channelChoices.sectionOptions.includes(channelSection)) {
    return apiError(
      "EDITORIAL_SECTION_INVALID",
      "Choose a section configured for this brand channel.",
    );
  }
  const displayOrder = Number(
    payload.displayOrder === undefined ? current.editorial.displayOrder : payload.displayOrder,
  );
  if (!Number.isSafeInteger(displayOrder) || displayOrder < 0 || displayOrder > 9_999) {
    return apiError(
      "EDITORIAL_DISPLAY_ORDER_INVALID",
      "Display order must be a whole number from 0 to 9,999.",
    );
  }
  const cardArtworkPath =
    typeof (payload.cardArtworkPath === undefined
      ? current.editorial.cardArtworkPath
      : payload.cardArtworkPath) === "string"
      ? String(payload.cardArtworkPath ?? current.editorial.cardArtworkPath)
      : "";
  if (!channelChoices.artworkOptions.some((option) => option.path === cardArtworkPath)) {
    return apiError(
      "EDITORIAL_ARTWORK_INVALID",
      "Choose authentic artwork supplied for this brand.",
    );
  }
  if (!Object.prototype.hasOwnProperty.call(payload, "status")) {
    return apiError("EDITORIAL_STATUS_INVALID", "Choose draft or approved curation explicitly.");
  }
  const statusValue = payload.status;
  if (statusValue !== "draft" && statusValue !== "approved") {
    return apiError("EDITORIAL_STATUS_INVALID", "Choose draft or approved curation.");
  }
  const status = statusValue;

  if (
    current.editorial.version > 0 &&
    curatedTitle === current.editorial.curatedTitle &&
    curatedSynopsis === current.editorial.curatedSynopsis &&
    channelSection === current.editorial.channelSection &&
    displayOrder === current.editorial.displayOrder &&
    cardArtworkPath === current.editorial.cardArtworkPath &&
    status === current.editorial.status
  ) {
    return apiError(
      "INVALID_EDITORIAL_PATCH",
      "Change at least one editorial field before saving.",
    );
  }

  const db = getD1();
  const now = new Date().toISOString();
  const nextVersion = expectedVersion + 1;
  const editorialId = `editorial_${crypto.randomUUID()}`;
  const approvedBy = status === "approved" ? auth.actor : null;
  const approvedAt = status === "approved" ? now : null;
  const disclosure = "Brand-supplied channel artwork";
  const changes = await db.batch([
    db
      .prepare(
        `
        INSERT INTO official_channel_media_editorial_versions
          (id, media_id, version, curated_title, curated_synopsis, channel_section,
           display_order, card_artwork_path, artwork_disclosure, status, created_by,
           approved_by, approved_at, created_at)
        SELECT ?, media.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        FROM official_channel_media media
        JOIN channels channel
          ON channel.id = media.channel_id
         AND channel.organization_id = media.organization_id
        WHERE media.id = ? AND media.organization_id = ?
          AND media.media_kind = 'video'
          AND media.inclusion_status IN ('included_private', 'included_public')
          AND media.automatic_publish = 0 AND media.automatic_syndication = 0
          AND channel.slug = ?
          AND channel.channel_type = 'manufacturer'
          AND channel.verification_status = 'verified'
          AND channel.publishing_status = 'active'
          AND ? = COALESCE((
            SELECT MAX(version)
            FROM official_channel_media_editorial_versions
            WHERE media_id = media.id
          ), 0)
      `,
      )
      .bind(
        editorialId,
        nextVersion,
        curatedTitle,
        curatedSynopsis,
        channelSection,
        displayOrder,
        cardArtworkPath,
        disclosure,
        status,
        auth.actor,
        approvedBy,
        approvedAt,
        now,
        mediaId,
        auth.organizationId,
        current.channel.slug,
        expectedVersion,
      ),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, ?, 'official_channel_media', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM official_channel_media_editorial_versions
          WHERE id = ? AND media_id = ? AND version = ?
        )
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        status === "approved"
          ? "official_media.curation_approved"
          : "official_media.curation_saved",
        mediaId,
        requestId(request),
        JSON.stringify({
          editorialVersion: nextVersion,
          status,
          releaseStateUnchanged: true,
          automaticPublish: false,
          automaticSyndication: false,
        }),
        now,
        editorialId,
        mediaId,
        nextVersion,
      ),
  ]);
  if (!wroteRow(changes[0])) {
    return apiError(
      "EDITORIAL_VERSION_CONFLICT",
      "This film changed in another session. Refresh the review desk before saving.",
      409,
    );
  }

  const updatedPayload = await loadMediaReviewPayload(auth.organizationId, mediaId);
  const item = updatedPayload.items[0];
  if (!item) {
    return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  }
  return Response.json({ item }, { headers: { "cache-control": "no-store" } });
}

function normalizeTitle(value: unknown) {
  return normalizeSingleLine(value, 160);
}

function normalizeSingleLine(value: unknown, maximum: number) {
  if (typeof value !== "string") return "";
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.length >= 1 && normalized.length <= maximum ? normalized : "";
}

function normalizeSynopsis(value: unknown) {
  if (typeof value !== "string") return null;
  const normalized = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim();
  return normalized.length <= 4_000 ? normalized : null;
}

async function readEditorialPayload(
  request: Request,
): Promise<
  { payload: Record<string, unknown>; response: null } | { payload: null; response: Response }
> {
  const maximumBytes = 12_000;
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    return {
      payload: null,
      response: apiError("INVALID_EDITORIAL_PATCH", "The editorial update is too large.", 413),
    };
  }
  if (!request.body) {
    return { payload: null, response: apiError("INVALID_JSON", "A JSON object is required.") };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        return {
          payload: null,
          response: apiError("INVALID_EDITORIAL_PATCH", "The editorial update is too large.", 413),
        };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    return { payload: parsed as Record<string, unknown>, response: null };
  } catch {
    return {
      payload: null,
      response: apiError("INVALID_JSON", "The request body must be a JSON object."),
    };
  }
}
