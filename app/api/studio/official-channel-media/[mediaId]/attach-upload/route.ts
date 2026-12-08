import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandMediaUpload,
} from "../../../../../../lib/server/brand-studio";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { wroteRow } from "../../../../../../lib/server/d1-changes";

type RouteContext = { params: Promise<{ mediaId: string }> };

type AttachmentRecord = {
  mediaId: string;
  sourceProvider: string;
  mediaChannelId: string;
  mediaMimeType: string;
  mediaByteSize: number | null;
  archiveAssetId: string | null;
  releaseStatus: string;
  uploadId: string;
  targetMediaId: string | null;
  assetId: string;
  uploadChannelId: string;
  uploadStatus: string;
  archiveVerificationStatus: string;
  archiveVerifiedAt: string | null;
  archiveEtag: string | null;
  assetStatus: string;
  uploadMimeType: string;
  uploadByteSize: number;
  storageKey: string;
};

export async function POST(request: Request, context: RouteContext) {
  const { mediaId } = await context.params;

  let payload: { uploadId?: string };
  try {
    payload = await readBoundedJson<{ uploadId?: string }>(request);
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.official-channel-media.attach-upload-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
  const uploadId = payload.uploadId?.trim() ?? "";
  if (!mediaId || !uploadId) {
    return apiError("MEDIA_ATTACHMENT_REQUIRED", "Select a canonical film and completed upload.");
  }
  const access = await requireBrandMediaUpload(request, uploadId, "brand_editor", {
    sameOrigin: true,
  });
  if (access.response) return access.response;
  const auth = {
    actor: access.principal.actor,
    organizationId: access.principal.organizationId,
  };

  const db = getD1();
  const record = await db
    .prepare(
      `
      SELECT ocm.id AS mediaId, ocm.source_provider AS sourceProvider,
             ocm.channel_id AS mediaChannelId,
             ocm.mime_type AS mediaMimeType, ocm.byte_size AS mediaByteSize,
             ocm.archive_asset_id AS archiveAssetId,
             ocm.release_status AS releaseStatus,
             mu.id AS uploadId, mu.target_media_id AS targetMediaId,
             mu.asset_id AS assetId,
             mu.channel_id AS uploadChannelId, mu.status AS uploadStatus,
             mu.archive_verification_status AS archiveVerificationStatus,
              mu.archive_verified_at AS archiveVerifiedAt,
              mu.archive_etag AS archiveEtag,
             ma.status AS assetStatus,
             mu.mime_type AS uploadMimeType,
              mu.byte_size AS uploadByteSize, ma.storage_key AS storageKey
      FROM official_channel_media ocm
      JOIN channels c
        ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = c.id
       AND workspace.organization_id = c.organization_id
       AND workspace.status = 'active'
      JOIN media_uploads mu
        ON mu.id = ? AND mu.organization_id = ocm.organization_id
      JOIN media_assets ma
        ON ma.id = mu.asset_id AND ma.organization_id = mu.organization_id
      WHERE ocm.id = ? AND ocm.organization_id = ?
        AND ocm.media_kind = 'video'
        AND (
          (ocm.inclusion_status = 'included_private' AND ocm.release_status = 'draft_only')
          OR
          (ocm.inclusion_status = 'included_public' AND ocm.release_status = 'public_preview')
        )
        AND ocm.automatic_publish = 0
        AND ocm.automatic_syndication = 0
      LIMIT 1
    `,
    )
    .bind(uploadId, mediaId, auth.organizationId)
    .first<AttachmentRecord>();
  if (!record)
    return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  if (!access.principal.isOwner && record.sourceProvider !== "tngo_portal") {
    return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  }
  if (record.targetMediaId !== mediaId) {
    return apiError(
      "UPLOAD_TARGET_MISMATCH",
      "This upload is locked to a different canonical film.",
      409,
    );
  }
  if (record.mediaChannelId !== record.uploadChannelId) {
    return apiError(
      "UPLOAD_CHANNEL_MISMATCH",
      "The master belongs to a different official channel.",
      409,
    );
  }
  if (
    record.uploadStatus !== "archive_validated" ||
    record.assetStatus !== "archive_validated" ||
    record.archiveVerificationStatus !== "verified" ||
    !record.archiveVerifiedAt ||
    !record.archiveEtag
  ) {
    return apiError(
      "UPLOAD_NOT_ARCHIVED",
      "Complete the private R2 archive validation first.",
      409,
    );
  }
  if (
    record.mediaMimeType !== record.uploadMimeType ||
    (record.mediaByteSize !== null &&
      Number(record.mediaByteSize) !== Number(record.uploadByteSize))
  ) {
    return apiError(
      "SOURCE_IDENTITY_MISMATCH",
      "The uploaded MIME type or byte size does not match this source record.",
      409,
    );
  }
  if (record.archiveAssetId && record.archiveAssetId !== record.assetId) {
    return apiError(
      "OFFICIAL_MEDIA_ALREADY_ATTACHED",
      "This film is already attached to a different archive asset.",
      409,
    );
  }

  const conflicting = await db
    .prepare(
      `
      SELECT id FROM official_channel_media
      WHERE organization_id = ? AND archive_asset_id = ? AND id <> ?
      LIMIT 1
    `,
    )
    .bind(auth.organizationId, record.assetId, mediaId)
    .first<{ id: string }>();
  if (conflicting) {
    return apiError(
      "UPLOAD_ALREADY_ATTACHED",
      "This archive asset is already attached to another canonical film.",
      409,
    );
  }

  const head = await getMediaBucket().head(record.storageKey);
  if (
    !head ||
    head.size !== Number(record.uploadByteSize) ||
    head.etag !== record.archiveEtag ||
    head.customMetadata?.organization !== auth.organizationId ||
    head.customMetadata?.channel !== record.uploadChannelId ||
    head.customMetadata?.asset !== record.assetId ||
    head.customMetadata?.targetMedia !== mediaId
  ) {
    return apiError(
      "ARCHIVE_IDENTITY_MISMATCH",
      "The private R2 object did not pass attachment validation.",
      409,
    );
  }

  const now = new Date().toISOString();
  let replayed = record.archiveAssetId === record.assetId;
  if (!replayed) {
    try {
      const attachment = await db
        .prepare(
          `
        UPDATE official_channel_media
        SET archive_asset_id = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND archive_asset_id IS NULL
          AND (
            (inclusion_status = 'included_private' AND release_status = 'draft_only')
            OR
            (inclusion_status = 'included_public' AND release_status = 'public_preview')
          )
          AND automatic_publish = 0 AND automatic_syndication = 0
      `,
        )
        .bind(record.assetId, now, mediaId, auth.organizationId)
        .run();
      if (!wroteRow(attachment)) {
        const current = await db
          .prepare(
            `
            SELECT archive_asset_id AS archiveAssetId
            FROM official_channel_media
            WHERE id = ? AND organization_id = ?
            LIMIT 1
          `,
          )
          .bind(mediaId, auth.organizationId)
          .first<{ archiveAssetId: string | null }>();
        if (current?.archiveAssetId !== record.assetId) {
          return apiError(
            "MEDIA_ATTACHMENT_CONFLICT",
            "The film changed before the master could be attached.",
            409,
          );
        }
        replayed = true;
      }
    } catch {
      return apiError(
        "MEDIA_ATTACHMENT_CONFLICT",
        "This master or canonical film was attached by another operation. Refresh the archive queue.",
        409,
      );
    }
  }

  await db.batch([
    db
      .prepare(
        `
        INSERT INTO official_channel_media_playback
          (media_id, playback_status, preview_path, source_kind, version, created_at, updated_at)
        SELECT ?, 'awaiting_stream_processing', NULL, 'r2_owned_master', 1, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM official_channel_media
          WHERE id = ? AND organization_id = ? AND archive_asset_id = ?
        )
        ON CONFLICT(media_id) DO UPDATE SET
          playback_status = CASE
            WHEN official_channel_media_playback.playback_status IN ('public_preview_ready', 'stream_ready')
              THEN official_channel_media_playback.playback_status
            ELSE 'awaiting_stream_processing' END,
          preview_path = CASE
            WHEN official_channel_media_playback.playback_status IN ('public_preview_ready', 'stream_ready')
              THEN official_channel_media_playback.preview_path
            ELSE NULL END,
          source_kind = CASE
            WHEN official_channel_media_playback.playback_status IN ('public_preview_ready', 'stream_ready')
              THEN official_channel_media_playback.source_kind
            ELSE 'r2_owned_master' END,
          version = official_channel_media_playback.version + 1,
          updated_at = excluded.updated_at
        WHERE official_channel_media_playback.source_kind IN ('none', 'owner_only_site_asset', 'r2_owned_master')
      `,
      )
      .bind(mediaId, now, now, mediaId, auth.organizationId, record.assetId),
    db
      .prepare(
        `
        INSERT OR IGNORE INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'official_media.archive_attached', 'official_channel_media', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM official_channel_media
          WHERE id = ? AND organization_id = ? AND archive_asset_id = ?
        )
      `,
      )
      .bind(
        `audit_${mediaId}_${record.assetId}_archive_attached`,
        auth.organizationId,
        auth.actor,
        mediaId,
        requestId(request),
        JSON.stringify({
          uploadId,
          assetId: record.assetId,
          releaseStatus: record.releaseStatus,
          automaticPublish: false,
          automaticSyndication: false,
        }),
        now,
        mediaId,
        auth.organizationId,
        record.assetId,
      ),
  ]);

  return Response.json(
    {
      media: {
        id: mediaId,
        assetId: record.assetId,
        processingJobId: `processing_${record.assetId}_adaptive_package`,
        processingStatus: "awaiting_stream_processing",
      },
      replayed,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
