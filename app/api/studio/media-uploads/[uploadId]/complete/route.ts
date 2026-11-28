import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { uploadPartLength } from "../../../../../../lib/domain/media-intake";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../lib/server/request";
import {
  archiveIdentityFailure,
  canReverifyArchiveIdentity,
  resolveMultipartArchive,
} from "../../../../../../lib/server/r2-multipart";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { requireBrandMediaUpload } from "../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ uploadId: string }> };

type UploadRecord = {
  id: string;
  assetId: string;
  storageKey: string;
  providerUploadId: string;
  byteSize: number;
  partSize: number;
  totalParts: number;
  status: string;
  rightsConfirmed: number;
  musicRightsStatus: string;
  publicReleaseConfirmed: number;
  title: string;
  contentCategory: string;
  originLabel: string;
  expiresAt: string;
  failureCode: string | null;
  archiveVerificationStatus: string;
};

type PartRecord = {
  partNumber: number;
  etag: string;
  sha256: string;
  byteSize: number;
};

export async function POST(request: Request, context: RouteContext) {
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
             provider_upload_id AS providerUploadId, byte_size AS byteSize,
             part_size AS partSize, total_parts AS totalParts, status,
             rights_confirmed AS rightsConfirmed,
             music_rights_status AS musicRightsStatus,
             public_release_confirmed AS publicReleaseConfirmed,
             title, content_category AS contentCategory,
             origin_label AS originLabel, expires_at AS expiresAt,
             failure_code AS failureCode,
             archive_verification_status AS archiveVerificationStatus
      FROM media_uploads
      WHERE id = ? AND organization_id = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<UploadRecord>();

  if (!upload) return apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404);
  if (upload.status === "archive_validated") {
    const processing = await db
      .prepare(
        `
        SELECT status FROM media_processing_jobs
        WHERE asset_id = ? AND job_type = 'adaptive_package'
        LIMIT 1
      `,
      )
      .bind(upload.assetId)
      .first<{ status: string }>();
    return Response.json(
      {
        upload: {
          id: upload.id,
          assetId: upload.assetId,
          status: upload.status,
          processingStatus: processing?.status ?? "awaiting_verification",
        },
        replayed: true,
      },
      { headers: { "cache-control": "no-store" } },
    );
  }
  if (upload.status === "uploaded_unverified") {
    return Response.json(
      {
        upload: {
          id: upload.id,
          assetId: upload.assetId,
          status: upload.status,
          processingStatus: "awaiting_archive_verification",
        },
        replayed: true,
      },
      { headers: { "cache-control": "no-store" } },
    );
  }
  const canReverifyArchive = canReverifyArchiveIdentity(upload.status, upload.failureCode);
  if (
    !new Set(["initiated", "uploading", "completing"]).has(upload.status) &&
    !canReverifyArchive
  ) {
    return apiError("UPLOAD_NOT_COMPLETABLE", "This upload cannot be completed.", 409);
  }
  if (
    new Date(upload.expiresAt).getTime() <= Date.now() &&
    upload.status !== "completing" &&
    !canReverifyArchive
  ) {
    return apiError("UPLOAD_EXPIRED", "This upload session has expired.", 410);
  }

  const partResult = await db
    .prepare(
      `
      SELECT part_number AS partNumber, etag, sha256, byte_size AS byteSize
      FROM media_upload_parts
      WHERE upload_id = ?
      ORDER BY part_number ASC
    `,
    )
    .bind(uploadId)
    .all<PartRecord>();
  const parts = partResult.results;
  if (parts.length !== upload.totalParts) {
    return apiError(
      "UPLOAD_INCOMPLETE",
      `${upload.totalParts - parts.length} upload parts are still required.`,
      409,
    );
  }

  let summedBytes = 0;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const expectedPartNumber = index + 1;
    const expectedLength = uploadPartLength(upload.byteSize, upload.partSize, expectedPartNumber);
    if (part.partNumber !== expectedPartNumber || part.byteSize !== expectedLength) {
      return apiError(
        "UPLOAD_PART_MANIFEST_INVALID",
        "The accepted part manifest does not match the declared file.",
        409,
      );
    }
    summedBytes += part.byteSize;
  }
  if (summedBytes !== upload.byteSize) {
    return apiError(
      "UPLOAD_SIZE_MISMATCH",
      "The accepted upload bytes do not match the master.",
      409,
    );
  }

  const manifestJson = JSON.stringify(
    parts.map(({ partNumber, sha256, byteSize }) => ({ partNumber, sha256, byteSize })),
  );
  const integrityManifestSha256 = await sha256Hex(manifestJson);
  const completionClaim = crypto.randomUUID();
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const claimedAt = new Date().toISOString();
  const claimed = await db
    .prepare(
      `
      UPDATE media_uploads
      SET status = 'completing', active_part_number = 0, active_part_claim = ?,
          active_part_claimed_at = ?, updated_at = ?
      WHERE id = ? AND organization_id = ?
        AND (
          status IN ('initiated', 'uploading', 'completing') OR
          (status = 'integrity_quarantined' AND failure_code = 'archive_metadata_mismatch')
        )
        AND (
          active_part_number IS NULL OR
          active_part_claimed_at < ?
        )
    `,
    )
    .bind(completionClaim, claimedAt, claimedAt, uploadId, auth.organizationId, staleBefore)
    .run();
  if (Number(claimed.meta.changes ?? 0) === 0) {
    return apiError("UPLOAD_COMPLETION_BUSY", "This upload is already being completed.", 409);
  }

  const renewCompletionLease = async () => {
    const renewedAt = new Date().toISOString();
    const renewed = await db
      .prepare(
        `
        UPDATE media_uploads SET active_part_claimed_at = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND status = 'completing'
          AND active_part_number = 0 AND active_part_claim = ?
      `,
      )
      .bind(renewedAt, renewedAt, uploadId, auth.organizationId, completionClaim)
      .run();
    return Number(renewed.meta.changes ?? 0) === 1;
  };

  const bucket = getMediaBucket();
  try {
    const archived = await resolveMultipartArchive(bucket, {
      storageKey: upload.storageKey,
      providerUploadId: upload.providerUploadId,
      parts: parts.map(({ partNumber, etag }) => ({ partNumber, etag })),
    });
    if (!archived) {
      if (!(await renewCompletionLease())) {
        return apiError(
          "UPLOAD_COMPLETION_BUSY",
          "The completion lease changed. Retry verification shortly.",
          409,
        );
      }
      const failedAt = new Date().toISOString();
      const failedResults = await db.batch([
        db
          .prepare(
            `
            UPDATE media_uploads
            SET status = 'provider_upload_missing', failure_code = 'provider_upload_missing',
                active_part_number = NULL, active_part_claim = NULL,
                active_part_claimed_at = NULL, updated_at = ?, version = version + 1
            WHERE id = ? AND organization_id = ? AND active_part_claim = ?
          `,
          )
          .bind(failedAt, uploadId, auth.organizationId, completionClaim),
        db
          .prepare(
            `
            UPDATE media_assets SET status = 'upload_failed', updated_at = ?
            WHERE id = ? AND organization_id = ?
          `,
          )
          .bind(failedAt, upload.assetId, auth.organizationId),
        db
          .prepare(
            `
            INSERT OR IGNORE INTO media_asset_events
              (id, organization_id, asset_id, upload_id, from_status, to_status,
               actor_email, reason_code, payload_json, created_at)
            VALUES (?, ?, ?, ?, 'completing', 'upload_failed', ?,
                    'provider_upload_missing', '{}', ?)
          `,
          )
          .bind(
            `asset_event_${upload.assetId}_provider_upload_missing`,
            auth.organizationId,
            upload.assetId,
            uploadId,
            auth.actor,
            failedAt,
          ),
      ]);
      if (Number(failedResults[0]?.meta.changes ?? 0) !== 1) {
        return apiError(
          "UPLOAD_COMPLETION_BUSY",
          "The completion lease changed. Retry verification shortly.",
          409,
        );
      }
      return apiError(
        "PROVIDER_UPLOAD_MISSING",
        "The multipart upload is no longer available and must be restarted.",
        410,
      );
    }
    const archiveFailure = archiveIdentityFailure(archived, {
      byteSize: upload.byteSize,
      organizationId: auth.organizationId,
      assetId: upload.assetId,
    });
    if (archiveFailure) {
      if (!(await renewCompletionLease())) {
        return apiError(
          "UPLOAD_COMPLETION_BUSY",
          "The completion lease changed. Retry verification shortly.",
          409,
        );
      }
      const quarantinedAt = new Date().toISOString();
      const quarantineResults = await db.batch([
        db
          .prepare(
            `
            UPDATE media_uploads
            SET status = 'integrity_quarantined', failure_code = ?,
                active_part_number = NULL, active_part_claim = NULL,
                active_part_claimed_at = NULL, updated_at = ?, version = version + 1
            WHERE id = ? AND organization_id = ? AND active_part_claim = ?
          `,
          )
          .bind(archiveFailure, quarantinedAt, uploadId, auth.organizationId, completionClaim),
        db
          .prepare(
            `
            UPDATE media_assets SET status = 'integrity_quarantined', updated_at = ?
            WHERE id = ? AND organization_id = ?
          `,
          )
          .bind(quarantinedAt, upload.assetId, auth.organizationId),
        db
          .prepare(
            `
            INSERT OR IGNORE INTO media_asset_events
              (id, organization_id, asset_id, upload_id, from_status, to_status,
               actor_email, reason_code, payload_json, created_at)
            VALUES (?, ?, ?, ?, 'completing', 'integrity_quarantined', ?, ?, '{}', ?)
          `,
          )
          .bind(
            `asset_event_${upload.assetId}_integrity_quarantined`,
            auth.organizationId,
            upload.assetId,
            uploadId,
            auth.actor,
            archiveFailure,
            quarantinedAt,
          ),
      ]);
      if (Number(quarantineResults[0]?.meta.changes ?? 0) !== 1) {
        return apiError(
          "UPLOAD_COMPLETION_BUSY",
          "The completion lease changed. Retry verification shortly.",
          409,
        );
      }
      return apiError(
        "ARCHIVE_INTEGRITY_QUARANTINED",
        "The completed master was quarantined because its archive identity did not match the upload session.",
        409,
      );
    }

    const rightsReady =
      Boolean(upload.rightsConfirmed) &&
      new Set(["none", "owned", "licensed"]).has(upload.musicRightsStatus);
    const processingStatus = "awaiting_archive_verification";
    const processingJobId = `processing_${upload.assetId}_adaptive_package`;
    const completionEventId = `asset_event_${upload.assetId}_uploaded_unverified`;
    const completionOutboxId = `outbox_${upload.assetId}_uploaded_unverified`;
    const completionAuditId = `audit_${uploadId}_completed`;
    const completionFromStatus = canReverifyArchive ? "integrity_quarantined" : "uploading";
    const now = new Date().toISOString();
    const profile = {
      packaging: "hls_cmaf",
      renditions: ["1080p", "720p", "480p"],
      videoCodec: "h264",
      audioCodec: "aac",
      captions: "webvtt",
      thumbnails: true,
    };

    if (!(await renewCompletionLease())) {
      return apiError(
        "UPLOAD_COMPLETION_BUSY",
        "The completion lease changed. Retry verification shortly.",
        409,
      );
    }

    const results = await db.batch([
      db
        .prepare(
          `
          UPDATE media_uploads
          SET status = 'uploaded_unverified', uploaded_bytes = byte_size,
              integrity_manifest_sha256 = ?, archive_etag = ?, completed_at = ?,
              archive_verification_status = 'pending',
              archive_verification_claim = NULL,
              archive_verification_claimed_at = NULL,
              archive_verified_at = NULL,
              active_part_number = NULL, active_part_claim = NULL,
              active_part_claimed_at = NULL,
              failure_code = NULL, updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = ? AND active_part_claim = ?
        `,
        )
        .bind(
          integrityManifestSha256,
          archived.etag,
          now,
          now,
          uploadId,
          auth.organizationId,
          completionClaim,
        ),
      db
        .prepare(
          `
          UPDATE media_assets
          SET status = 'uploaded_unverified', updated_at = ?
          WHERE id = ? AND organization_id = ?
        `,
        )
        .bind(now, upload.assetId, auth.organizationId),
      db
        .prepare(
          `
          INSERT INTO media_processing_jobs
            (id, organization_id, asset_id, job_type, provider, status,
             input_storage_key, output_prefix, profile_json, attempts,
             requested_by, created_at, updated_at)
          VALUES (?, ?, ?, 'adaptive_package', 'unconfigured', ?, ?, ?, ?, 0, ?, ?, ?)
          ON CONFLICT(asset_id, job_type) DO NOTHING
        `,
        )
        .bind(
          processingJobId,
          auth.organizationId,
          upload.assetId,
          processingStatus,
          upload.storageKey,
          `private-delivery/${auth.organizationId}/${upload.assetId}/`,
          JSON.stringify(profile),
          auth.actor,
          now,
          now,
        ),
      db
        .prepare(
          `
          INSERT OR IGNORE INTO media_asset_events
            (id, organization_id, asset_id, upload_id, from_status, to_status,
             actor_email, reason_code, payload_json, created_at)
          VALUES (?, ?, ?, ?, ?, 'uploaded_unverified', ?,
                  'multipart_completed', ?, ?)
        `,
        )
        .bind(
          completionEventId,
          auth.organizationId,
          upload.assetId,
          uploadId,
          completionFromStatus,
          auth.actor,
          JSON.stringify({
            byteSize: archived.size,
            archiveEtag: archived.etag,
            integrityManifestSha256,
            fullObjectSha256Verified: false,
          }),
          now,
        ),
      db
        .prepare(
          `
          INSERT OR IGNORE INTO outbox_events
            (id, organization_id, topic, aggregate_type, aggregate_id,
             payload_json, available_at, attempts, created_at)
          VALUES (?, ?, ?, 'media_asset', ?, ?, ?, 0, ?)
        `,
        )
        .bind(
          completionOutboxId,
          auth.organizationId,
          rightsReady
            ? "media.archive_verification.requested.v1"
            : "media.archive_verification_and_rights_review.required.v1",
          upload.assetId,
          JSON.stringify({
            assetId: upload.assetId,
            uploadId,
            processingJobId,
            processingStatus,
            originLabel: upload.originLabel,
            contentCategory: upload.contentCategory,
          }),
          now,
          now,
        ),
      db
        .prepare(
          `
          INSERT OR IGNORE INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          VALUES (?, ?, ?, 'media.upload.completed', 'media_upload', ?, ?, ?, ?)
        `,
        )
        .bind(
          completionAuditId,
          auth.organizationId,
          auth.actor,
          uploadId,
          requestId(request),
          JSON.stringify({
            assetId: upload.assetId,
            title: upload.title,
            byteSize: archived.size,
            status: "uploaded_unverified",
            processingStatus,
          }),
          now,
        ),
    ]);
    if (Number(results[0]?.meta.changes ?? 0) !== 1) {
      throw new Error("The media completion claim was lost before finalisation.");
    }

    return Response.json(
      {
        upload: {
          id: uploadId,
          assetId: upload.assetId,
          status: "uploaded_unverified",
          processingStatus,
          fullObjectSha256Verified: false,
        },
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    await db
      .prepare(
        `
        UPDATE media_uploads
        SET active_part_number = NULL, active_part_claim = NULL,
            active_part_claimed_at = NULL,
            failure_code = 'completion_failed', updated_at = ?
        WHERE id = ? AND active_part_claim = ?
      `,
      )
      .bind(new Date().toISOString(), uploadId, completionClaim)
      .run();
    if (
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    ) {
      const context = { request, status: 500, jobId: uploadId };
      logError("studio.uploads.complete", reason, context);
    }
    throw reason;
  }
}
