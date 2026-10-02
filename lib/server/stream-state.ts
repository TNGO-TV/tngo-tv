import {
  streamVideoPlaybackPolicyValid,
  streamVideoReady,
  type StreamVideo,
} from "./cloudflare-stream";

export type AttachedStreamJob = {
  jobId: string;
  assetId: string;
  mediaId: string;
  organizationId: string;
  previousProviderAssetId?: string | null;
  expectedAttempt?: number;
};

export function describeStreamState(video: StreamVideo) {
  const ready = streamVideoReady(video) && streamVideoPlaybackPolicyValid(video);
  const failed = video.status?.state === "error";
  const jobStatus = ready ? "ready" : failed ? "provider_error" : "processing";
  const assetStatus = ready ? "ready" : failed ? "processing_failed" : "processing";
  const playbackStatus = ready
    ? "stream_ready"
    : failed
      ? "stream_error"
      : "stream_processing";
  const rawErrorCode = failed
    ? String(video.status?.errorReasonCode ?? "STREAM_PROVIDER_ERROR")
    : "";
  const errorCode = failed
    ? rawErrorCode.replace(/[^A-Z0-9_:-]/gi, "_").slice(0, 80) || "STREAM_PROVIDER_ERROR"
    : null;
  return { ready, failed, jobStatus, assetStatus, playbackStatus, errorCode };
}

export async function persistStreamVideoState(
  db: D1Database,
  target: AttachedStreamJob,
  video: StreamVideo,
  actor: string,
  eventRequestId: string,
  action: "media.stream.submitted" | "media.stream.reconciled" | "media.stream.webhook",
) {
  const state = describeStreamState(video);
  const now = new Date().toISOString();
  const actionKey = action.split(".").at(-1) ?? "event";

  // Recovery must never apply an old provider response to a replacement attempt.
  // This predicate is evaluated inside every statement of the atomic D1 batch.
  const recoveryGuard = target.expectedAttempt === undefined ? "1" : `EXISTS (
    SELECT 1 FROM media_processing_jobs recovery_job
    JOIN media_assets recovery_asset
      ON recovery_asset.id = recovery_job.asset_id
     AND recovery_asset.organization_id = recovery_job.organization_id
    WHERE recovery_job.id = ? AND recovery_job.organization_id = ?
      AND recovery_job.attempts = ? AND recovery_asset.provider_asset_id = ?
      AND recovery_asset.status <> 'upload_aborted'
      AND recovery_job.status IN ('processing', 'provider_error', 'failed', 'ready')
      AND NOT EXISTS (
        SELECT 1 FROM stream_direct_uploads recovery_direct
        WHERE recovery_direct.asset_id = recovery_asset.id
          AND recovery_direct.organization_id = recovery_asset.organization_id
          AND recovery_direct.status NOT IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error')
      )
      AND EXISTS (
        SELECT 1 FROM media_uploads recovery_upload
        JOIN official_channel_media recovery_media
          ON recovery_media.id = recovery_upload.target_media_id
         AND recovery_media.organization_id = recovery_upload.organization_id
         AND recovery_media.channel_id = recovery_upload.channel_id
         AND recovery_media.archive_asset_id = recovery_asset.id
         AND recovery_media.automatic_publish = 0 AND recovery_media.automatic_syndication = 0
         AND ((recovery_media.inclusion_status = 'included_private' AND recovery_media.release_status = 'draft_only')
           OR (recovery_media.inclusion_status = 'included_public' AND recovery_media.release_status = 'public_preview'))
        WHERE recovery_upload.asset_id = recovery_asset.id
          AND recovery_upload.organization_id = recovery_asset.organization_id
          AND recovery_upload.target_media_id = ?
          AND ((recovery_asset.archive_provider = 'r2_owned'
              AND recovery_upload.status = 'archive_validated'
              AND recovery_upload.archive_verification_status = 'verified'
              AND recovery_upload.archive_verified_at IS NOT NULL)
            OR (recovery_asset.archive_provider = 'cloudflare_stream'
              AND recovery_upload.provider_upload_id = 'stream-tus:' || recovery_asset.provider_asset_id
              AND recovery_upload.status IN ('initiated', 'uploading', 'processing', 'complete', 'processing_failed')))
      )
  )`;
  const recoveryBindings = target.expectedAttempt === undefined ? [] : [
    target.jobId, target.organizationId, target.expectedAttempt, video.uid, target.mediaId,
  ];

  const width = video.input?.width;
  const height = video.input?.height;
  const duration = video.duration;
  const trustedMetadata = state.ready
    && typeof width === "number" && Number.isSafeInteger(width) && width > 0
    && typeof height === "number" && Number.isSafeInteger(height) && height > 0
    && typeof duration === "number" && Number.isFinite(duration) && duration > 0
    && Number.isSafeInteger(Math.ceil(duration * 1000));

  const results = await db.batch([
    db
      .prepare(`
        UPDATE media_assets
        SET video_provider = 'cloudflare_stream',
            provider_asset_id = CASE WHEN status = 'ready' THEN provider_asset_id ELSE ? END,
            stream_access_policy = CASE
              WHEN ? = 'stream_ready' THEN 'signed_required'
              ELSE stream_access_policy END,
            status = CASE
              WHEN status = 'ready' THEN status
              WHEN status = 'processing_failed'
               AND provider_asset_id = ? AND ? = 'processing'
                THEN status
              ELSE ? END,
            updated_at = ?
        WHERE id = ? AND organization_id = ?
          AND status <> 'upload_aborted'
          AND (provider_asset_id IS NULL OR provider_asset_id = ? OR provider_asset_id = ?)
          AND (${recoveryGuard})
      `)
      .bind(
        video.uid,
        state.playbackStatus,
        video.uid,
        state.assetStatus,
        state.assetStatus,
        now,
        target.assetId,
        target.organizationId,
        video.uid,
        target.previousProviderAssetId ?? video.uid,
        ...recoveryBindings,
      ),
    db
      .prepare(`
        UPDATE media_processing_jobs
        SET provider = 'cloudflare_stream',
            status = CASE
              WHEN status = 'ready' THEN status
              WHEN status = 'provider_error' AND ? = 'processing'
               AND EXISTS (
                 SELECT 1 FROM media_assets current_asset
                 WHERE current_asset.id = ? AND current_asset.organization_id = ?
                   AND current_asset.status = 'processing_failed'
                   AND current_asset.provider_asset_id = ?
               )
                THEN status
              ELSE ? END,
            last_error_code = CASE
              WHEN status = 'ready' THEN last_error_code
              WHEN status = 'provider_error' AND ? = 'processing'
               AND EXISTS (
                 SELECT 1 FROM media_assets current_asset
                 WHERE current_asset.id = ? AND current_asset.organization_id = ?
                   AND current_asset.status = 'processing_failed'
                   AND current_asset.provider_asset_id = ?
               )
                THEN last_error_code
              ELSE ? END,
            updated_at = ?
        WHERE id = ? AND organization_id = ?
          AND status IN ('submitting', 'processing', 'provider_error', 'failed', 'ready')
          AND EXISTS (
            SELECT 1 FROM media_assets ma
            WHERE ma.id = ? AND ma.organization_id = ?
              AND ma.status <> 'upload_aborted'
              AND (ma.status = 'ready' OR ma.provider_asset_id = ?)
          )
          AND (${recoveryGuard})
      `)
      .bind(
        state.jobStatus,
        target.assetId,
        target.organizationId,
        video.uid,
        state.jobStatus,
        state.jobStatus,
        target.assetId,
        target.organizationId,
        video.uid,
        state.errorCode,
        now,
        target.jobId,
        target.organizationId,
        target.assetId,
        target.organizationId,
        video.uid,
        ...recoveryBindings,
      ),
    db
      .prepare(`
        INSERT INTO official_channel_media_playback
          (media_id, playback_status, preview_path, source_kind, version, created_at, updated_at)
        SELECT ?, ?, NULL, 'cloudflare_stream', 1, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM media_assets ma
          WHERE ma.id = ? AND ma.organization_id = ?
            AND ma.status <> 'upload_aborted'
            AND (ma.status = 'ready' OR ma.provider_asset_id = ?)
        )
          AND (${recoveryGuard})
        ON CONFLICT(media_id) DO UPDATE SET
          playback_status = CASE
            WHEN excluded.playback_status <> 'stream_ready'
             AND official_channel_media_playback.playback_status = 'stream_ready'
              THEN official_channel_media_playback.playback_status
            WHEN excluded.playback_status = 'stream_processing'
             AND official_channel_media_playback.playback_status = 'stream_error'
             AND EXISTS (
               SELECT 1 FROM media_assets current_asset
               WHERE current_asset.id = ? AND current_asset.organization_id = ?
                 AND current_asset.status = 'processing_failed'
                 AND current_asset.provider_asset_id = ?
             )
              THEN official_channel_media_playback.playback_status
            ELSE excluded.playback_status END,
          preview_path = CASE
            WHEN excluded.playback_status <> 'stream_ready'
             AND official_channel_media_playback.playback_status = 'stream_ready'
              THEN official_channel_media_playback.preview_path
            ELSE NULL END,
          source_kind = CASE
            WHEN excluded.playback_status <> 'stream_ready'
             AND official_channel_media_playback.playback_status = 'stream_ready'
              THEN official_channel_media_playback.source_kind
            ELSE 'cloudflare_stream' END,
          version = official_channel_media_playback.version + 1,
          updated_at = excluded.updated_at
      `)
      .bind(
        target.mediaId,
        state.playbackStatus,
        now,
        now,
        target.assetId,
        target.organizationId,
        video.uid,
        ...recoveryBindings,
        target.assetId,
        target.organizationId,
        video.uid,
      ),
    db
      .prepare(`
        UPDATE stream_direct_uploads
        SET status = CASE
              WHEN status = 'ready' THEN status
              WHEN status = 'provider_error' AND ? = 'processing' THEN status
              WHEN ? = 'ready' THEN 'ready'
              WHEN ? = 'provider_error' THEN 'provider_error'
              ELSE 'processing' END,
            transferred_at = COALESCE(transferred_at, ?),
            failure_code = CASE
              WHEN ? = 'provider_error' THEN ?
              WHEN ? = 'ready' THEN NULL
              ELSE failure_code END,
            updated_at = ?, version = version + 1
        WHERE asset_id = ? AND organization_id = ?
          AND provider = 'cloudflare_stream' AND provider_asset_id = ?
          AND status <> 'expired'
          AND (${recoveryGuard})
      `)
      .bind(
        state.jobStatus,
        state.jobStatus,
        state.jobStatus,
        now,
        state.jobStatus,
        state.errorCode,
        state.jobStatus,
        now,
        target.assetId,
        target.organizationId,
        video.uid,
        ...recoveryBindings,
      ),
    db
      .prepare(`
        UPDATE media_uploads
        SET status = CASE
              WHEN status = 'complete' THEN status
              WHEN status = 'processing_failed' AND ? = 'processing' THEN status
              WHEN ? = 'ready' THEN 'complete'
              WHEN ? = 'provider_error' THEN 'processing_failed'
              ELSE 'processing' END,
            uploaded_bytes = byte_size,
            completed_at = COALESCE(completed_at, ?),
            failure_code = CASE
              WHEN ? = 'provider_error' THEN ?
              WHEN ? = 'ready' THEN NULL
              ELSE failure_code END,
            updated_at = ?, version = version + 1
        WHERE asset_id = ? AND organization_id = ?
          AND status NOT IN ('aborting', 'aborted')
          AND EXISTS (
            SELECT 1 FROM stream_direct_uploads direct
            WHERE direct.upload_id = media_uploads.id
              AND direct.organization_id = media_uploads.organization_id
              AND direct.provider_asset_id = ?
          )
          AND (${recoveryGuard})
      `)
      .bind(
        state.jobStatus,
        state.jobStatus,
        state.jobStatus,
        now,
        state.jobStatus,
        state.errorCode,
        state.jobStatus,
        now,
        target.assetId,
        target.organizationId,
        video.uid,
        ...recoveryBindings,
      ),
    ...(trustedMetadata ? [db.prepare(`
      INSERT INTO media_asset_video_metadata
        (asset_id, organization_id, provider_asset_id, width, height, duration_ms, verified_at)
      SELECT ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM media_assets asset
        WHERE asset.id=? AND asset.organization_id=? AND asset.provider_asset_id=?
          AND asset.status='ready' AND asset.video_provider='cloudflare_stream'
          AND asset.stream_access_policy='signed_required')
        AND (${recoveryGuard})
      ON CONFLICT(asset_id) DO UPDATE SET
        organization_id=excluded.organization_id, provider_asset_id=excluded.provider_asset_id,
        width=excluded.width, height=excluded.height, duration_ms=excluded.duration_ms,
        verified_at=excluded.verified_at
    `).bind(target.assetId, target.organizationId, video.uid, width!, height!, Math.ceil(duration! * 1000), now,
      target.assetId, target.organizationId, video.uid, ...recoveryBindings)] : []),
  ]);

  if (target.expectedAttempt !== undefined && Number(results[0]?.meta.changes ?? 0) !== 1) {
    throw new Error("STREAM_STATE_CONFLICT");
  }

  if (Number(results[0]?.meta.changes ?? 0) !== 1) {
    const current = await db
      .prepare(`
        SELECT status, provider_asset_id AS providerAssetId
        FROM media_assets
        WHERE id = ? AND organization_id = ?
        LIMIT 1
      `)
      .bind(target.assetId, target.organizationId)
      .first<{ status: string; providerAssetId: string | null }>();
    if (current?.status !== "ready") throw new Error("STREAM_STATE_CONFLICT");
  }

  const effectiveRow = await db
    .prepare(`
      SELECT ma.status AS assetStatus, mpj.status AS jobStatus,
             mpj.last_error_code AS errorCode,
             playback.playback_status AS playbackStatus
      FROM media_assets ma
      JOIN media_processing_jobs mpj
        ON mpj.asset_id = ma.id AND mpj.organization_id = ma.organization_id
       AND mpj.id = ?
      LEFT JOIN official_channel_media_playback playback
        ON playback.media_id = ?
      WHERE ma.id = ? AND ma.organization_id = ?
      LIMIT 1
    `)
    .bind(target.jobId, target.mediaId, target.assetId, target.organizationId)
    .first<{
      assetStatus: string;
      jobStatus: string;
      errorCode: string | null;
      playbackStatus: string | null;
    }>();
  if (!effectiveRow) {
    throw new Error("STREAM_STATE_CONFLICT");
  }

  const effective = {
    ...state,
    ready: effectiveRow.jobStatus === "ready",
    failed: effectiveRow.jobStatus === "provider_error" || effectiveRow.jobStatus === "failed",
    jobStatus: effectiveRow.jobStatus,
    assetStatus: effectiveRow.assetStatus,
    playbackStatus: effectiveRow.playbackStatus ?? state.playbackStatus,
    errorCode: effectiveRow.errorCode,
  };
  const auditId = `audit_${target.jobId}_${video.uid}_${actionKey}_${effective.jobStatus}`;
  await db
    .prepare(`
      INSERT OR IGNORE INTO audit_events
        (id, organization_id, actor_email, action, entity_type, entity_id,
         request_id, payload_json, created_at)
      VALUES (?, ?, ?, ?, 'media_processing_job', ?, ?, ?, ?)
    `)
    .bind(
      auditId,
      target.organizationId,
      actor,
      action,
      target.jobId,
      eventRequestId,
      JSON.stringify({
        assetId: target.assetId,
        mediaId: target.mediaId,
        provider: "cloudflare_stream",
        providerAssetId: video.uid,
        status: effective.jobStatus,
        ready: effective.ready,
        failed: effective.failed,
        errorCode: effective.errorCode,
        attemptedStatus: state.jobStatus,
      }),
      now,
    )
    .run();

  return effective;
}
