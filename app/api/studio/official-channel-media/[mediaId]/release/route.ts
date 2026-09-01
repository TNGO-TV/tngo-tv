import { getD1 } from "../../../../../../db";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ mediaId: string }> };

type ReleaseRecord = {
  mediaId: string;
  inclusionStatus: string;
  releaseStatus: string;
  releaseVersion: number;
  automaticPublish: number;
  automaticSyndication: number;
  uploadStatus: string | null;
  archiveVerificationStatus: string | null;
  archiveVerifiedAt: string | null;
  rightsConfirmed: number | null;
  musicRightsStatus: string | null;
  publicReleaseConfirmed: number | null;
  assetStatus: string | null;
  streamAccessPolicy: string | null;
  processingStatus: string | null;
  playbackStatus: string | null;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { mediaId } = await context.params;
  let payload: { action?: string; expectedVersion?: number };
  try {
    payload = (await request.json()) as { action?: string; expectedVersion?: number };
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const action = payload.action?.trim() ?? "";
  const expectedVersion = Number(payload.expectedVersion);
  if (!new Set(["approve_public", "revoke_public"]).has(action)) {
    return apiError("INVALID_RELEASE_ACTION", "Choose a supported release action.");
  }
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return apiError("RELEASE_VERSION_REQUIRED", "Refresh this film before changing its public release state.");
  }

  const db = getD1();
  const record = await db
    .prepare(`
      SELECT ocm.id AS mediaId, ocm.inclusion_status AS inclusionStatus,
             ocm.release_status AS releaseStatus, ocm.release_version AS releaseVersion,
             ocm.automatic_publish AS automaticPublish,
             ocm.automatic_syndication AS automaticSyndication,
             mu.status AS uploadStatus,
             mu.archive_verification_status AS archiveVerificationStatus,
             mu.archive_verified_at AS archiveVerifiedAt,
             mu.rights_confirmed AS rightsConfirmed,
             mu.music_rights_status AS musicRightsStatus,
             mu.public_release_confirmed AS publicReleaseConfirmed,
             ma.status AS assetStatus,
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
      WHERE ocm.id = ? AND ocm.organization_id = ? AND ocm.media_kind = 'video'
      LIMIT 1
    `)
    .bind(mediaId, auth.organizationId)
    .first<ReleaseRecord>();
  if (!record) return apiError("OFFICIAL_MEDIA_NOT_FOUND", "The canonical official film was not found.", 404);
  if (record.releaseVersion !== expectedVersion) {
    return apiError("RELEASE_VERSION_CONFLICT", "This film changed. Refresh before trying again.", 409);
  }
  if (record.automaticPublish || record.automaticSyndication) {
    return apiError("AUTOMATIC_RELEASE_FORBIDDEN", "Automatic publishing and syndication must remain disabled.", 409);
  }

  if (action === "approve_public") {
    if (
      record.uploadStatus !== "archive_validated" ||
      record.archiveVerificationStatus !== "verified" ||
      !record.archiveVerifiedAt ||
      !record.rightsConfirmed ||
      !record.publicReleaseConfirmed ||
      !new Set(["none", "owned", "licensed"]).has(record.musicRightsStatus ?? "")
    ) {
      return apiError(
        "PUBLIC_RELEASE_BLOCKED",
        "Validate the exact archive and complete the rights declaration before public approval.",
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
      .prepare(`
        UPDATE official_channel_media
        SET inclusion_status = ?, release_status = ?,
            public_approved_at = ?, public_approved_by = ?,
            release_version = release_version + 1, updated_at = ?
        WHERE id = ? AND organization_id = ? AND release_version = ?
          AND automatic_publish = 0 AND automatic_syndication = 0
      `)
      .bind(
        nextInclusionStatus,
        nextReleaseStatus,
        action === "approve_public" ? now : null,
        action === "approve_public" ? auth.actor : null,
        now,
        mediaId,
        auth.organizationId,
        expectedVersion,
      ),
    db
      .prepare(`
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
      `)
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
      .prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, ?, 'official_channel_media', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM official_channel_media
          WHERE id = ? AND organization_id = ?
            AND release_version = ? AND updated_at = ?
        )
      `)
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        action === "approve_public" ? "official_media.public_approved" : "official_media.public_revoked",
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
    return apiError("RELEASE_VERSION_CONFLICT", "This film changed. Refresh before trying again.", 409);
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
