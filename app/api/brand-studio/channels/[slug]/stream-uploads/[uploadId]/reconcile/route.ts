import { logError } from "../../../../../../../../lib/server/log";
import { videoUploadProblem } from "../../../../../../../../lib/domain/upload-standard";
import { getD1 } from "../../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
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

type DirectRecord = {
  orientation: string | null;
  trustedMetadataReady: number;
  uploadId: string;
  assetId: string;
  mediaId: string;
  jobId: string;
  providerAssetId: string;
  byteSize: number;
  uploadUrl: string;
  uploadLength: number;
  directStatus: string;
  jobStatus: string;
  playbackStatus: string | null;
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
    const db = getD1();
    const record = await db
      .prepare(
        `
        SELECT media.orientation, upload.id AS uploadId, upload.asset_id AS assetId,
               upload.target_media_id AS mediaId,
               direct.provider_asset_id AS providerAssetId,
               upload.byte_size AS byteSize,
               direct.upload_url AS uploadUrl,
               direct.upload_length AS uploadLength,
               direct.status AS directStatus,
               job.id AS jobId, job.status AS jobStatus,
               playback.playback_status AS playbackStatus,
               CASE WHEN EXISTS (SELECT 1 FROM verified_studio_video_slots metadata
                 WHERE metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id
                   AND metadata.provider_asset_id=asset.provider_asset_id
                   AND (media.orientation IS NULL OR metadata.slot=CASE WHEN media.orientation='portrait' THEN 'story' ELSE 'film' END)) THEN 1 ELSE 0 END AS trustedMetadataReady
        FROM media_uploads upload
        JOIN stream_direct_uploads direct
          ON direct.upload_id = upload.id
         AND direct.organization_id = upload.organization_id
         AND direct.channel_id = upload.channel_id
         AND direct.asset_id = upload.asset_id
         AND direct.media_id = upload.target_media_id
         AND direct.provider = 'cloudflare_stream'
        JOIN media_assets asset
          ON asset.id = upload.asset_id
         AND asset.organization_id = upload.organization_id
         AND asset.kind = 'stream_source'
         AND asset.archive_provider = 'cloudflare_stream'
         AND asset.video_provider = 'cloudflare_stream'
         AND asset.provider_asset_id = direct.provider_asset_id
         AND asset.stream_access_policy = 'signed_required'
        JOIN official_channel_media media
          ON media.id = upload.target_media_id
         AND media.organization_id = upload.organization_id
         AND media.channel_id = upload.channel_id
         AND media.archive_asset_id = upload.asset_id
         AND media.media_kind = 'video'
         AND (
           (media.inclusion_status = 'included_private' AND media.release_status = 'draft_only')
           OR
           (media.inclusion_status = 'included_public' AND media.release_status = 'public_preview')
         )
         AND media.automatic_publish = 0
         AND media.automatic_syndication = 0
        JOIN media_processing_jobs job
          ON job.asset_id = upload.asset_id
         AND job.organization_id = upload.organization_id
         AND job.job_type = 'adaptive_package'
         AND job.provider = 'cloudflare_stream'
        LEFT JOIN official_channel_media_playback playback
          ON playback.media_id = media.id
        WHERE upload.id = ?
          AND upload.organization_id = 'org_tngo'
          AND upload.channel_id = ?
          AND upload.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
          AND upload.status IN ('initiated', 'uploading', 'processing', 'complete', 'processing_failed')
          AND direct.status IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error')
          AND job.status IN ('processing', 'ready', 'provider_error', 'failed')
        LIMIT 1
      `,
      )
      .bind(uploadId, auth.channel.id)
      .first<DirectRecord>();
    logContext.jobId = record?.jobId;
    if (!record || !validStreamUid(record.providerAssetId)) {
      throw new BrandStudioInputError(
        "DIRECT_RECONCILE_NOT_AVAILABLE",
        "This private Stream upload is not ready for a status check.",
        409,
      );
    }
    if (
      record.directStatus === "ready" &&
      record.jobStatus === "ready" &&
      record.playbackStatus === "stream_ready" &&
      Number(record.trustedMetadataReady) === 1
    ) {
      return Response.json(
        {
          upload: { id: uploadId, status: "ready" },
          publication: { automatic: false, state: "not_changed" },
          syndication: { automatic: false, state: "not_sent" },
          replayed: true,
        },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    if (new Set(["provisioned", "transferring"]).has(record.directStatus)) {
      let providerProgress: { offset: number; length: number };
      try {
        providerProgress = await getDirectStreamUploadProgress(record.uploadUrl);
      } catch {
        throw new BrandStudioInputError(
          "STREAM_TRANSFER_CONFIRMATION_UNAVAILABLE",
          "Cloudflare transfer status could not be confirmed yet. Refresh shortly; completed bytes will not be sent again.",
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
          "Cloudflare has not received the complete film yet. The resumable transfer can continue from its last confirmed byte.",
          409,
        );
      }
    }

    const video = await secureStreamVideo(await getStreamVideo(record.providerAssetId));
    if (
      video.creator !== "tngo-org_tngo" ||
      video.meta?.tngoAssetId !== record.assetId ||
      String(video.meta?.tngoAttempt ?? "") !== "1" ||
      !streamVideoPlaybackPolicyValid(video)
    ) {
      throw new BrandStudioInputError(
        "STREAM_PROVIDER_IDENTITY_MISMATCH",
        "The Cloudflare asset does not match this private TNGO upload.",
        409,
      );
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
    const state = await persistStreamVideoState(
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

    return Response.json(
      {
        upload: { id: uploadId, status: state.jobStatus },
        publication: { automatic: false, state: "not_changed" },
        syndication: { automatic: false, state: "not_sent" },
      },
      {
        status: state.jobStatus === "ready" ? 200 : 202,
        headers: { "cache-control": "private, no-store" },
      },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.stream-uploads.reconcile-post", reason, {
        ...logContext,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
