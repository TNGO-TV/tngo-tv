import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  assertStreamProviderConfigured,
  getStreamVideo,
  secureStreamVideo,
  streamVideoPlaybackPolicyValid,
} from "../../../../../../lib/server/cloudflare-stream";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { persistStreamVideoState } from "../../../../../../lib/server/stream-state";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ jobId: string }> };

type ReconciliationRecord = {
  jobId: string;
  jobStatus: string;
  providerAttempt: number;
  assetId: string;
  mediaId: string;
  providerAssetId: string;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { jobId } = await context.params;

  try {
    assertStreamProviderConfigured();
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-processing.reconcile", error, { request, status: 503 });
    return apiError(
      "STREAM_PROVIDER_NOT_CONFIGURED",
      "Connect the complete Cloudflare Stream account, webhook and playback configuration first.",
      503,
    );
  }

  const db = getD1();
  const record = await db
    .prepare(
      `
      SELECT mpj.id AS jobId, mpj.status AS jobStatus, mpj.attempts AS providerAttempt,
             ma.id AS assetId, ma.provider_asset_id AS providerAssetId,
             ocm.id AS mediaId
      FROM media_processing_jobs mpj
      JOIN media_assets ma
        ON ma.id = mpj.asset_id AND ma.organization_id = mpj.organization_id
      JOIN official_channel_media ocm
        ON ocm.archive_asset_id = ma.id AND ocm.organization_id = ma.organization_id
      JOIN media_uploads mu
        ON mu.asset_id = ma.id AND mu.organization_id = ma.organization_id
       AND mu.target_media_id = ocm.id
      WHERE mpj.id = ? AND mpj.organization_id = ?
        AND mpj.job_type = 'adaptive_package'
        AND mpj.provider = 'cloudflare_stream'
        AND mpj.status IN ('processing', 'provider_error', 'failed', 'ready')
        AND ma.video_provider = 'cloudflare_stream'
        AND ma.provider_asset_id IS NOT NULL
        AND ocm.media_kind = 'video'
        AND mu.status = 'archive_validated'
        AND mu.archive_verification_status = 'verified'
        AND mu.archive_verified_at IS NOT NULL
        AND (
          (ocm.inclusion_status = 'included_private' AND ocm.release_status = 'draft_only')
          OR
          (ocm.inclusion_status = 'included_public' AND ocm.release_status = 'public_preview')
        )
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      LIMIT 1
    `,
    )
    .bind(jobId, auth.organizationId)
    .first<ReconciliationRecord>();
  if (!record) {
    return apiError(
      "STREAM_JOB_NOT_RECONCILABLE",
      "This job has not yet been attached and submitted to Cloudflare Stream.",
      404,
    );
  }
  const failureContext = { request, status: 503, jobId: record.jobId };
  try {
    const video = await secureStreamVideo(await getStreamVideo(record.providerAssetId));
    if (
      video.creator !== "tngo-org_tngo" ||
      video.meta?.tngoAssetId !== record.assetId ||
      Number(video.meta?.tngoAttempt) !== record.providerAttempt ||
      !streamVideoPlaybackPolicyValid(video)
    ) {
      return apiError(
        "STREAM_PROVIDER_IDENTITY_MISMATCH",
        "The Stream asset does not match this archived TNGO master.",
        409,
      );
    }
    const state = await persistStreamVideoState(
      db,
      {
        jobId: record.jobId,
        assetId: record.assetId,
        mediaId: record.mediaId,
        organizationId: auth.organizationId,
        previousProviderAssetId: record.providerAssetId,
        expectedAttempt: record.providerAttempt,
      },
      video,
      auth.actor,
      requestId(request),
      "media.stream.reconciled",
    );
    return Response.json(
      { job: { id: record.jobId, assetId: record.assetId, status: state.jobStatus } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "STREAM_STATE_CONFLICT") {
      return apiError(
        "STREAM_STATE_CONFLICT",
        "This processing attempt changed while its status was being checked. Refresh the job before trying again.",
        409,
      );
    }
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-processing.reconcile", error, failureContext);
    return apiError(
      "STREAM_PROVIDER_RECONCILE_FAILED",
      "Cloudflare Stream status could not be refreshed. The master remains safe in R2 and can be checked again.",
      503,
    );
  }
}
