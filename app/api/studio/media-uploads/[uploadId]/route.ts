import { getD1 } from "../../../../../db";
import { requireBrandMediaUpload } from "../../../../../lib/server/brand-studio";
import { apiError, requestId } from "../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../lib/server/storage";
import { wroteRow } from "../../../../../lib/server/d1-changes";

type RouteContext = { params: Promise<{ uploadId: string }> };

function isMissingMultipartUpload(reason: unknown) {
  const record = reason as { name?: string; message?: string };
  return /NoSuchUpload|multipart upload.*(?:missing|not found|does not exist)/i.test(
    `${record?.name ?? ""} ${record?.message ?? ""}`,
  );
}

export async function GET(request: Request, context: RouteContext) {
  const { uploadId } = await context.params;
  const access = await requireBrandMediaUpload(request, uploadId);
  if (access.response) return access.response;
  const auth = {
    actor: access.principal.actor,
    organizationId: access.principal.organizationId,
  };

  const db = getD1();
  const upload = await db
    .prepare(
      `
      SELECT id, manufacturer_name AS manufacturerName, title, synopsis,
             channel_id AS channelId, target_media_id AS targetMediaId,
             intake_source AS intakeSource, asset_id AS assetId,
             origin_label AS originLabel, content_category AS contentCategory,
             model_names_json AS modelNamesJson, rights_owner AS rightsOwner,
             rights_confirmed AS rightsConfirmed, music_rights_status AS musicRightsStatus,
             public_release_confirmed AS publicReleaseConfirmed,
             commercial_disclosure AS commercialDisclosure,
             filename, mime_type AS mimeType, byte_size AS byteSize,
             client_fingerprint_sha256 AS clientFingerprintSha256,
             part_size AS partSize, total_parts AS totalParts,
             uploaded_bytes AS uploadedBytes, status, expires_at AS expiresAt,
             archive_verification_status AS archiveVerificationStatus,
             archive_verified_at AS archiveVerifiedAt,
             programme_id AS programmeId, episode_id AS episodeId,
             created_at AS createdAt, updated_at AS updatedAt
      FROM media_uploads
      WHERE id = ? AND organization_id = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<Record<string, unknown>>();
  if (!upload) return apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404);

  const parts = await db
    .prepare(
      `
      SELECT part_number AS partNumber, byte_size AS byteSize, sha256
      FROM media_upload_parts
      WHERE upload_id = ?
      ORDER BY part_number ASC
    `,
    )
    .bind(uploadId)
    .all();

  return Response.json(
    {
      upload: {
        ...upload,
        modelNames: JSON.parse(String(upload.modelNamesJson ?? "[]")),
        modelNamesJson: undefined,
        uploadedParts: parts.results,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function DELETE(request: Request, context: RouteContext) {
  const { uploadId } = await context.params;
  const access = await requireBrandMediaUpload(request, uploadId, "brand_editor", {
    sameOrigin: true,
  });
  if (access.response) return access.response;
  const auth = {
    actor: access.principal.actor,
    organizationId: access.principal.organizationId,
  };

  const db = getD1();
  const upload = await db
    .prepare(
      `
      SELECT id, asset_id AS assetId, storage_key AS storageKey,
             provider_upload_id AS providerUploadId, status,
             active_part_claimed_at AS activePartClaimedAt
      FROM media_uploads
      WHERE id = ? AND organization_id = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<{
      id: string;
      assetId: string;
      storageKey: string;
      providerUploadId: string;
      status: string;
      activePartClaimedAt: string | null;
    }>();
  if (!upload) return apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404);
  if (!new Set(["initiated", "uploading", "aborting"]).has(upload.status)) {
    return apiError("UPLOAD_NOT_ABORTABLE", "Only an unfinished upload can be cancelled.", 409);
  }

  const now = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const abortClaim = crypto.randomUUID();
  const claimed = await db
    .prepare(
      `
      UPDATE media_uploads
      SET status = 'aborting', active_part_number = -1, active_part_claim = ?,
          active_part_claimed_at = ?, updated_at = ?
      WHERE id = ? AND organization_id = ?
        AND status IN ('initiated', 'uploading', 'aborting')
        AND (active_part_number IS NULL OR active_part_claimed_at < ?)
    `,
    )
    .bind(abortClaim, now, now, uploadId, auth.organizationId, staleBefore)
    .run();
  if (!wroteRow(claimed)) {
    return apiError(
      "UPLOAD_ABORT_BUSY",
      "The upload is currently accepting or completing media. Retry cancellation shortly.",
      409,
    );
  }

  try {
    await getMediaBucket()
      .resumeMultipartUpload(upload.storageKey, upload.providerUploadId)
      .abort();
  } catch (reason) {
    if (!isMissingMultipartUpload(reason)) {
      await db
        .prepare(
          `
          UPDATE media_uploads
          SET status = 'uploading', active_part_number = NULL, active_part_claim = NULL,
              active_part_claimed_at = NULL, failure_code = 'abort_failed', updated_at = ?
          WHERE id = ? AND organization_id = ? AND active_part_claim = ?
        `,
        )
        .bind(new Date().toISOString(), uploadId, auth.organizationId, abortClaim)
        .run();
      throw reason;
    }
  }

  const renewedAt = new Date().toISOString();
  const renewed = await db
    .prepare(
      `
      UPDATE media_uploads SET active_part_claimed_at = ?, updated_at = ?
      WHERE id = ? AND organization_id = ? AND status = 'aborting'
        AND active_part_number = -1 AND active_part_claim = ?
    `,
    )
    .bind(renewedAt, renewedAt, uploadId, auth.organizationId, abortClaim)
    .run();
  if (!wroteRow(renewed)) {
    return apiError(
      "UPLOAD_ABORT_BUSY",
      "The cancellation lease changed. Retry cancellation shortly.",
      409,
    );
  }

  // Keep the claim until every guarded write has run in the same transaction.
  const abortGuard = `EXISTS (
    SELECT 1 FROM media_uploads
    WHERE id = ? AND organization_id = ? AND asset_id = ?
      AND status = 'aborting' AND active_part_number = -1 AND active_part_claim = ?
  )`;
  const abortBindings = [uploadId, auth.organizationId, upload.assetId, abortClaim];
  const results = await db.batch([
    db
      .prepare(
        `
      UPDATE media_assets SET status = 'upload_aborted', updated_at = ?
      WHERE id = ? AND organization_id = ? AND (${abortGuard})
    `,
      )
      .bind(now, upload.assetId, auth.organizationId, ...abortBindings),
    db
      .prepare(
        `
      INSERT OR IGNORE INTO media_asset_events
        (id, organization_id, asset_id, upload_id, from_status, to_status,
         actor_email, reason_code, payload_json, created_at)
      SELECT ?, ?, ?, ?, ?, 'upload_aborted', ?, 'cancelled_by_actor', '{}', ?
      WHERE ${abortGuard}
    `,
      )
      .bind(
        `asset_event_${upload.assetId}_upload_aborted`,
        auth.organizationId,
        upload.assetId,
        uploadId,
        upload.status,
        auth.actor,
        now,
        ...abortBindings,
      ),
    db
      .prepare(
        `
      INSERT OR IGNORE INTO audit_events
        (id, organization_id, actor_email, action, entity_type, entity_id,
         request_id, payload_json, created_at)
      SELECT ?, ?, ?, 'media.upload.aborted', 'media_upload', ?, ?, '{}', ?
      WHERE ${abortGuard}
    `,
      )
      .bind(
        `audit_${uploadId}_aborted`,
        auth.organizationId,
        auth.actor,
        uploadId,
        requestId(request),
        now,
        ...abortBindings,
      ),
    db
      .prepare(
        `
      INSERT OR IGNORE INTO outbox_events
        (id, organization_id, topic, aggregate_type, aggregate_id,
         payload_json, available_at, attempts, created_at)
      SELECT ?, ?, 'media.upload.aborted.v1', 'media_asset', ?, ?, ?, 0, ?
      WHERE ${abortGuard}
    `,
      )
      .bind(
        `outbox_${upload.assetId}_upload_aborted`,
        auth.organizationId,
        upload.assetId,
        JSON.stringify({ assetId: upload.assetId, uploadId }),
        now,
        now,
        ...abortBindings,
      ),
    db
      .prepare(
        `
      UPDATE media_uploads
      SET status = 'aborted', active_part_number = NULL, active_part_claim = NULL,
          active_part_claimed_at = NULL,
          failure_code = 'cancelled_by_actor', updated_at = ?, version = version + 1
      WHERE id = ? AND organization_id = ? AND asset_id = ? AND status = 'aborting'
        AND active_part_number = -1 AND active_part_claim = ?
    `,
      )
      .bind(now, ...abortBindings),
  ]);
  if (!wroteRow(results.at(-1))) {
    return apiError(
      "UPLOAD_ABORT_BUSY",
      "The cancellation lease changed. Retry cancellation shortly.",
      409,
    );
  }

  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
