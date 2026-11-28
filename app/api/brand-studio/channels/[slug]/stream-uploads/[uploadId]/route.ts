import { logError } from "../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  requireBrandMediaUpload,
} from "../../../../../../../lib/server/brand-studio";
import {
  deleteStreamVideo,
  validStreamUid,
} from "../../../../../../../lib/server/cloudflare-stream";

type RouteContext = { params: Promise<{ slug: string; uploadId: string }> };

type CancelRecord = {
  uploadId: string;
  uploadStatus: string;
  directStatus: string;
  assetId: string;
  assetStatus: string;
  mediaId: string;
  mediaInclusionStatus: string;
  providerAssetId: string;
  planned: number;
};

export async function DELETE(request: Request, context: RouteContext) {
  const { slug, uploadId } = await context.params;
  const auth = await requireBrandMediaUpload(request, uploadId, "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  if (auth.channel.slug !== slug) {
    return brandStudioError(
      new BrandStudioInputError(
        "UPLOAD_NOT_FOUND",
        "The private upload was not found in this channel.",
        404,
      ),
    );
  }

  const logContext: { request: Request; jobId?: string } = { request };
  try {
    const db = getD1();
    const record = await db
      .prepare(
        `
        SELECT upload.id AS uploadId, upload.status AS uploadStatus,
               direct.status AS directStatus, asset.id AS assetId,
               asset.status AS assetStatus, media.id AS mediaId,
               media.inclusion_status AS mediaInclusionStatus,
               direct.provider_asset_id AS providerAssetId,
               CASE WHEN EXISTS (
                 SELECT 1 FROM media_distribution_plans plan
                 WHERE plan.organization_id = upload.organization_id
                   AND plan.channel_id = upload.channel_id
                   AND plan.media_id = media.id
                   AND plan.status NOT IN ('cancelled', 'revoked')
               ) THEN 1 ELSE 0 END AS planned
        FROM media_uploads upload
        JOIN stream_direct_uploads direct
          ON direct.upload_id = upload.id
         AND direct.organization_id = upload.organization_id
         AND direct.channel_id = upload.channel_id
        JOIN media_assets asset
          ON asset.id = direct.asset_id
         AND asset.organization_id = direct.organization_id
         AND asset.provider_asset_id = direct.provider_asset_id
         AND asset.archive_provider = 'cloudflare_stream'
         AND asset.video_provider = 'cloudflare_stream'
        JOIN official_channel_media media
          ON media.id = direct.media_id
         AND media.organization_id = direct.organization_id
         AND media.channel_id = direct.channel_id
         AND media.archive_asset_id = asset.id
        WHERE upload.id = ?
          AND upload.organization_id = 'org_tngo'
          AND upload.channel_id = ?
          AND direct.provider = 'cloudflare_stream'
          AND media.media_kind = 'video'
          AND media.inclusion_status IN ('included_private', 'excluded')
          AND media.release_status = 'draft_only'
          AND media.automatic_publish = 0
          AND media.automatic_syndication = 0
          AND media.public_approved_at IS NULL
          AND media.public_approved_by IS NULL
        LIMIT 1
      `,
      )
      .bind(uploadId, auth.channel.id)
      .first<CancelRecord>();
    logContext.jobId = record?.uploadId;

    if (!record || !validStreamUid(record.providerAssetId)) {
      throw new BrandStudioInputError(
        "UPLOAD_NOT_FOUND",
        "The private upload was not found in this channel.",
        404,
      );
    }
    if (record.directStatus === "expired" && record.uploadStatus === "aborted") {
      return new Response(null, { status: 204 });
    }
    if (
      record.planned === 1 ||
      !new Set(["initiated", "uploading", "aborting"]).has(record.uploadStatus) ||
      !new Set(["provisioned", "transferring"]).has(record.directStatus) ||
      record.assetStatus !== "uploading" ||
      record.mediaInclusionStatus !== "included_private"
    ) {
      throw new BrandStudioInputError(
        "DIRECT_UPLOAD_NOT_CANCELLABLE",
        "This film is no longer an unfinished private transfer and cannot be cancelled here.",
        409,
      );
    }

    const now = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "official_media.direct_stream_upload_cancelled",
      entityType: "media_upload",
      entityId: uploadId,
      request,
      payload: {
        mediaId: record.mediaId,
        assetId: record.assetId,
        providerAssetId: record.providerAssetId,
        automaticPublish: false,
        automaticSyndication: false,
      },
      guard: {
        clause: `EXISTS (
          SELECT 1 FROM stream_direct_uploads direct
          WHERE direct.upload_id = ? AND direct.organization_id = 'org_tngo'
            AND direct.status = 'expired' AND direct.failure_code = 'USER_CANCELLED'
        )`,
        binds: [uploadId],
      },
    });
    const results = await db.batch([
      db
        .prepare(
          `
          UPDATE stream_direct_uploads
          SET status = 'expired', failure_code = 'USER_CANCELLED',
              updated_at = ?, version = version + 1
          WHERE upload_id = ? AND organization_id = 'org_tngo'
            AND channel_id = ? AND provider_asset_id = ?
            AND status IN ('provisioned', 'transferring')
        `,
        )
        .bind(now, uploadId, auth.channel.id, record.providerAssetId),
      db
        .prepare(
          `
          UPDATE media_uploads
          SET status = 'aborted', failure_code = 'USER_CANCELLED',
              updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = 'org_tngo'
            AND channel_id = ? AND asset_id = ?
            AND status IN ('initiated', 'uploading', 'aborting')
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.upload_id = media_uploads.id
                AND direct.organization_id = media_uploads.organization_id
                AND direct.status = 'expired'
                AND direct.failure_code = 'USER_CANCELLED'
            )
        `,
        )
        .bind(now, uploadId, auth.channel.id, record.assetId),
      db
        .prepare(
          `
          UPDATE media_assets
          SET status = 'upload_aborted', updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo'
            AND status = 'uploading' AND provider_asset_id = ?
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.asset_id = media_assets.id
                AND direct.organization_id = media_assets.organization_id
                AND direct.status = 'expired'
                AND direct.failure_code = 'USER_CANCELLED'
            )
        `,
        )
        .bind(now, record.assetId, record.providerAssetId),
      db
        .prepare(
          `
          UPDATE media_processing_jobs
          SET status = 'cancelled', last_error_code = 'USER_CANCELLED', updated_at = ?
          WHERE asset_id = ? AND organization_id = 'org_tngo'
            AND job_type = 'adaptive_package' AND provider = 'cloudflare_stream'
            AND status = 'processing'
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.asset_id = media_processing_jobs.asset_id
                AND direct.organization_id = media_processing_jobs.organization_id
                AND direct.status = 'expired'
                AND direct.failure_code = 'USER_CANCELLED'
            )
        `,
        )
        .bind(now, record.assetId),
      db
        .prepare(
          `
          UPDATE official_channel_media_playback
          SET playback_status = 'stream_cancelled', version = version + 1, updated_at = ?
          WHERE media_id = ? AND playback_status = 'stream_processing'
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.media_id = official_channel_media_playback.media_id
                AND direct.organization_id = 'org_tngo'
                AND direct.status = 'expired'
                AND direct.failure_code = 'USER_CANCELLED'
            )
        `,
        )
        .bind(now, record.mediaId),
      db
        .prepare(
          `
          UPDATE official_channel_media
          SET inclusion_status = 'excluded', updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND inclusion_status = 'included_private'
            AND release_status = 'draft_only'
            AND automatic_publish = 0 AND automatic_syndication = 0
            AND public_approved_at IS NULL AND public_approved_by IS NULL
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.media_id = official_channel_media.id
                AND direct.organization_id = official_channel_media.organization_id
                AND direct.status = 'expired'
                AND direct.failure_code = 'USER_CANCELLED'
            )
        `,
        )
        .bind(now, record.mediaId, auth.channel.id),
      db
        .prepare(
          `
          INSERT INTO media_asset_events
            (id, organization_id, asset_id, upload_id, from_status, to_status,
             actor_email, reason_code, payload_json, created_at)
          SELECT ?, 'org_tngo', ?, ?, 'uploading', 'upload_aborted', ?,
                 'user_cancelled_direct_stream_upload', ?, ?
          WHERE EXISTS (
            SELECT 1 FROM stream_direct_uploads direct
            WHERE direct.upload_id = ? AND direct.organization_id = 'org_tngo'
              AND direct.status = 'expired' AND direct.failure_code = 'USER_CANCELLED'
          )
        `,
        )
        .bind(
          `asset_event_${crypto.randomUUID()}`,
          record.assetId,
          uploadId,
          auth.principal.actor,
          JSON.stringify({
            provider: "cloudflare_stream",
            providerAssetId: record.providerAssetId,
          }),
          now,
          uploadId,
        ),
      audit,
    ]);
    if (Number(results[0]?.meta.changes ?? 0) !== 1) {
      throw new BrandStudioInputError(
        "DIRECT_UPLOAD_STATE_CHANGED",
        "This private transfer changed state before cancellation completed. Refresh its status.",
        409,
      );
    }

    try {
      await deleteStreamVideo(record.providerAssetId);
      return new Response(null, { status: 204 });
    } catch (error) {
      if (
        !request.signal.aborted &&
        !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
      )
        logError("studio.stream.cleanup", error, logContext);

      return Response.json(
        {
          cancelled: true,
          cleanupPending: true,
          message: "The private transfer is cancelled. Provider cleanup will be retried.",
        },
        { status: 202, headers: { "cache-control": "private, no-store" } },
      );
    }
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.stream-uploads.delete", reason, {
        ...logContext,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
