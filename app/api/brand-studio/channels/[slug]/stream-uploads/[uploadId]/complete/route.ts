import { logError } from "../../../../../../../../lib/server/log";
import { videoUploadProblem } from "../../../../../../../../lib/domain/upload-standard";
import { getD1 } from "../../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandMediaUpload,
} from "../../../../../../../../lib/server/brand-studio";
import {
  getDirectStreamUploadProgress,
  getStreamVideo,
  secureStreamVideo,
  streamVideoPlaybackPolicyValid,
  validStreamUid,
} from "../../../../../../../../lib/server/cloudflare-stream";
import { requestId } from "../../../../../../../../lib/server/request";
import { persistStreamVideoState } from "../../../../../../../../lib/server/stream-state";

type RouteContext = { params: Promise<{ slug: string; uploadId: string }> };
type CompleteInput = { providerAssetId?: string };

type DirectRecord = {
  orientation: string | null;
  uploadId: string;
  assetId: string;
  mediaId: string;
  jobId: string;
  directStatus: string;
  providerAssetId: string;
  byteSize: number;
  uploadUrl: string;
  uploadLength: number;
};

export async function POST(request: Request, context: RouteContext) {
  const { slug, uploadId } = await context.params;
  const auth = await requireBrandMediaUpload(request, uploadId, "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  if (auth.channel.slug !== slug) {
    return brandStudioError(
      new BrandStudioInputError(
        "UPLOAD_NOT_FOUND",
        "The media upload was not found in this channel.",
        404,
      ),
    );
  }

  const logContext: { request: Request; jobId?: string } = { request };
  try {
    const payload = await readBoundedJson<CompleteInput>(request, 4 * 1024);
    const requestedProviderAssetId = payload.providerAssetId?.trim().toLowerCase() ?? "";
    if (!validStreamUid(requestedProviderAssetId)) {
      throw new BrandStudioInputError(
        "STREAM_ASSET_REQUIRED",
        "The Cloudflare Stream asset identifier is missing or invalid.",
      );
    }

    const db = getD1();
    const record = await db
      .prepare(
        `
        SELECT media.orientation, mu.id AS uploadId, mu.asset_id AS assetId,
               mu.target_media_id AS mediaId, mu.byte_size AS byteSize,
               direct.status AS directStatus,
               direct.provider_asset_id AS providerAssetId,
               direct.upload_url AS uploadUrl, direct.upload_length AS uploadLength,
               job.id AS jobId
        FROM media_uploads mu
        JOIN stream_direct_uploads direct
          ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
        JOIN media_assets asset
          ON asset.id = mu.asset_id AND asset.organization_id = mu.organization_id
         AND asset.archive_provider = 'cloudflare_stream'
         AND asset.video_provider = 'cloudflare_stream'
         AND asset.provider_asset_id = direct.provider_asset_id
        JOIN official_channel_media media
          ON media.id = mu.target_media_id
         AND media.organization_id = mu.organization_id
         AND media.channel_id = mu.channel_id
         AND media.archive_asset_id = asset.id
         AND media.inclusion_status = 'included_private'
         AND media.release_status = 'draft_only'
         AND media.automatic_publish = 0
         AND media.automatic_syndication = 0
        JOIN media_processing_jobs job
          ON job.asset_id = asset.id AND job.organization_id = asset.organization_id
         AND job.job_type = 'adaptive_package' AND job.provider = 'cloudflare_stream'
        WHERE mu.id = ? AND mu.organization_id = 'org_tngo'
          AND mu.channel_id = ?
        LIMIT 1
      `,
      )
      .bind(uploadId, auth.channel.id)
      .first<DirectRecord>();
    logContext.jobId = record?.jobId;
    if (!record || record.providerAssetId !== requestedProviderAssetId) {
      throw new BrandStudioInputError(
        "STREAM_ASSET_MISMATCH",
        "The completed transfer does not match this private TNGO upload.",
        409,
      );
    }
    if (record.directStatus === "provider_error") {
      throw new BrandStudioInputError(
        "DIRECT_PROCESSING_FAILED",
        "Cloudflare received this film but could not prepare it. Start the file again to create a fresh private transfer.",
        409,
      );
    }
    if (record.directStatus === "expired") {
      throw new BrandStudioInputError(
        "DIRECT_UPLOAD_EXPIRED",
        "This private transfer was cancelled or expired. Start the original again.",
        409,
      );
    }
    if (!new Set(["processing", "ready"]).has(record.directStatus)) {
      let providerProgress: { offset: number; length: number };
      try {
        providerProgress = await getDirectStreamUploadProgress(record.uploadUrl);
      } catch {
        throw new BrandStudioInputError(
          "STREAM_TRANSFER_CONFIRMATION_UNAVAILABLE",
          "Cloudflare received the transfer, but TNGO could not confirm it yet. Retry this file; completed bytes will not be sent again.",
          503,
        );
      }
      if (
        providerProgress.length !== Number(record.uploadLength) ||
        providerProgress.length !== Number(record.byteSize) ||
        providerProgress.offset !== providerProgress.length
      ) {
        throw new BrandStudioInputError(
          "DIRECT_TRANSFER_INCOMPLETE",
          "Cloudflare has not received the complete film. Resume this private transfer before closing Studio.",
          409,
        );
      }
    }

    const now = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "official_media.direct_stream_transfer_completed",
      entityType: "media_upload",
      entityId: uploadId,
      request,
      payload: {
        assetId: record.assetId,
        mediaId: record.mediaId,
        providerAssetId: record.providerAssetId,
        automaticPublish: false,
        automaticSyndication: false,
      },
      guard: {
        clause: `EXISTS (
          SELECT 1 FROM stream_direct_uploads direct
          WHERE direct.upload_id = ? AND direct.organization_id = 'org_tngo'
            AND direct.provider_asset_id = ? AND direct.status <> 'expired'
        )`,
        binds: [uploadId, record.providerAssetId],
      },
    });
    const completionResults = await db.batch([
      db
        .prepare(
          `
          UPDATE stream_direct_uploads
          SET status = CASE
                WHEN status IN ('ready', 'provider_error') THEN status
                ELSE 'processing' END,
              transferred_at = COALESCE(transferred_at, ?),
              updated_at = ?, version = version + 1
          WHERE upload_id = ? AND organization_id = 'org_tngo'
            AND provider_asset_id = ?
            AND status <> 'expired'
        `,
        )
        .bind(now, now, uploadId, record.providerAssetId),
      db
        .prepare(
          `
          UPDATE media_uploads
          SET status = CASE
                WHEN status IN ('complete', 'processing_failed') THEN status
                ELSE 'processing' END,
              uploaded_bytes = byte_size,
              completed_at = COALESCE(completed_at, ?),
              updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = 'org_tngo'
            AND asset_id = ? AND provider_upload_id = ?
            AND status NOT IN ('aborting', 'aborted')
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.upload_id = media_uploads.id
                AND direct.organization_id = media_uploads.organization_id
                AND direct.status <> 'expired'
            )
        `,
        )
        .bind(now, now, uploadId, record.assetId, `stream-tus:${record.providerAssetId}`),
      db
        .prepare(
          `
          UPDATE media_assets
          SET status = CASE
                WHEN status IN ('ready', 'processing_failed') THEN status
                ELSE 'processing' END,
              updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo'
            AND provider_asset_id = ?
            AND status <> 'upload_aborted'
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.asset_id = media_assets.id
                AND direct.organization_id = media_assets.organization_id
                AND direct.status <> 'expired'
            )
        `,
        )
        .bind(now, record.assetId, record.providerAssetId),
      db
        .prepare(
          `
          INSERT OR IGNORE INTO media_asset_events
            (id, organization_id, asset_id, upload_id, from_status, to_status,
             actor_email, reason_code, payload_json, created_at)
          SELECT ?, 'org_tngo', ?, ?, 'uploading', 'processing', ?,
                 'stream_tus_transfer_complete', ?, ?
          WHERE EXISTS (
            SELECT 1 FROM stream_direct_uploads direct
            WHERE direct.upload_id = ? AND direct.organization_id = 'org_tngo'
              AND direct.status <> 'expired'
          )
        `,
        )
        .bind(
          `asset_event_${uploadId}_stream_received`,
          record.assetId,
          uploadId,
          auth.principal.actor,
          JSON.stringify({
            provider: "cloudflare_stream",
            providerAssetId: record.providerAssetId,
            byteSize: record.byteSize,
          }),
          now,
          uploadId,
        ),
      audit,
    ]);
    if (Number(completionResults[0]?.meta.changes ?? 0) !== 1) {
      throw new BrandStudioInputError(
        "DIRECT_UPLOAD_STATE_CHANGED",
        "This private transfer changed state before confirmation completed. Refresh its status.",
        409,
      );
    }

    let state = "processing";
    try {
      const video = await secureStreamVideo(await getStreamVideo(record.providerAssetId));
      if (
        video.creator !== "tngo-org_tngo" ||
        video.meta?.tngoAssetId !== record.assetId ||
        String(video.meta?.tngoAttempt ?? "") !== "1" ||
        !streamVideoPlaybackPolicyValid(video)
      ) {
        throw new Error("STREAM_PROVIDER_IDENTITY_MISMATCH");
      }
      if (video.readyToStream) {
        const problem = videoUploadProblem(
          video.input?.width ?? null,
          video.input?.height ?? null,
          video.duration ?? null,
          record.orientation,
        );
        if (problem) throw new BrandStudioInputError("UPLOAD_STANDARD_REJECTED", problem, 422);
      }
      const persisted = await persistStreamVideoState(
        db,
        {
          jobId: record.jobId,
          assetId: record.assetId,
          mediaId: record.mediaId,
          organizationId: "org_tngo",
          previousProviderAssetId: record.providerAssetId,
        },
        video,
        auth.principal.actor,
        requestId(request),
        "media.stream.reconciled",
      );
      state = persisted.jobStatus;
    } catch (error) {
      if (error instanceof BrandStudioInputError) throw error;
      if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
        logError("studio.stream.reconcile", error, logContext);

      // The signed webhook remains authoritative if immediate provider reconciliation is unavailable.
    }

    return Response.json(
      {
        upload: {
          id: uploadId,
          assetId: record.assetId,
          mediaId: record.mediaId,
          providerAssetId: record.providerAssetId,
          status: state,
          safeToClose: true,
        },
        publication: { automatic: false, state: "not_published" },
        syndication: { automatic: false, state: "not_sent" },
      },
      { status: state === "ready" ? 200 : 202, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.stream-uploads.complete-post", reason, {
        ...logContext,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
