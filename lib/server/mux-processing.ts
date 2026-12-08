import { createMuxApi, muxCredentials, MUX_ID, type MuxAsset } from "./mux-api";

/**
 * Studio processing on Mux: a verified R2 master is ingested by Mux from a short-lived signed
 * source URL. Each submission attempt is bound to the asset by `passthrough`, and every state
 * change below is decided from Mux's own asset record, never from a caller.
 */
export type MuxProcessingTarget = {
  jobId: string;
  assetId: string;
  mediaId: string;
  organizationId: string;
  attempt: number;
};

export type MuxProcessingState = {
  jobStatus: "processing" | "ready" | "provider_error";
  assetStatus: "processing" | "ready" | "processing_failed";
  playbackStatus: "stream_processing" | "stream_ready" | "stream_error";
  errorCode: string | null;
  ready: { playbackId: string; width: number; height: number; durationMs: number } | null;
};

export const muxProcessingPassthrough = (
  target: Pick<MuxProcessingTarget, "assetId" | "attempt">,
) => JSON.stringify({ tngoAssetId: target.assetId, attempt: target.attempt });

export function muxProcessingApi() {
  return createMuxApi(muxCredentials());
}

/** Reads Mux's asset into TNGO's processing state, refusing anything not bound to this attempt. */
export function describeMuxAsset(asset: MuxAsset, target: MuxProcessingTarget): MuxProcessingState {
  if (!MUX_ID.test(asset.id) || asset.passthrough !== muxProcessingPassthrough(target))
    throw new Error("MUX_PROVIDER_IDENTITY_MISMATCH");
  if (asset.playback_ids?.some((item) => item.policy !== "signed"))
    throw new Error("MUX_SIGNED_PLAYBACK_REQUIRED");
  if (asset.status === "errored")
    return {
      jobStatus: "provider_error",
      assetStatus: "processing_failed",
      playbackStatus: "stream_error",
      errorCode: muxErrorCode(asset),
      ready: null,
    };
  if (asset.status !== "ready")
    return {
      jobStatus: "processing",
      assetStatus: "processing",
      playbackStatus: "stream_processing",
      errorCode: null,
      ready: null,
    };
  const playback = asset.playback_ids?.find(
    (item) => item.policy === "signed" && MUX_ID.test(item.id),
  );
  const video = asset.tracks?.find((track) => track.type === "video");
  const width = Number(video?.max_width),
    height = Number(video?.max_height),
    duration = Number(asset.duration);
  if (
    !playback ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > 14_400
  )
    throw new Error("MUX_READY_ASSET_INCOMPLETE");
  return {
    jobStatus: "ready",
    assetStatus: "ready",
    playbackStatus: "stream_ready",
    errorCode: null,
    ready: { playbackId: playback.id, width, height, durationMs: Math.round(duration * 1000) },
  };
}

function muxErrorCode(asset: MuxAsset) {
  const type = (asset.errors?.type ?? "").toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  return `MUX_${type || "PROCESSING_FAILED"}`.slice(0, 80);
}

/**
 * Applies one Mux asset reading to the job, asset, playback and (once ready) the signed playback
 * id and verified measurements, in one D1 batch. Every statement re-checks that the job is still
 * on this attempt and the asset still points at this Mux asset, so a stale reading cannot land on
 * a newer attempt. A ready film never moves back to processing.
 */
export async function persistMuxProcessingState(
  db: D1Database,
  target: MuxProcessingTarget,
  muxAssetId: string,
  state: MuxProcessingState,
  actor: string,
  requestId: string,
  action: "media.mux.submitted" | "media.mux.reconciled" | "media.mux.webhook",
) {
  const now = new Date().toISOString();
  const guard = `EXISTS (
    SELECT 1 FROM media_processing_jobs guard_job
    JOIN media_assets guard_asset ON guard_asset.id = guard_job.asset_id
     AND guard_asset.organization_id = guard_job.organization_id
    WHERE guard_job.id = ? AND guard_job.organization_id = ? AND guard_job.provider = 'mux'
      AND guard_job.attempts = ? AND guard_asset.id = ? AND guard_asset.provider_asset_id = ?
      AND guard_asset.status <> 'upload_aborted')`;
  const guardBindings = [
    target.jobId,
    target.organizationId,
    target.attempt,
    target.assetId,
    muxAssetId,
  ];
  const statements = [
    db
      .prepare(
        `UPDATE media_assets
        SET video_provider = 'mux',
            stream_access_policy = CASE WHEN ? = 'ready' THEN 'signed_required' ELSE stream_access_policy END,
            status = CASE WHEN status = 'ready' THEN status ELSE ? END,
            updated_at = ?
        WHERE id = ? AND organization_id = ? AND ${guard}`,
      )
      .bind(
        state.assetStatus,
        state.assetStatus,
        now,
        target.assetId,
        target.organizationId,
        ...guardBindings,
      ),
    db
      .prepare(
        `UPDATE media_processing_jobs
        SET status = CASE WHEN status = 'ready' THEN status ELSE ? END,
            last_error_code = CASE WHEN status = 'ready' THEN last_error_code ELSE ? END,
            updated_at = ?
        WHERE id = ? AND organization_id = ?
          AND status IN ('submitting', 'processing', 'provider_error', 'ready') AND ${guard}`,
      )
      .bind(
        state.jobStatus,
        state.errorCode,
        now,
        target.jobId,
        target.organizationId,
        ...guardBindings,
      ),
    db
      .prepare(
        `INSERT INTO official_channel_media_playback
          (media_id, playback_status, preview_path, source_kind, version, created_at, updated_at)
        SELECT ?, ?, NULL, 'mux', 1, ?, ? WHERE ${guard}
        ON CONFLICT(media_id) DO UPDATE SET
          playback_status = CASE
            WHEN official_channel_media_playback.playback_status = 'stream_ready'
             AND official_channel_media_playback.source_kind = 'mux'
              THEN official_channel_media_playback.playback_status
            ELSE excluded.playback_status END,
          preview_path = NULL,
          source_kind = 'mux',
          version = official_channel_media_playback.version + 1,
          updated_at = excluded.updated_at`,
      )
      .bind(target.mediaId, state.playbackStatus, now, now, ...guardBindings),
  ];
  if (state.ready)
    statements.push(
      db
        .prepare(
          `INSERT INTO media_asset_mux_playback
            (asset_id, organization_id, mux_asset_id, playback_id, playback_policy, status,
             duration_ms, aspect_ratio, created_at, updated_at)
          SELECT ?, ?, ?, ?, 'signed', 'ready', ?, ?, ?, ? WHERE ${guard}
          ON CONFLICT(asset_id) DO UPDATE SET mux_asset_id = excluded.mux_asset_id,
            playback_id = excluded.playback_id, playback_policy = 'signed', status = 'ready',
            duration_ms = excluded.duration_ms, aspect_ratio = excluded.aspect_ratio,
            updated_at = excluded.updated_at`,
        )
        .bind(
          target.assetId,
          target.organizationId,
          muxAssetId,
          state.ready.playbackId,
          state.ready.durationMs,
          `${state.ready.width}:${state.ready.height}`,
          now,
          now,
          ...guardBindings,
        ),
      db
        .prepare(
          `INSERT INTO media_asset_video_metadata
            (asset_id, organization_id, provider_asset_id, width, height, duration_ms, verified_at)
          SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${guard}
          ON CONFLICT(asset_id) DO UPDATE SET provider_asset_id = excluded.provider_asset_id,
            width = excluded.width, height = excluded.height, duration_ms = excluded.duration_ms,
            verified_at = excluded.verified_at`,
        )
        .bind(
          target.assetId,
          target.organizationId,
          muxAssetId,
          state.ready.width,
          state.ready.height,
          state.ready.durationMs,
          now,
          ...guardBindings,
        ),
    );
  const results = await db.batch(statements);
  // D1 counts rows written by triggers, so a single upsert can report more than 1.
  if (Number(results[1].meta.changes ?? 0) < 1) throw new Error("MUX_STATE_CONFLICT");
  const effective = await db
    .prepare(
      "SELECT status, last_error_code AS errorCode FROM media_processing_jobs WHERE id = ? AND organization_id = ?",
    )
    .bind(target.jobId, target.organizationId)
    .first<{ status: MuxProcessingState["jobStatus"]; errorCode: string | null }>();
  const jobStatus = effective?.status ?? state.jobStatus;
  await db
    .prepare(
      `INSERT OR IGNORE INTO audit_events
        (id, organization_id, actor_email, action, entity_type, entity_id, request_id, payload_json, created_at)
      VALUES (?, ?, ?, ?, 'media_processing_job', ?, ?, ?, ?)`,
    )
    .bind(
      `audit_${target.jobId}_${muxAssetId}_${action.split(".").at(-1)}_${jobStatus}`,
      target.organizationId,
      actor,
      action,
      target.jobId,
      requestId,
      JSON.stringify({
        assetId: target.assetId,
        mediaId: target.mediaId,
        provider: "mux",
        providerAssetId: muxAssetId,
        attempt: target.attempt,
        status: jobStatus,
        errorCode: effective?.errorCode ?? state.errorCode,
      }),
      now,
    )
    .run();
  return { ...state, jobStatus };
}

/**
 * Refreshes the Studio processing job whose asset points at this Mux asset, if any. Used by the
 * Mux webhook and by recovery; the asset is always re-read from Mux.
 */
export async function refreshMuxProcessingForAsset(
  db: D1Database,
  muxAssetId: string,
  api: Pick<ReturnType<typeof createMuxApi>, "getAsset">,
  actor: string,
  requestId: string,
  action: "media.mux.webhook" | "media.mux.reconciled",
) {
  const row = await db
    .prepare(
      `SELECT job.id AS jobId, job.attempts AS attempt, asset.id AS assetId,
              media.id AS mediaId, job.organization_id AS organizationId
      FROM media_assets asset
      JOIN media_processing_jobs job ON job.asset_id = asset.id
       AND job.organization_id = asset.organization_id AND job.job_type = 'adaptive_package'
       AND job.provider = 'mux' AND job.status IN ('processing', 'provider_error', 'ready')
      JOIN official_channel_media media ON media.archive_asset_id = asset.id
       AND media.organization_id = asset.organization_id
      WHERE asset.organization_id = 'org_tngo' AND asset.video_provider = 'mux'
        AND asset.provider_asset_id = ?
        AND NOT EXISTS (SELECT 1 FROM studio_mux_uploads upload WHERE upload.asset_id = asset.id)
      LIMIT 1`,
    )
    .bind(muxAssetId)
    .first<Omit<MuxProcessingTarget, "attempt"> & { attempt: number }>();
  if (!row) return null;
  const target = { ...row, attempt: Number(row.attempt) };
  const asset = await api.getAsset(muxAssetId);
  return persistMuxProcessingState(
    db,
    target,
    asset.id,
    describeMuxAsset(asset, target),
    actor,
    requestId,
    action,
  );
}
