import { getD1 } from "../../../../../../db";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ mediaId: string }> };
type ReleaseRequest = {
  action?: string;
  expectedVersion?: number;
  expectedRightsDeclarationVersion?: number;
  expectedUploadId?: string;
  expectedAssetId?: string;
};

type ReleaseRecord = {
  mediaId: string;
  uploadId: string | null;
  assetId: string | null;
  rightsDeclarationVersion: number;
  inclusionStatus: string;
  releaseStatus: string;
  releaseVersion: number;
  automaticPublish: number;
  automaticSyndication: number;
  uploadStatus: string | null;
  uploadVersion: number | null;
  archiveVerificationStatus: string | null;
  archiveVerifiedAt: string | null;
  rightsConfirmed: number | null;
  musicRightsStatus: string | null;
  publicReleaseConfirmed: number | null;
  assetStatus: string | null;
  archiveProvider: string | null;
  videoProvider: string | null;
  providerAssetId: string | null;
  providerUploadId: string | null;
  directStatus: string | null;
  streamAccessPolicy: string | null;
  processingStatus: string | null;
  playbackStatus: string | null;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { mediaId } = await context.params;
  let payload: ReleaseRequest;
  try {
    payload = (await request.json()) as ReleaseRequest;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const action = payload.action?.trim() ?? "";
  const expectedVersion = Number(payload.expectedVersion);
  if (!new Set(["approve_public", "revoke_public"]).has(action)) {
    return apiError("INVALID_RELEASE_ACTION", "Choose a supported release action.");
  }
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return apiError(
      "RELEASE_VERSION_REQUIRED",
      "Refresh this film before changing its public release state.",
    );
  }
  const exactApproval =
    payload.expectedRightsDeclarationVersion !== undefined ||
    payload.expectedUploadId !== undefined ||
    payload.expectedAssetId !== undefined;
  if (
    exactApproval &&
    (!Number.isSafeInteger(payload.expectedRightsDeclarationVersion) ||
      Number(payload.expectedRightsDeclarationVersion) < 1 ||
      typeof payload.expectedUploadId !== "string" ||
      !payload.expectedUploadId ||
      payload.expectedUploadId.length > 200 ||
      typeof payload.expectedAssetId !== "string" ||
      !payload.expectedAssetId ||
      payload.expectedAssetId.length > 200)
  ) {
    return apiError(
      "EXACT_RELEASE_SNAPSHOT_REQUIRED",
      "Supply the complete reviewed film and rights versions.",
    );
  }

  const db = getD1();
  const record = await db
    .prepare(
      `
      SELECT ocm.id AS mediaId, ocm.inclusion_status AS inclusionStatus,
             mu.id AS uploadId, ma.id AS assetId,
             COALESCE((SELECT MAX(rights.declaration_version) FROM media_rights_declarations rights
                       WHERE rights.upload_id = mu.id AND rights.organization_id = mu.organization_id), 0) AS rightsDeclarationVersion,
             ocm.release_status AS releaseStatus, ocm.release_version AS releaseVersion,
             ocm.automatic_publish AS automaticPublish,
             ocm.automatic_syndication AS automaticSyndication,
             mu.status AS uploadStatus,
             mu.version AS uploadVersion,
             mu.archive_verification_status AS archiveVerificationStatus,
             mu.archive_verified_at AS archiveVerifiedAt,
             mu.rights_confirmed AS rightsConfirmed,
             mu.music_rights_status AS musicRightsStatus,
             mu.public_release_confirmed AS publicReleaseConfirmed,
             ma.status AS assetStatus,
             ma.archive_provider AS archiveProvider,
             ma.video_provider AS videoProvider,
             ma.provider_asset_id AS providerAssetId,
             mu.provider_upload_id AS providerUploadId,
             direct.status AS directStatus,
             ma.stream_access_policy AS streamAccessPolicy,
             mpj.status AS processingStatus,
             playback.playback_status AS playbackStatus
      FROM official_channel_media ocm
      JOIN channels c
        ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
       AND c.verification_status = 'verified'
       AND c.publishing_status = 'active'
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = c.id
       AND workspace.organization_id = c.organization_id
       AND workspace.status = 'active'
      LEFT JOIN media_uploads mu
        ON mu.target_media_id = ocm.id AND mu.organization_id = ocm.organization_id
       AND mu.asset_id = ocm.archive_asset_id
      LEFT JOIN media_assets ma
        ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
      LEFT JOIN media_processing_jobs mpj
        ON mpj.asset_id = ma.id AND mpj.organization_id = ma.organization_id
       AND mpj.job_type = 'adaptive_package'
      LEFT JOIN official_channel_media_playback playback ON playback.media_id = ocm.id
      LEFT JOIN stream_direct_uploads direct
        ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
       AND direct.channel_id = mu.channel_id AND direct.asset_id = mu.asset_id
       AND direct.media_id = mu.target_media_id AND direct.provider = 'cloudflare_stream'
       AND direct.provider_asset_id = ma.provider_asset_id
      WHERE ocm.id = ? AND ocm.organization_id = ? AND ocm.media_kind = 'video'
      LIMIT 1
    `,
    )
    .bind(mediaId, auth.organizationId)
    .first<ReleaseRecord>();
  if (!record)
    return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  if (record.releaseVersion !== expectedVersion) {
    return apiError(
      "RELEASE_VERSION_CONFLICT",
      "This film changed. Refresh before trying again.",
      409,
    );
  }
  if (
    exactApproval &&
    (record.uploadId !== payload.expectedUploadId ||
      record.assetId !== payload.expectedAssetId ||
      Number(record.rightsDeclarationVersion) !== payload.expectedRightsDeclarationVersion)
  ) {
    return apiError(
      "RELEASE_SNAPSHOT_CHANGED",
      "The reviewed master or rights declaration changed. Refresh before public release.",
      409,
    );
  }
  if (record.automaticPublish || record.automaticSyndication) {
    return apiError(
      "AUTOMATIC_RELEASE_FORBIDDEN",
      "Automatic publishing and syndication must remain disabled.",
      409,
    );
  }

  if (action === "approve_public") {
    const providerAssetId = record.providerAssetId?.trim().toLowerCase() ?? "";
    const legacyArchiveReady =
      record.archiveProvider === "r2_owned" &&
      record.uploadStatus === "archive_validated" &&
      record.archiveVerificationStatus === "verified" &&
      Boolean(record.archiveVerifiedAt);
    const directStreamReady =
      record.archiveProvider === "cloudflare_stream" &&
      record.videoProvider === "cloudflare_stream" &&
      record.uploadStatus === "complete" &&
      record.archiveVerificationStatus === "provider_managed" &&
      record.directStatus === "ready" &&
      /^[a-f0-9]{32}$/.test(providerAssetId) &&
      record.providerUploadId === `stream-tus:${providerAssetId}`;
    if (
      (!legacyArchiveReady && !directStreamReady) ||
      !record.rightsConfirmed ||
      !record.publicReleaseConfirmed ||
      !new Set(["none", "owned", "licensed"]).has(record.musicRightsStatus ?? "")
    ) {
      return apiError(
        "PUBLIC_RELEASE_BLOCKED",
        "Complete private provider custody and the rights declaration before public approval.",
        409,
      );
    }
    if (
      record.assetStatus !== "ready" ||
      record.processingStatus !== "ready" ||
      record.playbackStatus !== "stream_ready" ||
      record.streamAccessPolicy !== "signed_required"
    ) {
      return apiError(
        "PUBLIC_PLAYBACK_NOT_READY",
        "Complete private Cloudflare Stream processing before approving this film publicly.",
        409,
      );
    }
  }

  const now = new Date().toISOString();
  const nextInclusionStatus = action === "approve_public" ? "included_public" : "included_private";
  const nextReleaseStatus = action === "approve_public" ? "public_preview" : "draft_only";
  const changes = await db.batch([
    db
      .prepare(
        `
        UPDATE official_channel_media
        SET inclusion_status = ?, release_status = ?,
            public_approved_at = ?, public_approved_by = ?,
            release_version = release_version + 1, updated_at = ?
        WHERE id = ? AND organization_id = ? AND release_version = ?
          AND automatic_publish = 0 AND automatic_syndication = 0
          AND (
            ? = 'revoke_public'
            OR EXISTS (
              SELECT 1
              FROM media_uploads current_upload
              JOIN media_assets current_asset
                ON current_asset.id = current_upload.asset_id
               AND current_asset.organization_id = current_upload.organization_id
              JOIN media_processing_jobs current_job
                ON current_job.asset_id = current_asset.id
               AND current_job.organization_id = current_asset.organization_id
               AND current_job.job_type = 'adaptive_package'
              JOIN official_channel_media_playback current_playback
                ON current_playback.media_id = official_channel_media.id
               AND current_playback.playback_status = 'stream_ready'
              LEFT JOIN stream_direct_uploads current_direct
                ON current_direct.upload_id = current_upload.id
               AND current_direct.organization_id = current_upload.organization_id
               AND current_direct.channel_id = current_upload.channel_id
               AND current_direct.asset_id = current_upload.asset_id
               AND current_direct.media_id = current_upload.target_media_id
               AND current_direct.provider = 'cloudflare_stream'
               AND current_direct.provider_asset_id = current_asset.provider_asset_id
              WHERE current_upload.target_media_id = official_channel_media.id
                AND current_upload.organization_id = official_channel_media.organization_id
                AND current_upload.asset_id = official_channel_media.archive_asset_id
                AND current_upload.version = ?
                AND (? IS NULL OR current_upload.id = ?)
                AND (? IS NULL OR current_asset.id = ?)
                AND (? IS NULL OR COALESCE((SELECT MAX(current_rights.declaration_version)
                     FROM media_rights_declarations current_rights
                     WHERE current_rights.upload_id = current_upload.id
                       AND current_rights.organization_id = current_upload.organization_id), 0) = ?)
                AND current_upload.rights_confirmed = 1
                AND current_upload.public_release_confirmed = 1
                AND current_upload.music_rights_status IN ('none', 'owned', 'licensed')
                AND current_asset.status = 'ready'
                AND current_asset.stream_access_policy = 'signed_required'
                AND current_job.status = 'ready'
                AND (
                  (current_asset.archive_provider = 'r2_owned'
                   AND current_upload.status = 'archive_validated'
                   AND current_upload.archive_verification_status = 'verified'
                   AND current_upload.archive_verified_at IS NOT NULL)
                  OR
                  (current_asset.archive_provider = 'cloudflare_stream'
                   AND current_asset.video_provider = 'cloudflare_stream'
                   AND current_upload.status = 'complete'
                   AND current_upload.archive_verification_status = 'provider_managed'
                   AND current_direct.status = 'ready'
                   AND current_asset.provider_asset_id = lower(current_asset.provider_asset_id)
                   AND length(current_asset.provider_asset_id) = 32
                   AND current_asset.provider_asset_id NOT GLOB '*[^0-9a-f]*'
                   AND current_upload.provider_upload_id = 'stream-tus:' || current_asset.provider_asset_id)
                )
            )
          )
      `,
      )
      .bind(
        nextInclusionStatus,
        nextReleaseStatus,
        action === "approve_public" ? now : null,
        action === "approve_public" ? auth.actor : null,
        now,
        mediaId,
        auth.organizationId,
        expectedVersion,
        action,
        record.uploadVersion,
        payload.expectedUploadId ?? null,
        payload.expectedUploadId ?? null,
        payload.expectedAssetId ?? null,
        payload.expectedAssetId ?? null,
        payload.expectedRightsDeclarationVersion ?? null,
        payload.expectedRightsDeclarationVersion ?? null,
      ),
    db
      .prepare(
        `
        UPDATE media_processing_jobs
        SET status = 'awaiting_provider', updated_at = ?
        WHERE ? = 'approve_public'
          AND organization_id = ? AND job_type = 'adaptive_package'
          AND status = 'awaiting_public_approval'
          AND asset_id = (
            SELECT archive_asset_id FROM official_channel_media
            WHERE id = ? AND organization_id = ?
              AND release_version = ? AND updated_at = ?
          )
      `,
      )
      .bind(
        now,
        action,
        auth.organizationId,
        mediaId,
        auth.organizationId,
        expectedVersion + 1,
        now,
      ),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, ?, 'official_channel_media', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM official_channel_media
          WHERE id = ? AND organization_id = ?
            AND release_version = ? AND updated_at = ?
        )
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        action === "approve_public"
          ? "official_media.public_approved"
          : "official_media.public_revoked",
        mediaId,
        requestId(request),
        JSON.stringify({
          from: { inclusionStatus: record.inclusionStatus, releaseStatus: record.releaseStatus },
          to: { inclusionStatus: nextInclusionStatus, releaseStatus: nextReleaseStatus },
          automaticPublish: false,
          automaticSyndication: false,
        }),
        now,
        mediaId,
        auth.organizationId,
        expectedVersion + 1,
        now,
      ),
  ]);
  if (Number(changes[0]?.meta.changes ?? 0) !== 1) {
    return apiError(
      "RELEASE_VERSION_CONFLICT",
      "This film changed. Refresh before trying again.",
      409,
    );
  }

  return Response.json(
    {
      media: {
        id: mediaId,
        inclusionStatus: nextInclusionStatus,
        releaseStatus: nextReleaseStatus,
        releaseVersion: expectedVersion + 1,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
