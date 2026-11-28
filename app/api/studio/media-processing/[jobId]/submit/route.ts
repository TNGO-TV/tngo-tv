import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { archiveIdentityFailure } from "../../../../../../lib/server/r2-multipart";
import {
  copyAssetToStream,
  createStreamSourceSignature,
  findExistingStreamVideo,
  assertStreamProviderConfigured,
  getStreamVideo,
  secureStreamVideo,
  streamVideoPlaybackPolicyValid,
  validStreamUid,
  type StreamVideo,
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
  updatedAt: string;
  uploadStatus: string;
  archiveVerificationStatus: string;
  archiveVerifiedAt: string | null;
  rightsConfirmed: number;
  musicRightsStatus: string;
  mediaId: string;
  storageKey: string | null;
  uploadStorageKey: string;
  archiveEtag: string | null;
  byteSize: number | null;
  uploadByteSize: number;
};

function matchesAttempt(
  video: StreamVideo,
  assetId: string,
  attempt: number,
  expectedUid?: string,
) {
  const name = attempt <= 1 ? `tngo:${assetId}` : `tngo:${assetId}:attempt:${attempt}`;
  return (
    Number.isSafeInteger(attempt) &&
    attempt > 0 &&
    validStreamUid(video.uid) &&
    (!expectedUid || video.uid === expectedUid) &&
    video.creator === "tngo-org_tngo" &&
    video.meta?.tngoAssetId === assetId &&
    Number(video.meta?.tngoAttempt) === attempt &&
    video.meta?.name === name
  );
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { jobId } = await context.params;
  const db = getD1();
  const job = await db
    .prepare(
      `
      SELECT mpj.id AS jobId, mpj.asset_id AS assetId, mpj.status AS jobStatus,
             mpj.provider, mpj.attempts, mpj.updated_at AS updatedAt,
             ma.provider_asset_id AS providerAssetId,
             mu.status AS uploadStatus, mu.rights_confirmed AS rightsConfirmed,
             mu.archive_verification_status AS archiveVerificationStatus,
             mu.archive_verified_at AS archiveVerifiedAt,
             mu.music_rights_status AS musicRightsStatus,
             ma.storage_key AS storageKey, ma.byte_size AS byteSize, mu.byte_size AS uploadByteSize,
             mu.storage_key AS uploadStorageKey, mu.archive_etag AS archiveEtag,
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
    `,
    )
    .bind(jobId, auth.organizationId)
    .first<ProcessingRecord>();
  if (!job) {
    return apiError(
      "STREAM_JOB_NOT_FOUND",
      "Attach a completed R2 master to its canonical film first.",
      404,
    );
  }
  if (
    job.uploadStatus !== "archive_validated" ||
    job.archiveVerificationStatus !== "verified" ||
    !job.archiveVerifiedAt ||
    !job.rightsConfirmed ||
    !new Set(["none", "owned", "licensed"]).has(job.musicRightsStatus)
  ) {
    return apiError(
      "STREAM_JOB_RIGHTS_BLOCKED",
      "Confirm hosting and music rights before private Stream processing.",
      409,
    );
  }

  const failureContext = { request, status: 503, jobId: job.jobId };
  try {
    assertStreamProviderConfigured();
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-processing.submit", error, failureContext);
    return apiError(
      "STREAM_PROVIDER_NOT_CONFIGURED",
      "Connect the complete Cloudflare Stream account, webhook and playback configuration first.",
      503,
    );
  }
  // Recheck the same source attachment, archive and rights when claiming work;
  // provider reads may yield while an owner withdraws or replaces the source.
  const currentSourceGuard = `EXISTS (
          SELECT 1 FROM media_assets asset
          JOIN media_uploads upload ON upload.asset_id=asset.id AND upload.organization_id=asset.organization_id
          JOIN official_channel_media media ON media.id=upload.target_media_id
            AND media.organization_id=upload.organization_id AND media.channel_id=upload.channel_id
            AND media.archive_asset_id=asset.id
          WHERE asset.id=media_processing_jobs.asset_id AND asset.organization_id=media_processing_jobs.organization_id
            AND asset.archive_provider='r2_owned' AND asset.status<>'upload_aborted'
            AND asset.provider_asset_id IS ? AND media.id=? AND media.media_kind='video'
            AND upload.status='archive_validated' AND upload.archive_verification_status='verified'
            AND asset.storage_key=? AND asset.byte_size=? AND upload.storage_key=asset.storage_key AND upload.byte_size=asset.byte_size AND upload.archive_etag=?
            AND upload.archive_verified_at IS NOT NULL AND upload.rights_confirmed=1
            AND upload.music_rights_status IN ('none','owned','licensed')
            AND media.automatic_publish=0 AND media.automatic_syndication=0
            AND ((media.inclusion_status='included_private' AND media.release_status='draft_only')
              OR (media.inclusion_status='included_public' AND media.release_status='public_preview'))
        )`;
  const reconciliationTarget = {
    jobId: job.jobId,
    assetId: job.assetId,
    mediaId: job.mediaId,
    organizationId: auth.organizationId,
    previousProviderAssetId: job.providerAssetId,
    expectedAttempt: Number(job.attempts),
    expectedClaimedAt: job.updatedAt,
  };
  const reconciliationActor = auth.actor;
  async function reconcile(video: StreamVideo) {
    const state = await persistStreamVideoState(
      db,
      reconciliationTarget,
      video,
      reconciliationActor,
      requestId(request),
      "media.stream.reconciled",
    );
    return Response.json(
      {
        job: {
          id: reconciliationTarget.jobId,
          assetId: reconciliationTarget.assetId,
          status: state.jobStatus,
        },
        replayed: true,
      },
      { headers: { "cache-control": "no-store" } },
    );
  }
  let discoverCurrentAttempt =
    !job.providerAssetId &&
    Number(job.attempts) > 0 &&
    new Set([
      "awaiting_provider",
      "awaiting_public_approval",
      "submitting",
      "provider_error",
      "failed",
    ]).has(job.jobStatus);
  let confirmedAttemptFailed = false;
  if (
    job.providerAssetId &&
    new Set([
      "awaiting_provider",
      "awaiting_public_approval",
      "submitting",
      "processing",
      "provider_error",
      "failed",
      "ready",
    ]).has(job.jobStatus)
  ) {
    try {
      const original = await getStreamVideo(job.providerAssetId);
      const providerAttempt = Number(original.meta?.tngoAttempt);
      // A new copy may have been accepted before its response was saved. The
      // retained UID then belongs to an earlier attempt; verify that failure,
      // and discover the current attempt without allocating another encode.
      const earlierAttempt =
        Number.isSafeInteger(providerAttempt) &&
        providerAttempt > 0 &&
        providerAttempt < Number(job.attempts);
      if (
        (!earlierAttempt && providerAttempt !== Number(job.attempts)) ||
        !matchesAttempt(original, job.assetId, providerAttempt, job.providerAssetId)
      ) {
        return apiError(
          "STREAM_PROVIDER_IDENTITY_MISMATCH",
          "The Stream asset does not match this processing attempt.",
          409,
        );
      }
      const video = await secureStreamVideo(original);
      if (
        !matchesAttempt(video, job.assetId, providerAttempt, job.providerAssetId) ||
        !streamVideoPlaybackPolicyValid(video)
      ) {
        return apiError(
          "STREAM_PROVIDER_IDENTITY_MISMATCH",
          "The Stream asset does not match this archived TNGO master.",
          409,
        );
      }
      if (earlierAttempt) {
        if (video.status?.state !== "error") {
          return apiError(
            "STREAM_PROVIDER_IDENTITY_MISMATCH",
            "The stored Stream asset does not confirm the previous attempt failed.",
            409,
          );
        }
        discoverCurrentAttempt = true;
      } else if (video.status?.state !== "error") {
        return await reconcile(video);
      } else {
        confirmedAttemptFailed = true;
      }
    } catch (reason) {
      if (reason instanceof Error && reason.message === "STREAM_STATE_CONFLICT") {
        return apiError(
          "STREAM_STATE_CONFLICT",
          "This processing attempt changed. Refresh before retrying.",
          409,
        );
      }
      // A local failure is not proof that the provider attempt failed. Preserve
      // the receipt until its exact asset can be read and secured successfully.
      if (
        !request.signal.aborted &&
        !(
          reason instanceof Error &&
          (reason.name === "AbortError" || reason.name === "SyntaxError")
        )
      )
        logError("studio.media-processing.submit", reason, failureContext);
      return apiError(
        "STREAM_PROVIDER_RECONCILE_FAILED",
        "Cloudflare Stream status could not be refreshed. The master remains safe in R2 and processing can be checked again.",
        503,
      );
    }
  }
  if (discoverCurrentAttempt) {
    try {
      const foundAttempt = await findExistingStreamVideo(job.assetId, Number(job.attempts));
      if (foundAttempt) {
        if (!matchesAttempt(foundAttempt, job.assetId, Number(job.attempts))) {
          return apiError(
            "STREAM_PROVIDER_IDENTITY_MISMATCH",
            "The prior Stream asset does not match this processing attempt.",
            409,
          );
        }
        const previousAttempt = await secureStreamVideo(foundAttempt);
        if (
          !matchesAttempt(previousAttempt, job.assetId, Number(job.attempts), foundAttempt.uid) ||
          !streamVideoPlaybackPolicyValid(previousAttempt)
        ) {
          return apiError(
            "STREAM_PROVIDER_IDENTITY_MISMATCH",
            "The prior Stream attempt does not match this archived TNGO master.",
            409,
          );
        }
        if (previousAttempt.status?.state !== "error") {
          return await reconcile(previousAttempt);
        }
        confirmedAttemptFailed = true;
      } else {
        return apiError(
          "STREAM_PROVIDER_RECONCILE_FAILED",
          "The current Stream attempt could not be confirmed. The master remains safe in R2; check processing again shortly.",
          503,
        );
      }
    } catch (reason) {
      if (reason instanceof Error && reason.message === "STREAM_STATE_CONFLICT") {
        return apiError(
          "STREAM_STATE_CONFLICT",
          "This processing attempt changed. Refresh before retrying.",
          409,
        );
      }
      if (
        !request.signal.aborted &&
        !(
          reason instanceof Error &&
          (reason.name === "AbortError" || reason.name === "SyntaxError")
        )
      )
        logError("studio.media-processing.submit", reason, failureContext);
      return apiError(
        "STREAM_PROVIDER_RECONCILE_FAILED",
        "The prior Cloudflare Stream attempt could not be checked safely. The master remains in R2; retry the status check shortly.",
        503,
      );
    }
  }

  // Reconciliation above remains available for existing encodes. New allocation
  // requires the independently retained source to still match its verified identity.
  try {
    if (
      !job.storageKey ||
      job.uploadStorageKey !== job.storageKey ||
      !job.archiveEtag ||
      !Number.isSafeInteger(job.byteSize) ||
      Number(job.byteSize) < 1 ||
      Number(job.uploadByteSize) !== Number(job.byteSize)
    ) {
      return apiError(
        "STREAM_ORIGINAL_UNVERIFIED",
        "The archived original needs a complete matching identity before another encode.",
        409,
      );
    }
    const original = await getMediaBucket().head(job.storageKey);
    if (
      !original ||
      original.etag !== job.archiveEtag ||
      archiveIdentityFailure(original, {
        organizationId: auth.organizationId,
        assetId: job.assetId,
        byteSize: Number(job.byteSize),
      })
    ) {
      return apiError(
        "STREAM_ORIGINAL_MISSING_OR_CHANGED",
        "The retained original is missing or changed. Restore its verified bytes before another encode.",
        409,
      );
    }
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-processing.submit", error, failureContext);
    return apiError(
      "STREAM_ORIGINAL_CHECK_UNAVAILABLE",
      "The original archive could not be checked. No new encode was requested.",
      503,
    );
  }

  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const reuseStaleAttempt = job.jobStatus === "submitting" && !confirmedAttemptFailed;
  const submissionAttempt = reuseStaleAttempt
    ? Math.max(1, Number(job.attempts))
    : Number(job.attempts) + 1;
  await db
    .prepare(
      `
      UPDATE media_processing_jobs
      SET status = 'provider_error', last_error_code = 'STREAM_SUBMISSION_STALE', updated_at = ?
      WHERE id = ? AND organization_id = ? AND status = 'submitting' AND updated_at < ?
        AND attempts = ? AND updated_at = ? AND ${currentSourceGuard}
    `,
    )
    .bind(
      claimedAt,
      jobId,
      auth.organizationId,
      staleBefore,
      Number(job.attempts),
      job.updatedAt,
      job.providerAssetId,
      job.mediaId,
      job.storageKey,
      job.byteSize,
      job.archiveEtag,
    )
    .run();
  const claim = await db
    .prepare(
      `
      UPDATE media_processing_jobs
      SET provider = 'cloudflare_stream', status = 'submitting',
          attempts = CASE WHEN ? = 1 THEN attempts ELSE attempts + 1 END,
          last_error_code = NULL, updated_at = ?
      WHERE id = ? AND organization_id = ? AND attempts = ?
        AND updated_at = ?
        AND status IN ('awaiting_provider', 'awaiting_public_approval', 'provider_error', 'failed')
        AND ${currentSourceGuard}
    `,
    )
    .bind(
      reuseStaleAttempt ? 1 : 0,
      claimedAt,
      jobId,
      auth.organizationId,
      Number(job.attempts),
      job.jobStatus === "submitting" ? claimedAt : job.updatedAt,
      job.providerAssetId,
      job.mediaId,
      job.storageKey,
      job.byteSize,
      job.archiveEtag,
    )
    .run();
  if (Number(claim.meta.changes ?? 0) !== 1) {
    return apiError(
      "STREAM_JOB_BUSY",
      "This processing job is already being submitted or processed.",
      409,
    );
  }

  try {
    const expiresAt = Math.floor(Date.now() / 1000) + 47 * 60 * 60;
    const signature = await createStreamSourceSignature(job.assetId, expiresAt);
    const sourceUrl = new URL(
      `/api/internal/stream-source/${encodeURIComponent(job.assetId)}`,
      "https://tngo.tv",
    );
    sourceUrl.searchParams.set("exp", String(expiresAt));
    sourceUrl.searchParams.set("sig", signature);

    const existing = await findExistingStreamVideo(job.assetId, submissionAttempt);
    const submitted =
      existing ?? (await copyAssetToStream(job.assetId, sourceUrl.toString(), submissionAttempt));
    if (!matchesAttempt(submitted, job.assetId, submissionAttempt)) {
      throw new Error("STREAM_PROVIDER_IDENTITY_MISMATCH");
    }
    const video = await secureStreamVideo(submitted);
    if (
      !matchesAttempt(video, job.assetId, submissionAttempt, submitted.uid) ||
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
        expectedAttempt: submissionAttempt,
        expectedClaimedAt: claimedAt,
      },
      video,
      auth.actor,
      requestId(request),
      "media.stream.submitted",
    );

    return Response.json(
      {
        job: { id: jobId, assetId: job.assetId, status: state.jobStatus },
        replayed: Boolean(existing),
      },
      { status: existing ? 200 : 202, headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    if (reason instanceof Error && reason.message === "STREAM_STATE_CONFLICT") {
      return apiError(
        "STREAM_STATE_CONFLICT",
        "This processing attempt changed. Refresh before retrying.",
        409,
      );
    }
    const rawCode = reason instanceof Error ? reason.message : "STREAM_PROVIDER_REQUEST_FAILED";
    const errorCode = /^[A-Z0-9_]{3,80}$/.test(rawCode)
      ? rawCode
      : "STREAM_PROVIDER_REQUEST_FAILED";
    const retryStatus = errorCode.includes("NOT_CONFIGURED")
      ? "awaiting_provider"
      : "provider_error";
    await db
      .prepare(
        `
        UPDATE media_processing_jobs
        SET status = ?, last_error_code = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND status = 'submitting'
          AND attempts = ? AND updated_at = ?
      `,
      )
      .bind(
        retryStatus,
        errorCode,
        new Date().toISOString(),
        jobId,
        auth.organizationId,
        submissionAttempt,
        claimedAt,
      )
      .run();
    if (
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.media-processing.submit", reason, failureContext);
    return apiError(
      errorCode,
      retryStatus === "awaiting_provider"
        ? "Cloudflare Stream must be connected before this master can be processed."
        : "Cloudflare Stream processing could not be confirmed. The master remains safe in R2; retry to check the current attempt.",
      503,
    );
  }
}
