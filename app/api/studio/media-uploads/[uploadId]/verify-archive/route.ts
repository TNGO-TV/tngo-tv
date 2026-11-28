import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { requireBrandMediaUpload } from "../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ uploadId: string }> };

type UploadRecord = {
  id: string;
  assetId: string;
  channelId: string;
  targetMediaId: string | null;
  storageKey: string;
  byteSize: number;
  partSize: number;
  totalParts: number;
  status: string;
  archiveEtag: string | null;
  archiveVerificationStatus: string;
  intakeSource: string;
  driveArchiveVersion: string | null;
  exactLegacyAttachment: number;
  rightsConfirmed: number;
  musicRightsStatus: string;
  publicReleaseConfirmed: number;
  processingStatus: string | null;
};

type PartRecord = {
  partNumber: number;
  sha256: string;
  byteSize: number;
};

const VERIFICATION_BATCH_SIZE = 6;
const DRIVE_MIGRATION_VERIFICATION_BATCH_SIZE = 1;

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
      SELECT id, asset_id AS assetId, channel_id AS channelId,
             target_media_id AS targetMediaId, storage_key AS storageKey,
             byte_size AS byteSize, part_size AS partSize,
              total_parts AS totalParts, status, archive_etag AS archiveEtag,
              archive_verification_status AS archiveVerificationStatus,
              intake_source AS intakeSource,
              (
                SELECT archive_object_version FROM drive_transfer_items
                WHERE upload_id = media_uploads.id
                LIMIT 1
              ) AS driveArchiveVersion,
             CASE WHEN intake_source = 'legacy_exact_attachment'
                        AND EXISTS (
                          SELECT 1 FROM official_channel_media ocm
                          WHERE ocm.id = media_uploads.target_media_id
                            AND ocm.organization_id = media_uploads.organization_id
                            AND ocm.channel_id = media_uploads.channel_id
                            AND ocm.archive_asset_id = media_uploads.asset_id
                        )
                  THEN 1 ELSE 0 END AS exactLegacyAttachment,
             rights_confirmed AS rightsConfirmed,
             music_rights_status AS musicRightsStatus,
             public_release_confirmed AS publicReleaseConfirmed,
             (
               SELECT status FROM media_processing_jobs
               WHERE asset_id = media_uploads.asset_id
                 AND organization_id = media_uploads.organization_id
                 AND job_type = 'adaptive_package'
               LIMIT 1
             ) AS processingStatus
      FROM media_uploads
      WHERE id = ? AND organization_id = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<UploadRecord>();

  if (!upload) return apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404);
  if (upload.status === "archive_validated" && upload.archiveVerificationStatus === "verified") {
    return Response.json(
      {
        upload: { id: upload.id, assetId: upload.assetId, status: "archive_validated" },
        processingStatus: upload.processingStatus ?? "blocked_rights",
        replayed: true,
      },
      { headers: { "cache-control": "no-store" } },
    );
  }
  if (upload.status !== "uploaded_unverified") {
    return apiError(
      "ARCHIVE_NOT_READY",
      "Complete the private R2 upload before validating its archived parts.",
      409,
    );
  }
  if (!upload.targetMediaId) {
    return apiError(
      "ARCHIVE_TARGET_REQUIRED",
      "Bind this upload to its canonical official-channel film first.",
      409,
    );
  }

  const claim = crypto.randomUUID();
  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const claimed = await db
    .prepare(
      `
      UPDATE media_uploads
      SET archive_verification_status = 'verifying',
          archive_verification_claim = ?, archive_verification_claimed_at = ?,
          updated_at = ?
      WHERE id = ? AND organization_id = ? AND status = 'uploaded_unverified'
        AND (
          archive_verification_status = 'pending'
          OR (
            archive_verification_status = 'verifying'
            AND archive_verification_claimed_at < ?
          )
        )
    `,
    )
    .bind(claim, claimedAt, claimedAt, uploadId, auth.organizationId, staleBefore)
    .run();
  if (Number(claimed.meta.changes ?? 0) !== 1) {
    return apiError("ARCHIVE_VERIFICATION_BUSY", "Archive validation is already in progress.", 409);
  }

  const quarantine = async (failureCode: string) => {
    const now = new Date().toISOString();
    await db.batch([
      db
        .prepare(
          `
          UPDATE media_uploads
          SET status = 'integrity_quarantined',
              archive_verification_status = 'failed', failure_code = ?,
              archive_verification_claim = NULL,
              archive_verification_claimed_at = NULL,
              updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = ? AND archive_verification_claim = ?
        `,
        )
        .bind(failureCode, now, uploadId, auth.organizationId, claim),
      db
        .prepare(
          `
          UPDATE media_assets SET status = 'integrity_quarantined', updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND EXISTS (
              SELECT 1 FROM media_uploads
              WHERE id = ? AND organization_id = ?
                AND status = 'integrity_quarantined'
                AND failure_code = ? AND updated_at = ?
            )
        `,
        )
        .bind(
          now,
          upload.assetId,
          auth.organizationId,
          uploadId,
          auth.organizationId,
          failureCode,
          now,
        ),
      db
        .prepare(
          `
          INSERT OR IGNORE INTO media_asset_events
            (id, organization_id, asset_id, upload_id, from_status, to_status,
             actor_email, reason_code, payload_json, created_at)
          SELECT ?, ?, ?, ?, 'uploaded_unverified', 'integrity_quarantined', ?, ?, '{}', ?
          WHERE EXISTS (
            SELECT 1 FROM media_uploads
            WHERE id = ? AND organization_id = ?
              AND status = 'integrity_quarantined'
              AND failure_code = ? AND updated_at = ?
          )
        `,
        )
        .bind(
          `asset_event_${upload.assetId}_${failureCode}`,
          auth.organizationId,
          upload.assetId,
          uploadId,
          auth.actor,
          failureCode,
          now,
          uploadId,
          auth.organizationId,
          failureCode,
          now,
        ),
    ]);
  };

  try {
    const head = await getMediaBucket().head(upload.storageKey);
    const targetMetadataMatches =
      head?.customMetadata?.targetMedia === upload.targetMediaId ||
      (upload.exactLegacyAttachment === 1 && !head?.customMetadata?.targetMedia);
    if (
      !head ||
      head.size !== Number(upload.byteSize) ||
      !upload.archiveEtag ||
      head.etag !== upload.archiveEtag ||
      head.customMetadata?.organization !== auth.organizationId ||
      head.customMetadata?.channel !== upload.channelId ||
      head.customMetadata?.asset !== upload.assetId ||
      !targetMetadataMatches
    ) {
      await quarantine("archive_metadata_mismatch");
      return apiError(
        "ARCHIVE_INTEGRITY_QUARANTINED",
        "The archived master changed or no longer matches this exact upload.",
        409,
      );
    }

    if (upload.intakeSource === "drive_cloud_migration") {
      if (upload.driveArchiveVersion && upload.driveArchiveVersion !== head.version) {
        await quarantine("archive_object_generation_mismatch");
        return apiError(
          "ARCHIVE_INTEGRITY_QUARANTINED",
          "The private R2 object generation changed during Drive migration verification.",
          409,
        );
      }
      const versionBound = await db
        .prepare(
          `
          UPDATE drive_transfer_items
          SET archive_object_version = COALESCE(archive_object_version, ?), updated_at = ?
          WHERE upload_id = ? AND organization_id = ?
            AND (archive_object_version IS NULL OR archive_object_version = ?)
        `,
        )
        .bind(head.version, new Date().toISOString(), uploadId, auth.organizationId, head.version)
        .run();
      if (Number(versionBound.meta.changes ?? 0) !== 1) {
        await quarantine("archive_object_generation_mismatch");
        return apiError(
          "ARCHIVE_INTEGRITY_QUARANTINED",
          "The private R2 object generation could not be pinned.",
          409,
        );
      }
    }

    const parts = await db
      .prepare(
        `
        SELECT part_number AS partNumber, sha256, byte_size AS byteSize
        FROM media_upload_parts
        WHERE upload_id = ? AND archive_verified_at IS NULL
        ORDER BY part_number ASC
        LIMIT ?
      `,
      )
      .bind(
        uploadId,
        upload.intakeSource === "drive_cloud_migration"
          ? DRIVE_MIGRATION_VERIFICATION_BATCH_SIZE
          : VERIFICATION_BATCH_SIZE,
      )
      .all<PartRecord>();
    const verifiedAt = new Date().toISOString();
    for (const part of parts.results) {
      const offset = (part.partNumber - 1) * upload.partSize;
      const archivedRange: R2ObjectBody | R2Object | null = await getMediaBucket().get(
        upload.storageKey,
        {
          range: { offset, length: part.byteSize },
          onlyIf: { etagMatches: upload.archiveEtag },
        },
      );
      if (
        !archivedRange ||
        !("body" in archivedRange) ||
        archivedRange.etag !== upload.archiveEtag ||
        archivedRange.version !== head.version ||
        !archivedRange.range ||
        !("offset" in archivedRange.range) ||
        archivedRange.range.offset !== offset ||
        !("length" in archivedRange.range) ||
        archivedRange.range.length !== part.byteSize
      ) {
        await quarantine("archive_part_missing");
        return apiError("ARCHIVE_INTEGRITY_QUARANTINED", "An archived video part is missing.", 409);
      }
      const bytes = await archivedRange.arrayBuffer();
      if (bytes.byteLength !== part.byteSize || (await sha256Hex(bytes)) !== part.sha256) {
        await quarantine("archive_part_sha256_mismatch");
        return apiError(
          "ARCHIVE_INTEGRITY_QUARANTINED",
          "An archived video part failed SHA-256 validation.",
          409,
        );
      }
      const recorded = await db
        .prepare(
          `
          UPDATE media_upload_parts SET archive_verified_at = ?, updated_at = ?
          WHERE upload_id = ? AND part_number = ? AND sha256 = ?
            AND byte_size = ? AND archive_verified_at IS NULL
            AND EXISTS (
              SELECT 1 FROM media_uploads
              WHERE id = ? AND organization_id = ?
                AND status = 'uploaded_unverified'
                AND archive_verification_claim = ?
            )
        `,
        )
        .bind(
          verifiedAt,
          verifiedAt,
          uploadId,
          part.partNumber,
          part.sha256,
          part.byteSize,
          uploadId,
          auth.organizationId,
          claim,
        )
        .run();
      if (Number(recorded.meta.changes ?? 0) !== 1) {
        throw new Error("ARCHIVE_VERIFICATION_STATE_CONFLICT");
      }
    }

    const progress = await db
      .prepare(
        `
        SELECT COUNT(*) AS totalParts,
               SUM(CASE WHEN archive_verified_at IS NOT NULL THEN 1 ELSE 0 END) AS verifiedParts,
               SUM(CASE WHEN archive_verified_at IS NOT NULL THEN byte_size ELSE 0 END) AS verifiedBytes
        FROM media_upload_parts WHERE upload_id = ?
      `,
      )
      .bind(uploadId)
      .first<{ totalParts: number; verifiedParts: number; verifiedBytes: number }>();
    const verifiedParts = Number(progress?.verifiedParts ?? 0);
    const verifiedBytes = Number(progress?.verifiedBytes ?? 0);
    const complete = verifiedParts === upload.totalParts && verifiedBytes === upload.byteSize;

    if (!complete) {
      await db
        .prepare(
          `
          UPDATE media_uploads
          SET archive_verification_status = 'pending',
              archive_verification_claim = NULL,
              archive_verification_claimed_at = NULL, updated_at = ?
          WHERE id = ? AND organization_id = ? AND archive_verification_claim = ?
        `,
        )
        .bind(new Date().toISOString(), uploadId, auth.organizationId, claim)
        .run();
      return Response.json(
        {
          upload: { id: upload.id, assetId: upload.assetId, status: "uploaded_unverified" },
          verification: {
            verifiedParts,
            totalParts: upload.totalParts,
            verifiedBytes,
            complete: false,
          },
        },
        { status: 202, headers: { "cache-control": "no-store" } },
      );
    }

    const finalHead = await getMediaBucket().head(upload.storageKey);
    if (
      !finalHead ||
      finalHead.etag !== head.etag ||
      finalHead.version !== head.version ||
      finalHead.size !== head.size ||
      finalHead.httpMetadata?.contentType !== head.httpMetadata?.contentType ||
      finalHead.customMetadata?.organization !== auth.organizationId ||
      finalHead.customMetadata?.channel !== upload.channelId ||
      finalHead.customMetadata?.asset !== upload.assetId ||
      finalHead.customMetadata?.targetMedia !== upload.targetMediaId
    ) {
      await quarantine("archive_object_generation_mismatch");
      return apiError(
        "ARCHIVE_INTEGRITY_QUARANTINED",
        "The private R2 object changed before verification completed.",
        409,
      );
    }

    const now = new Date().toISOString();
    const rightsReady =
      Boolean(upload.rightsConfirmed) &&
      new Set(["none", "owned", "licensed"]).has(upload.musicRightsStatus);
    const processingStatus = rightsReady ? "awaiting_provider" : "blocked_rights";
    const finalized = await db.batch([
      db
        .prepare(
          `
          UPDATE media_uploads
          SET status = 'archive_validated', archive_verification_status = 'verified',
              archive_verified_at = ?, archive_verification_claim = NULL,
              archive_verification_claimed_at = NULL, failure_code = NULL,
              updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = ? AND archive_verification_claim = ?
        `,
        )
        .bind(now, now, uploadId, auth.organizationId, claim),
      db
        .prepare(
          `
          UPDATE media_assets SET status = 'archive_validated', updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND EXISTS (
              SELECT 1 FROM media_uploads
              WHERE id = ? AND organization_id = ?
                AND status = 'archive_validated'
                AND archive_verification_status = 'verified'
                AND archive_verified_at = ?
            )
        `,
        )
        .bind(now, upload.assetId, auth.organizationId, uploadId, auth.organizationId, now),
      db
        .prepare(
          `
          UPDATE media_processing_jobs SET status = ?, updated_at = ?
          WHERE asset_id = ? AND organization_id = ? AND job_type = 'adaptive_package'
            AND status IN ('awaiting_archive_verification', 'blocked_rights')
            AND EXISTS (
              SELECT 1 FROM media_uploads
              WHERE id = ? AND organization_id = ?
                AND status = 'archive_validated'
                AND archive_verification_status = 'verified'
                AND archive_verified_at = ?
            )
        `,
        )
        .bind(
          processingStatus,
          now,
          upload.assetId,
          auth.organizationId,
          uploadId,
          auth.organizationId,
          now,
        ),
      db
        .prepare(
          `
          INSERT OR IGNORE INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          SELECT ?, ?, ?, 'media.archive.validated', 'media_upload', ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM media_uploads
            WHERE id = ? AND organization_id = ?
              AND status = 'archive_validated'
              AND archive_verification_status = 'verified'
              AND archive_verified_at = ?
          )
        `,
        )
        .bind(
          `audit_${uploadId}_archive_validated`,
          auth.organizationId,
          auth.actor,
          uploadId,
          requestId(request),
          JSON.stringify({
            assetId: upload.assetId,
            targetMediaId: upload.targetMediaId,
            verifiedParts,
            verifiedBytes,
            integrityMethod: "part_sha256_manifest_rehash",
          }),
          now,
          uploadId,
          auth.organizationId,
          now,
        ),
    ]);
    if (Number(finalized[0]?.meta.changes ?? 0) !== 1) {
      throw new Error("ARCHIVE_VERIFICATION_STATE_CONFLICT");
    }

    return Response.json(
      {
        upload: { id: upload.id, assetId: upload.assetId, status: "archive_validated" },
        verification: {
          verifiedParts,
          totalParts: upload.totalParts,
          verifiedBytes,
          complete: true,
        },
        processingStatus,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    await db
      .prepare(
        `
        UPDATE media_uploads
        SET archive_verification_status = 'pending',
            archive_verification_claim = NULL,
            archive_verification_claimed_at = NULL, updated_at = ?
        WHERE id = ? AND organization_id = ? AND archive_verification_claim = ?
      `,
      )
      .bind(new Date().toISOString(), uploadId, auth.organizationId, claim)
      .run();
    const code =
      reason instanceof Error && /^[A-Z0-9_]{3,80}$/.test(reason.message)
        ? reason.message
        : "ARCHIVE_VERIFICATION_FAILED";
    if (
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.media-uploads.verify-archive-post", reason, { request, status: 503 });
    return apiError(code, "Archive validation was interrupted. Retrying is safe.", 503);
  }
}
