import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { muxCredentials } from "../../../../../../lib/server/mux-api";
import {
  describeMuxAsset,
  muxProcessingApi,
  persistMuxProcessingState,
} from "../../../../../../lib/server/mux-processing";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ jobId: string }> };

type ReconciliationRecord = {
  jobId: string;
  jobStatus: string;
  attempt: number;
  assetId: string;
  mediaId: string;
  providerAssetId: string;
};

/** Re-reads a submitted job's Mux asset and records what Mux reports. */
export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { jobId } = await context.params;
  const credentials = muxCredentials();
  if (!credentials.tokenId || !credentials.tokenSecret)
    return apiError(
      "MUX_NOT_CONFIGURED",
      "Connect the Mux API token before checking processing.",
      503,
    );

  const db = getD1();
  const record = await db
    .prepare(
      `
      SELECT mpj.id AS jobId, mpj.status AS jobStatus, mpj.attempts AS attempt,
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
        AND mpj.provider = 'mux'
        AND mpj.status IN ('processing', 'provider_error', 'ready')
        AND ma.video_provider = 'mux'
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
  if (!record)
    return apiError(
      "PROCESSING_JOB_NOT_RECONCILABLE",
      "This job has not been submitted to Mux yet.",
      404,
    );
  const target = {
    jobId: record.jobId,
    assetId: record.assetId,
    mediaId: record.mediaId,
    organizationId: auth.organizationId,
    attempt: Number(record.attempt),
  };
  try {
    const asset = await muxProcessingApi().getAsset(record.providerAssetId);
    const state = await persistMuxProcessingState(
      db,
      target,
      asset.id,
      describeMuxAsset(asset, target),
      auth.actor ?? "",
      requestId(request),
      "media.mux.reconciled",
    );
    return Response.json(
      { job: { id: record.jobId, assetId: record.assetId, status: state.jobStatus } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "MUX_STATE_CONFLICT")
      return apiError(
        "MUX_STATE_CONFLICT",
        "This processing attempt changed while its status was being checked. Refresh the job before trying again.",
        409,
      );
    if (error instanceof Error && error.message === "MUX_PROVIDER_IDENTITY_MISMATCH")
      return apiError(
        "MUX_PROVIDER_IDENTITY_MISMATCH",
        "The Mux asset does not match this archived TNGO master.",
        409,
      );
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("studio.media-processing.reconcile", error, { request, status: 503, jobId });
    return apiError(
      "MUX_RECONCILE_FAILED",
      "Mux status could not be refreshed. The master remains safe in R2 and can be checked again.",
      503,
    );
  }
}
