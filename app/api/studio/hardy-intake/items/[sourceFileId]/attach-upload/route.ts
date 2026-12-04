import { getD1 } from "../../../../../../../db";
import {
  HARDY_CHANNEL_ID,
  HARDY_SOURCE_ID,
} from "../../../../../../../lib/server/hardy-drive-intake";
import { apiError, requestId } from "../../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ sourceFileId: string }> };

type IntakeItem = {
  id: string;
  title: string;
  mimeType: string;
  byteSize: number | null;
  status: string;
  archiveAssetId: string | null;
};

type CompletedUpload = {
  id: string;
  assetId: string;
  status: string;
  assetStatus: string;
  channelId: string;
  mimeType: string;
  byteSize: number;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { sourceFileId } = await context.params;

  let payload: { uploadId?: string };
  try {
    payload = (await request.json()) as { uploadId?: string };
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const uploadId = payload.uploadId?.trim() ?? "";
  if (!sourceFileId || !uploadId) {
    return apiError(
      "INTAKE_ATTACHMENT_REQUIRED",
      "A Drive manifest item and completed upload are required.",
    );
  }

  const db = getD1();
  const item = await db
    .prepare(
      `
      SELECT di.id, di.title, di.mime_type AS mimeType, di.byte_size AS byteSize,
             di.status, di.archive_asset_id AS archiveAssetId
      FROM drive_intake_items di
      JOIN drive_intake_sources ds ON ds.id = di.source_id
      WHERE di.source_id = ? AND di.source_file_id = ?
        AND ds.organization_id = ? AND ds.channel_id = ?
        AND ds.access_mode = 'read_only' AND ds.archive_visibility = 'private'
        AND ds.imported_content_status = 'draft_only'
        AND ds.automatic_publish = 0 AND ds.automatic_syndication = 0
      LIMIT 1
    `,
    )
    .bind(HARDY_SOURCE_ID, sourceFileId, auth.organizationId, HARDY_CHANNEL_ID)
    .first<IntakeItem>();
  if (!item)
    return apiError(
      "DRIVE_INTAKE_ITEM_NOT_FOUND",
      "The allowlisted Drive item was not found.",
      404,
    );

  const upload = await db
    .prepare(
      `
      SELECT mu.id, mu.asset_id AS assetId, mu.status, ma.status AS assetStatus,
             mu.channel_id AS channelId, mu.mime_type AS mimeType, mu.byte_size AS byteSize
      FROM media_uploads mu
      JOIN media_assets ma ON ma.id = mu.asset_id
      WHERE mu.id = ? AND mu.organization_id = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<CompletedUpload>();
  if (!upload)
    return apiError("UPLOAD_NOT_FOUND", "The private archive upload was not found.", 404);
  if (upload.channelId !== HARDY_CHANNEL_ID) {
    return apiError(
      "UPLOAD_CHANNEL_MISMATCH",
      "Only a Hardy channel upload can be attached to this manifest item.",
      409,
    );
  }
  if (upload.status !== "archive_validated" || upload.assetStatus !== "archive_validated") {
    return apiError("UPLOAD_NOT_ARCHIVED", "Complete private R2 archive validation first.", 409);
  }
  if (upload.mimeType !== item.mimeType || upload.byteSize !== item.byteSize) {
    return apiError(
      "SOURCE_IDENTITY_MISMATCH",
      "The uploaded bytes do not match the manifest MIME type and size.",
      409,
    );
  }
  if (item.archiveAssetId) {
    if (item.archiveAssetId !== upload.assetId) {
      return apiError(
        "DRIVE_ITEM_ALREADY_ATTACHED",
        "This Drive item is already linked to another private archive asset.",
        409,
      );
    }
    return Response.json({ item: { ...item, status: "copied_draft_unverified" }, replayed: true });
  }

  const run = await db
    .prepare(
      `
      SELECT id FROM drive_intake_runs
      WHERE source_id = ?
      ORDER BY created_at DESC LIMIT 1
    `,
    )
    .bind(HARDY_SOURCE_ID)
    .first<{ id: string }>();
  if (!run)
    return apiError("DRIVE_INTAKE_RUN_NOT_FOUND", "Prepare the Hardy manifest run first.", 409);

  const now = new Date().toISOString();
  const rid = requestId(request);
  const results = await db.batch([
    db
      .prepare(
        `
        UPDATE drive_intake_items
        SET archive_asset_id = ?, status = 'copied_draft_unverified',
            draft_entity_type = 'media_asset', draft_entity_id = ?,
            attempt_count = attempt_count + 1, last_error_code = NULL, updated_at = ?
        WHERE id = ? AND source_id = ? AND archive_asset_id IS NULL
      `,
      )
      .bind(upload.assetId, upload.assetId, now, item.id, HARDY_SOURCE_ID),
    db
      .prepare(
        `
        INSERT INTO drive_intake_events
          (id, source_id, run_id, item_id, event_type, payload_json, actor_email, created_at)
        VALUES (?, ?, ?, ?, 'item.archive_attached', ?, ?, ?)
      `,
      )
      .bind(
        `drive_event_${crypto.randomUUID()}`,
        HARDY_SOURCE_ID,
        run.id,
        item.id,
        JSON.stringify({ uploadId, assetId: upload.assetId, status: "copied_draft_unverified" }),
        auth.actor,
        now,
      ),
    db
      .prepare(
        `
        UPDATE drive_intake_runs
        SET copied_items = (
          SELECT COUNT(*) FROM drive_intake_items
          WHERE source_id = ? AND status = 'copied_draft_unverified'
        ), updated_at = ?
        WHERE id = ?
      `,
      )
      .bind(HARDY_SOURCE_ID, now, run.id),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, ?, ?, 'drive_intake.archive_attached', 'drive_intake_item', ?, ?, ?, ?)
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        item.id,
        rid,
        JSON.stringify({
          sourceFileId,
          uploadId,
          assetId: upload.assetId,
          publicationStatus: "draft_only",
        }),
        now,
      ),
  ]);
  if (!results[0].success || Number(results[0].meta.changes ?? 0) !== 1) {
    return apiError(
      "DRIVE_ITEM_ATTACHMENT_CONFLICT",
      "The Drive item changed before it could be attached.",
      409,
    );
  }

  return Response.json({
    item: {
      ...item,
      archiveAssetId: upload.assetId,
      status: "copied_draft_unverified",
      publicationStatus: "draft_only",
    },
    replayed: false,
  });
}
