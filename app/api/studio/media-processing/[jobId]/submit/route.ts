import { getD1 } from "../../../../../../db";
import {
  copyAssetToStream,
  createStreamSourceSignature,
  findExistingStreamVideo,
  assertStreamProviderConfigured,
  getStreamVideo,
  secureStreamVideo,
  streamVideoPlaybackPolicyValid,
} from "../../../../../../lib/server/cloudflare-stream";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { persistStreamVideoState } from "../../../../../../lib/server/stream-state";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ jobId: string }> };

type ProcessingRecord = {
  jobId: string;
  assetId: string;
  jobStatus: string;
  provider: string;
  providerAssetId: string | null;
  attempts: number;
  uploadStatus: string;
  archiveVerificationStatus: string;
  archiveVerifiedAt: string | null;
  rightsConfirmed: number;
  musicRightsStatus: string;
  publicReleaseConfirmed: number;
  mediaId: string;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { jobId } = await context.params;
  const db = getD1();
  const job = await db
    .prepare(`
      SELECT mpj.id AS jobId, mpj.asset_id AS assetId, mpj.status AS jobStatus,
             mpj.provider, mpj.attempts, ma.provider_asset_id AS providerAssetId,
             mu.status AS uploadStatus, mu.rights_confirmed AS rightsConfirmed,
             mu.archive_verification_status AS archiveVerificationStatus,
             mu.archive_verified_at AS archiveVerifiedAt,
             mu.music_rights_status AS musicRightsStatus,
             mu.public_release_confirmed AS publicReleaseConfirmed,
             ocm.id AS mediaId
      FROM media_processing_jobs mpj
      JOIN media_assets ma
        ON ma.id = mpj.asset_id AND ma.organization_id = mpj.organization_id
      JOIN media_uploads mu
        ON mu.asset_id = ma.id AND mu.organization_id = ma.organization_id
      JOIN official_channel_media ocm
        ON ocm.archive_asset_id = ma.id AND ocm.organization_id = ma.organization_id
       AND mu.target_media_id = ocm.id
      WHERE mpj.id = ? AND mpj.organization_id = ?
        AND mpj.job_type = 'adaptive_package'
        AND ma.archive_provider = 'r2_owned'
        AND ocm.media_kind = 'video'
        AND (
          (ocm.inclusion_status = 'included_private' AND ocm.release_status = 'draft_only')
          OR
          (ocm.inclusion_status = 'included_public' AND ocm.release_status = 'public_preview')
        )
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      LIMIT 1
    `)
    .bind(jobId, auth.organizationId)
    .first<ProcessingRecord>();
  if (!job) {
    return apiError("STREAM_JOB_NOT_FOUND", "Attach a completed R2 master to its canonical film first.", 404);
  }
  if (
    job.uploadStatus !== "archive_validated" ||
    job.archiveVerificationStatus !== "verified" ||
    !job.archiveVerifiedAt ||
    !job.rightsConfirmed ||
    !job.publicReleaseConfirmed ||
    !new Set(["none", "owned", "licensed"]).has(job.musicRightsStatus)
  ) {
    return apiError("STREAM_JOB_RIGHTS_BLOCKED", "Complete the rights and public-release declarations before processing.", 409);
  }

  try {
    assertStreamProviderConfigured();
  } catch {
    return apiError(
      "STREAM_PROVIDER_NOT_CONFIGURED",
      "Connect the complete Cloudflare Stream account, webhook and playback configuration first.",
      503,
    );
  }
  if (
    job.providerAssetId &&
    new Set(["processing", "provider_error", "failed", "ready"]).has(job.jobStatus)
  ) {
    try {
      const video = await secureStreamVideo(await getStreamVideo(job.providerAssetId));
      if (
        video.creator !== "tngo-org_tngo" ||
        video.meta?.tngoAssetId !== job.assetId ||
        !streamVideoPlaybackPolicyValid(video)
      ) {
        return apiError(
          "STREAM_PROVIDER_IDENTITY_MISMATCH",
          "The Stream asset does not match this archived TNGO master.",
          409,
        );
      }
      if (video.status?.state !== "error") {
        const state = await persistStreamVideoState(
          db,
          {
            jobId: job.jobId,
            assetId: job.assetId,
          mediaId: job.mediaId,
          organizationId: auth.organizationId,
          previousProviderAssetId: job.providerAssetId,
          },
          video,
          auth.actor,
          requestId(request),
          "media.stream.reconciled",
        );
        return Response.json(
          { job: { id: job.jobId, assetId: job.assetId, status: state.jobStatus }, replayed: true },
          { headers: { "cache-control": "no-store" } },
        );
      }
    } catch {
      if (new Set(["processing", "ready"]).has(job.jobStatus)) {
        return apiError(
          "STREAM_PROVIDER_RECONCILE_FAILED",
          "Cloudflare Stream status could not be refreshed. The master remains safe in R2 and processing can be checked again.",
          503,
        );
      }
    }
  }
  if (
    !job.providerAssetId &&
    Number(job.attempts) > 0 &&
    new Set(["submitting", "provider_error", "failed"]).has(job.jobStatus)
  ) {
    try {
      const foundAttempt = await findExistingStreamVideo(job.assetId, Number(job.attempts));
      if (foundAttempt) {
        const previousAttempt = await secureStreamVideo(foundAttempt);
        if (
          previousAttempt.creator !== "tngo-org_tngo" ||
          previousAttempt.meta?.tngoAssetId !== job.assetId ||
          !streamVideoPlaybackPolicyValid(previousAttempt)
        ) {
          return apiError(
            "STREAM_PROVIDER_IDENTITY_MISMATCH",
            "The prior Stream attempt does not match this archived TNGO master.",
            409,
          );
        }
        if (previousAttempt.status?.state !== "error") {
          const state = await persistStreamVideoState(
            db,
            {
              jobId: job.jobId,
              assetId: job.assetId,
              mediaId: job.mediaId,
              organizationId: auth.organizationId,
              previousProviderAssetId: null,
            },
            previousAttempt,
            auth.actor,
            requestId(request),
            "media.stream.reconciled",
          );
          return Response.json(
            { job: { id: job.jobId, assetId: job.assetId, status: state.jobStatus }, replayed: true },
            { headers: { "cache-control": "no-store" } },
          );
        }
      }
    } catch {
      return apiError(
        "STREAM_PROVIDER_RECONCILE_FAILED",
        "The prior Cloudflare Stream attempt could not be checked safely. The master remains in R2; retry the status check shortly.",
        503,
      );
    }
  }

  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const reuseStaleAttempt = job.jobStatus === "submitting";
  const submissionAttempt =
    job.jobStatus === "submitting"
      ? Math.max(1, Number(job.attempts))
      : Number(job.attempts) + 1;
  await db
    .prepare(`
      UPDATE media_processing_jobs
      SET status = 'provider_error', last_error_code = 'STREAM_SUBMISSION_STALE', updated_at = ?
      WHERE id = ? AND organization_id = ? AND status = 'submitting' AND updated_at < ?
    `)
    .bind(claimedAt, jobId, auth.organizationId, staleBefore)
    .run();
  const claim = await db
    .prepare(`
      UPDATE media_processing_jobs
      SET provider = 'cloudflare_stream', status = 'submitting',
          attempts = CASE WHEN ? = 1 THEN attempts ELSE attempts + 1 END,
          last_error_code = NULL, updated_at = ?
      WHERE id = ? AND organization_id = ?
        AND status IN ('awaiting_provider', 'awaiting_public_approval', 'provider_error', 'failed')
    `)
    .bind(reuseStaleAttempt ? 1 : 0, claimedAt, jobId, auth.organizationId)
    .run();
  if (Number(claim.meta.changes ?? 0) !== 1) {
    return apiError("STREAM_JOB_BUSY", "This processing job is already being submitted or processed.", 409);
  }

  try {
    const expiresAt = Math.floor(Date.now() / 1000) + 47 * 60 * 60;
    const signature = await createStreamSourceSignature(job.assetId, expiresAt);
    const sourceUrl = new URL(
      `/api/internal/stream-source/${encodeURIComponent(job.assetId)}`,
      "https://tngotv.com",
    );
    sourceUrl.searchParams.set("exp", String(expiresAt));
    sourceUrl.searchParams.set("sig", signature);

    const existing = await findExistingStreamVideo(job.assetId, submissionAttempt);
    const submitted = existing ?? (await copyAssetToStream(job.assetId, sourceUrl.toString(), submissionAttempt));
    const video = await secureStreamVideo(submitted);
    if (
      video.creator !== "tngo-org_tngo" ||
      video.meta?.tngoAssetId !== job.assetId ||
      !streamVideoPlaybackPolicyValid(video)
    ) {
      throw new Error("STREAM_PROVIDER_IDENTITY_MISMATCH");
    }
    const state = await persistStreamVideoState(
      db,
      {
        jobId,
        assetId: job.assetId,
        mediaId: job.mediaId,
        organizationId: auth.organizationId,
        previousProviderAssetId: job.providerAssetId,
      },
      video,
      auth.actor,
      requestId(request),
      "media.stream.submitted",
    );

    return Response.json(
      { job: { id: jobId, assetId: job.assetId, status: state.jobStatus }, replayed: Boolean(existing) },
      { status: existing ? 200 : 202, headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    const rawCode = reason instanceof Error ? reason.message : "STREAM_PROVIDER_REQUEST_FAILED";
    const errorCode = /^[A-Z0-9_]{3,80}$/.test(rawCode) ? rawCode : "STREAM_PROVIDER_REQUEST_FAILED";
    const retryStatus = errorCode.includes("NOT_CONFIGURED") ? "awaiting_provider" : "provider_error";
    await db
      .prepare(`
        UPDATE media_processing_jobs
        SET status = ?, last_error_code = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND status = 'submitting'
      `)
      .bind(retryStatus, errorCode, new Date().toISOString(), jobId, auth.organizationId)
      .run();
    return apiError(
      errorCode,
      retryStatus === "awaiting_provider"
        ? "Cloudflare Stream must be connected before this master can be processed."
        : "Cloudflare Stream did not accept this job. It remains safe in the private R2 archive and can be retried.",
      503,
    );
  }
}
