import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { archiveIdentityFailure } from "../../../../../../lib/server/r2-multipart";
import { muxCredentials, type MuxAsset } from "../../../../../../lib/server/mux-api";
import {
  describeMuxAsset,
  muxProcessingApi,
  muxProcessingPassthrough,
  persistMuxProcessingState,
  type MuxProcessingTarget,
} from "../../../../../../lib/server/mux-processing";
import { muxPlaybackConfigured } from "../../../../../../lib/server/mux-playback";
import { signedAssetSourceUrl } from "../../../../../../lib/server/media-source-signature";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";
import { wroteRow } from "../../../../../../lib/server/d1-changes";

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

/** A submission left in 'submitting' this long is treated as lost and may be retried. */
const STALE_SUBMISSION_MS = 15 * 60 * 1000;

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
      "PROCESSING_JOB_NOT_FOUND",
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
      "PROCESSING_RIGHTS_BLOCKED",
      "Confirm hosting and music rights before private processing.",
      409,
    );
  }

  const failureContext = { request, status: 503, jobId: job.jobId };
  const credentials = muxCredentials();
  if (!credentials.tokenId || !credentials.tokenSecret || !muxPlaybackConfigured()) {
    return apiError(
      "MUX_NOT_CONFIGURED",
      "Connect the Mux API token and signing key before processing films.",
      503,
    );
  }
  const mux = muxProcessingApi();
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
  const attempt = Number(job.attempts);
  const claimed = job;
  const actor = auth.actor ?? "";
  const target = (at: number): MuxProcessingTarget => ({
    jobId: claimed.jobId,
    assetId: claimed.assetId,
    mediaId: claimed.mediaId,
    organizationId: auth.organizationId,
    attempt: at,
  });
  async function record(
    asset: MuxAsset,
    at: number,
    action: "media.mux.submitted" | "media.mux.reconciled",
  ) {
    const state = await persistMuxProcessingState(
      db,
      target(at),
      asset.id,
      describeMuxAsset(asset, target(at)),
      actor,
      requestId(request),
      action,
    );
    return Response.json(
      {
        job: { id: claimed.jobId, assetId: claimed.assetId, status: state.jobStatus },
        replayed: action === "media.mux.reconciled",
      },
      {
        status: action === "media.mux.submitted" ? 202 : 200,
        headers: { "cache-control": "no-store" },
      },
    );
  }
  let previousAttemptFailed = false;
  try {
    // An attached Mux asset for this attempt is refreshed, never replaced, unless Mux says it failed.
    if (job.provider === "mux" && job.providerAssetId && attempt > 0) {
      const asset = await mux.getAsset(job.providerAssetId);
      if (asset.passthrough !== muxProcessingPassthrough(target(attempt)))
        return apiError(
          "MUX_PROVIDER_IDENTITY_MISMATCH",
          "The Mux asset does not match this processing attempt.",
          409,
        );
      if (asset.status !== "errored") return await record(asset, attempt, "media.mux.reconciled");
      previousAttemptFailed = true;
    }
    // A submission whose response was lost may still have created its asset: find it by passthrough.
    if (job.provider === "mux" && job.jobStatus === "submitting" && attempt > 0) {
      const found = await mux.findAssets(muxProcessingPassthrough(target(attempt)));
      if (found.length > 1)
        return apiError(
          "MUX_PROVIDER_IDENTITY_MISMATCH",
          "More than one Mux asset claims this processing attempt.",
          409,
        );
      if (found.length === 1) {
        const attached = await db
          .prepare(
            `UPDATE media_assets SET provider_asset_id = ?, video_provider = 'mux', updated_at = ?
            WHERE id = ? AND organization_id = ? AND (provider_asset_id IS NULL OR provider_asset_id = ?)
              AND EXISTS (SELECT 1 FROM media_processing_jobs j WHERE j.id = ? AND j.organization_id = ?
                AND j.provider = 'mux' AND j.status = 'submitting' AND j.attempts = ? AND j.updated_at = ?)`,
          )
          .bind(
            found[0].id,
            new Date().toISOString(),
            job.assetId,
            auth.organizationId,
            job.providerAssetId,
            job.jobId,
            auth.organizationId,
            attempt,
            job.updatedAt,
          )
          .run();
        if (!wroteRow(attached))
          return apiError(
            "MUX_STATE_CONFLICT",
            "This processing attempt changed. Refresh before retrying.",
            409,
          );
        return await record(found[0], attempt, "media.mux.reconciled");
      }
      if (Date.now() - Date.parse(job.updatedAt) < STALE_SUBMISSION_MS)
        return apiError(
          "MUX_SUBMISSION_PENDING",
          "The current Mux submission is not visible yet. The master remains safe in R2; check again shortly.",
          503,
        );
    }
  } catch (reason) {
    if (reason instanceof Error && reason.message === "MUX_STATE_CONFLICT")
      return apiError(
        "MUX_STATE_CONFLICT",
        "This processing attempt changed. Refresh before retrying.",
        409,
      );
    // A local failure is not proof that the Mux attempt failed; keep the receipt and check again.
    if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
      logError("studio.media-processing.submit", reason, failureContext);
    return apiError(
      "MUX_RECONCILE_FAILED",
      "Mux status could not be refreshed. The master remains safe in R2 and can be checked again.",
      503,
    );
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
        "ORIGINAL_UNVERIFIED",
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
        "ORIGINAL_MISSING_OR_CHANGED",
        "The retained original is missing or changed. Restore its verified bytes before another encode.",
        409,
      );
    }
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("studio.media-processing.submit", error, failureContext);
    return apiError(
      "ORIGINAL_CHECK_UNAVAILABLE",
      "The original archive could not be checked. No new encode was requested.",
      503,
    );
  }

  const claimedAt = new Date().toISOString();
  const submissionAttempt = attempt + 1;
  const claim = await db
    .prepare(
      `
      UPDATE media_processing_jobs
      SET provider = 'mux', status = 'submitting', attempts = attempts + 1,
          last_error_code = NULL, updated_at = ?
      WHERE id = ? AND organization_id = ? AND attempts = ? AND updated_at = ?
        AND (status IN ('awaiting_provider', 'awaiting_public_approval', 'provider_error', 'failed')
          OR (status = 'submitting' AND ? = 1)
          OR (status IN ('processing', 'ready') AND ? = 1))
        AND ${currentSourceGuard}
    `,
    )
    .bind(
      claimedAt,
      jobId,
      auth.organizationId,
      attempt,
      job.updatedAt,
      job.jobStatus === "submitting" ? 1 : 0,
      previousAttemptFailed ? 1 : 0,
      job.providerAssetId,
      job.mediaId,
      job.storageKey,
      job.byteSize,
      job.archiveEtag,
    )
    .run();
  if (!wroteRow(claim)) {
    return apiError(
      "MUX_JOB_BUSY",
      "This processing job is already being submitted or processed.",
      409,
    );
  }

  try {
    const asset = await mux.createAsset(
      await signedAssetSourceUrl(job.assetId, "https://tngo.tv"),
      muxProcessingPassthrough(target(submissionAttempt)),
      job.assetId,
    );
    if (asset.passthrough !== muxProcessingPassthrough(target(submissionAttempt)))
      throw new Error("MUX_PROVIDER_IDENTITY_MISMATCH");
    const attached = await db
      .prepare(
        `UPDATE media_assets SET provider_asset_id = ?, video_provider = 'mux', updated_at = ?
        WHERE id = ? AND organization_id = ?
          AND EXISTS (SELECT 1 FROM media_processing_jobs j WHERE j.id = ? AND j.organization_id = ?
            AND j.provider = 'mux' AND j.status = 'submitting' AND j.attempts = ? AND j.updated_at = ?)`,
      )
      .bind(
        asset.id,
        new Date().toISOString(),
        job.assetId,
        auth.organizationId,
        jobId,
        auth.organizationId,
        submissionAttempt,
        claimedAt,
      )
      .run();
    if (!wroteRow(attached)) throw new Error("MUX_STATE_CONFLICT");
    return await record(asset, submissionAttempt, "media.mux.submitted");
  } catch (reason) {
    if (reason instanceof Error && reason.message === "MUX_STATE_CONFLICT") {
      return apiError(
        "MUX_STATE_CONFLICT",
        "This processing attempt changed. Refresh before retrying.",
        409,
      );
    }
    // The job stays 'submitting': a timeout may have created the asset. The next submit finds it
    // by passthrough, and only a submission stale for 15 minutes with no asset is retried.
    if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
      logError("studio.media-processing.submit", reason, failureContext);
    return apiError(
      "MUX_SUBMISSION_UNCONFIRMED",
      "Mux did not confirm the submission. The master remains safe in R2; check again to find or retry this attempt.",
      503,
    );
  }
}
