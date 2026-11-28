import { logError } from "./log";
import {
  getDirectStreamUploadProgress,
  getStreamVideo,
  streamVideoPlaybackPolicyValid,
  validStreamUid,
} from "./cloudflare-stream";
import { persistStreamVideoState } from "./stream-state";

export const RECOVERY_BATCH_SIZE = 5;
export const RECOVERY_INTERVAL_MS = 5 * 60_000;
const MAX_FAILURES = 6;
const iso = (time: number) => new Date(time).toISOString();

type RecoveryJob = {
  jobId: string;
  assetId: string;
  mediaId: string;
  providerAssetId: string;
  providerAttempt: number;
  uploadUrl: string | null;
  uploadLength: number | null;
  byteSize: number;
  directStatus: string | null;
  consecutiveFailures: number;
};

// Only already-submitted jobs with retained ownership and publication boundaries.
// Unsubmitted jobs and unresolved provider allocations require operator review.
const eligibleJobs = `
  SELECT job.id AS jobId, asset.id AS assetId, media.id AS mediaId,
         asset.provider_asset_id AS providerAssetId, job.attempts AS providerAttempt,
         direct.upload_url AS uploadUrl, direct.upload_length AS uploadLength,
         upload.byte_size AS byteSize, direct.status AS directStatus,
         COALESCE(recovery.consecutive_failures, 0) AS consecutiveFailures
  FROM media_processing_jobs job
  JOIN media_assets asset ON asset.id = job.asset_id AND asset.organization_id = job.organization_id
  JOIN official_channel_media media ON media.archive_asset_id = asset.id AND media.organization_id = asset.organization_id
  JOIN media_uploads upload ON upload.asset_id = asset.id AND upload.organization_id = asset.organization_id
    AND upload.target_media_id = media.id AND upload.channel_id = media.channel_id
  LEFT JOIN stream_direct_uploads direct ON direct.upload_id = upload.id
    AND direct.organization_id = upload.organization_id AND direct.channel_id = upload.channel_id
    AND direct.asset_id = asset.id AND direct.media_id = media.id
    AND direct.provider = 'cloudflare_stream' AND direct.provider_asset_id = asset.provider_asset_id
  LEFT JOIN media_recovery_checks recovery ON recovery.job_id = job.id
    AND recovery.provider_asset_id = asset.provider_asset_id AND recovery.provider_attempt = job.attempts
  WHERE job.organization_id = 'org_tngo' AND job.job_type = 'adaptive_package'
    AND job.provider = 'cloudflare_stream' AND job.status = 'processing'
    AND asset.video_provider = 'cloudflare_stream' AND asset.provider_asset_id IS NOT NULL
    AND asset.status = 'processing' AND media.media_kind = 'video'
    AND ((media.inclusion_status = 'included_private' AND media.release_status = 'draft_only')
      OR (media.inclusion_status = 'included_public' AND media.release_status = 'public_preview'))
    AND media.automatic_publish = 0 AND media.automatic_syndication = 0
    AND ((asset.archive_provider = 'r2_owned' AND upload.status = 'archive_validated'
      AND upload.archive_verification_status = 'verified' AND upload.archive_verified_at IS NOT NULL)
      OR (asset.archive_provider = 'cloudflare_stream' AND asset.kind = 'stream_source'
        AND asset.stream_access_policy = 'signed_required'
        AND upload.provider_upload_id = 'stream-tus:' || asset.provider_asset_id
        AND upload.status IN ('initiated', 'uploading', 'processing')
        AND direct.status IN ('provisioned', 'transferring', 'processing')))
    AND job.updated_at <= ?
    AND (recovery.job_id IS NULL OR (recovery.outcome <> 'attention' AND recovery.next_check_at <= ?))
  ORDER BY COALESCE(recovery.checked_at, job.updated_at), job.id LIMIT ${RECOVERY_BATCH_SIZE}
`;

export type RecoveryResult = {
  checked: number;
  ready: number;
  processing: number;
  deferred: number;
  attention: number;
  busy: boolean;
};

export async function recoverMediaJobs(
  db: D1Database,
  actor: string,
  clock = Date.now,
): Promise<RecoveryResult> {
  const started = clock();
  const token = crypto.randomUUID();
  const claim = await db
    .prepare(
      `
    INSERT INTO media_recovery_runs (organization_id, lease_token, lease_until, started_at)
    VALUES ('org_tngo', ?, ?, ?)
    ON CONFLICT(organization_id) DO UPDATE SET lease_token = excluded.lease_token,
      lease_until = excluded.lease_until, started_at = excluded.started_at
    WHERE media_recovery_runs.lease_until <= ?
  `,
    )
    .bind(token, iso(started + 5 * 60_000), iso(started), iso(started))
    .run();
  const result: RecoveryResult = {
    checked: 0,
    ready: 0,
    processing: 0,
    deferred: 0,
    attention: 0,
    busy: Number(claim.meta.changes) !== 1,
  };
  if (result.busy) return result;

  try {
    const rows = await db
      .prepare(eligibleJobs)
      .bind(iso(started - RECOVERY_INTERVAL_MS), iso(started))
      .all<RecoveryJob>();
    for (const job of rows.results) {
      if (clock() - started > 3 * 60_000) break;
      let outcome = "processing";
      let errorCode: string | null = null;
      let failures = 0;
      try {
        if (!validStreamUid(job.providerAssetId)) throw new Error("RECOVERY_IDENTITY_MISMATCH");
        if (job.directStatus === "provisioned" || job.directStatus === "transferring") {
          const progress = await getDirectStreamUploadProgress(job.uploadUrl ?? "");
          if (
            progress.length !== Number(job.byteSize) ||
            progress.length !== Number(job.uploadLength) ||
            progress.offset !== progress.length
          ) {
            // A browser upload still needs its source bytes. Recovery cannot supply them.
            throw new Error("RECOVERY_TRANSFER_INCOMPLETE");
          }
        }
        const video = await getStreamVideo(job.providerAssetId);
        const expectedName =
          Number(job.providerAttempt) <= 1
            ? `tngo:${job.assetId}`
            : `tngo:${job.assetId}:attempt:${job.providerAttempt}`;
        if (
          video.uid !== job.providerAssetId ||
          video.creator !== "tngo-org_tngo" ||
          video.meta?.tngoAssetId !== job.assetId ||
          Number(video.meta?.tngoAttempt) !== Number(job.providerAttempt) ||
          video.meta?.name !== expectedName
        ) {
          throw new Error("RECOVERY_IDENTITY_MISMATCH");
        }
        if (!streamVideoPlaybackPolicyValid(video))
          throw new Error("RECOVERY_PLAYBACK_POLICY_INVALID");
        const state = await persistStreamVideoState(
          db,
          {
            jobId: job.jobId,
            assetId: job.assetId,
            mediaId: job.mediaId,
            organizationId: "org_tngo",
            previousProviderAssetId: job.providerAssetId,
            expectedAttempt: Number(job.providerAttempt),
          },
          video,
          actor,
          token,
          "media.stream.reconciled",
        );
        outcome = state.ready ? "ready" : state.failed ? "attention" : "processing";
        errorCode = state.failed ? "RECOVERY_PROVIDER_ERROR" : null;
      } catch (reason) {
        // Persist only classified codes in recovery records.
        const known = new Set([
          "RECOVERY_IDENTITY_MISMATCH",
          "RECOVERY_PLAYBACK_POLICY_INVALID",
          "RECOVERY_TRANSFER_INCOMPLETE",
          "STREAM_STATE_CONFLICT",
        ]);
        const code = reason instanceof Error ? reason.message : "";
        errorCode = known.has(code) ? code : "RECOVERY_STATUS_UNAVAILABLE";
        if (
          code !== "RECOVERY_TRANSFER_INCOMPLETE" &&
          code !== "STREAM_STATE_CONFLICT" &&
          !(
            reason instanceof Error &&
            (reason.name === "AbortError" || reason.name === "SyntaxError")
          )
        ) {
          const context = { requestId: crypto.randomUUID(), jobId: job.jobId };
          logError("studio.media.recover", reason, context);
        }

        failures = Number(job.consecutiveFailures) + 1;
        outcome =
          failures >= MAX_FAILURES ||
          code === "RECOVERY_IDENTITY_MISMATCH" ||
          code === "RECOVERY_PLAYBACK_POLICY_INVALID"
            ? "attention"
            : "deferred";
      }
      const checkedAt = clock();
      const delay =
        outcome === "deferred"
          ? Math.min(60 * 60_000, RECOVERY_INTERVAL_MS * 2 ** (failures - 1))
          : RECOVERY_INTERVAL_MS;
      await db
        .prepare(
          `
        INSERT INTO media_recovery_checks
          (job_id, provider_asset_id, provider_attempt, consecutive_failures, outcome, error_code, checked_at, next_check_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM media_recovery_runs WHERE organization_id = 'org_tngo' AND lease_token = ? AND lease_until > ?)
        ON CONFLICT(job_id) DO UPDATE SET provider_asset_id = excluded.provider_asset_id,
          provider_attempt = excluded.provider_attempt, consecutive_failures = excluded.consecutive_failures,
          outcome = excluded.outcome, error_code = excluded.error_code,
          checked_at = excluded.checked_at, next_check_at = excluded.next_check_at
      `,
        )
        .bind(
          job.jobId,
          job.providerAssetId,
          Number(job.providerAttempt),
          failures,
          outcome,
          errorCode,
          iso(checkedAt),
          iso(checkedAt + delay),
          token,
          iso(checkedAt),
        )
        .run();
      result.checked++;
      if (outcome === "ready") result.ready++;
      else if (outcome === "attention") result.attention++;
      else if (outcome === "deferred") result.deferred++;
      else result.processing++;
    }
    await db
      .prepare(
        `UPDATE media_recovery_runs SET lease_token = NULL, lease_until = ?, completed_at = ?, result_json = ?
      WHERE organization_id = 'org_tngo' AND lease_token = ?`,
      )
      .bind(iso(clock()), iso(clock()), JSON.stringify(result), token)
      .run();
    return result;
  } catch {
    // Do not advertise a successful heartbeat when the database or whole pass failed.
    await db
      .prepare(
        `UPDATE media_recovery_runs SET lease_token = NULL, lease_until = ?
      WHERE organization_id = 'org_tngo' AND lease_token = ?`,
      )
      .bind(iso(clock()), token)
      .run();
    throw new Error("MEDIA_RECOVERY_PASS_FAILED");
  }
}

export async function mediaRecoveryHealth(db: D1Database, now = Date.now()) {
  const [jobs, run, checks] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS total,
      COALESCE(SUM(status = 'processing'), 0) AS processing,
      COALESCE(SUM(status = 'processing' AND created_at < ?), 0) AS stalled,
      COALESCE(SUM(status IN ('failed', 'provider_error')), 0) AS failed,
      COALESCE(SUM(status = 'submitting' AND updated_at < ?), 0) AS uncertainSubmissions
      FROM media_processing_jobs WHERE organization_id = 'org_tngo' AND job_type = 'adaptive_package'`,
      )
      .bind(iso(now - 30 * 60_000), iso(now - 15 * 60_000))
      .first(),
    db
      .prepare(
        `SELECT started_at AS startedAt, completed_at AS completedAt, lease_until AS leaseUntil,
      CASE WHEN lease_token IS NOT NULL AND lease_until > ? THEN 1 ELSE 0 END AS running
      FROM media_recovery_runs WHERE organization_id = 'org_tngo'`,
      )
      .bind(iso(now))
      .first<{
        startedAt: string;
        completedAt: string | null;
        leaseUntil: string;
        running: number;
      }>(),
    db
      .prepare(
        `SELECT check_row.job_id AS jobId, check_row.outcome, check_row.error_code AS errorCode,
      check_row.consecutive_failures AS consecutiveFailures, check_row.checked_at AS checkedAt,
      check_row.next_check_at AS nextCheckAt
      FROM media_recovery_checks check_row JOIN media_processing_jobs job ON job.id = check_row.job_id
      JOIN media_assets asset ON asset.id = job.asset_id AND asset.organization_id = job.organization_id
      WHERE job.organization_id = 'org_tngo' AND job.status <> 'ready'
        AND check_row.provider_asset_id = asset.provider_asset_id AND check_row.provider_attempt = job.attempts
        AND check_row.outcome IN ('attention', 'deferred')
      ORDER BY check_row.checked_at DESC LIMIT 50`,
      )
      .all(),
  ]);
  return {
    jobs,
    recovery: {
      ...run,
      heartbeat: !run?.completedAt
        ? "never_run"
        : Date.parse(run.completedAt) < now - 15 * 60_000
          ? "stale"
          : "recent",
    },
    checks: checks.results,
  };
}
