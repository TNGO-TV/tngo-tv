import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandMediaUpload,
} from "../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ uploadId: string }> };

type RightsRevisionRequest = {
  expectedVersion?: number;
  rightsOwner?: string;
  rightsConfirmed?: boolean;
  musicRightsStatus?: string;
  publicReleaseConfirmed?: boolean;
  commercialDisclosure?: string;
};

type RightsRecord = {
  uploadId: string;
  assetId: string;
  mediaId: string;
  manufacturerName: string;
  termsVersion: string;
  territory: string;
  processingJobId: string;
  processingStatus: string;
  declarationVersion: number;
  uploadStatus: string;
  directStream: number;
  publicApprovedAt: string | null;
  officialChannelDisclosure: string;
  relationshipDisclosure: string;
};

export async function POST(request: Request, context: RouteContext) {
  const { uploadId } = await context.params;
  const access = await requireBrandMediaUpload(request, uploadId, "brand_admin", {
    sameOrigin: true,
  });
  if (access.response) return access.response;
  const auth = {
    actor: access.principal.actor,
    organizationId: access.principal.organizationId,
  };

  let payload: RightsRevisionRequest;
  try {
    payload = await readBoundedJson<RightsRevisionRequest>(request);
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.media-uploads.rights-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return apiError("RIGHTS_DECLARATION_INVALID", "Send a rights declaration object.");
  }
  const rightsOwner = typeof payload.rightsOwner === "string" ? payload.rightsOwner.trim() : "";
  const musicRightsStatus =
    typeof payload.musicRightsStatus === "string" ? payload.musicRightsStatus.trim() : "";
  if (rightsOwner.length < 2 || rightsOwner.length > 160) {
    return apiError("RIGHTS_OWNER_REQUIRED", "Enter the rights owner using 2 to 160 characters.");
  }
  if (!new Set(["unconfirmed", "none", "owned", "licensed"]).has(musicRightsStatus)) {
    return apiError("MUSIC_RIGHTS_INVALID", "Select the current music and audio rights status.");
  }
  if (
    typeof payload.rightsConfirmed !== "boolean" ||
    typeof payload.publicReleaseConfirmed !== "boolean" ||
    !Number.isSafeInteger(payload.expectedVersion) ||
    Number(payload.expectedVersion) < 1
  ) {
    return apiError(
      "RIGHTS_DECLARATION_INCOMPLETE",
      "Review both authority declarations and the current declaration version.",
    );
  }

  const db = getD1();
  const record = await db
    .prepare(
      `
      SELECT mu.id AS uploadId, mu.asset_id AS assetId,
             mu.target_media_id AS mediaId,
             mu.status AS uploadStatus,
             mu.manufacturer_name AS manufacturerName, mu.territory,
             workspace.terms_version AS termsVersion,
             mpj.id AS processingJobId, mpj.status AS processingStatus,
             CASE WHEN direct.id IS NULL THEN 0 ELSE 1 END AS directStream,
             media.public_approved_at AS publicApprovedAt,
             COALESCE((
               SELECT disclosure_text FROM channel_relationship_disclosures
               WHERE organization_id = channel.organization_id
                 AND channel_id = channel.id
                 AND disclosure_kind = 'official_channel_authorship'
                 AND status = 'active'
               ORDER BY version DESC LIMIT 1
             ), 'From ' || channel.name || '’s official channel.') AS officialChannelDisclosure,
             COALESCE((
               SELECT disclosure_text FROM channel_relationship_disclosures
               WHERE organization_id = channel.organization_id
                 AND channel_id = channel.id
                 AND disclosure_kind <> 'official_channel_authorship'
                 AND status = 'active'
               ORDER BY version DESC LIMIT 1
             ), '') AS relationshipDisclosure,
             COALESCE(MAX(mrd.declaration_version), 0) AS declarationVersion
      FROM media_uploads mu
      JOIN channels channel
        ON channel.id = mu.channel_id AND channel.organization_id = mu.organization_id
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = mu.channel_id
       AND workspace.organization_id = mu.organization_id
       AND workspace.status = 'active'
      JOIN official_channel_media media
        ON media.id = mu.target_media_id
       AND media.organization_id = mu.organization_id
       AND media.channel_id = mu.channel_id
       AND media.archive_asset_id = mu.asset_id
       AND (
         (media.inclusion_status = 'included_private' AND media.release_status = 'draft_only')
         OR
         (media.inclusion_status = 'included_public' AND media.release_status = 'public_preview')
       )
       AND media.automatic_publish = 0
       AND media.automatic_syndication = 0
      JOIN media_processing_jobs mpj
        ON mpj.asset_id = mu.asset_id AND mpj.organization_id = mu.organization_id
       AND mpj.job_type = 'adaptive_package'
      LEFT JOIN media_rights_declarations mrd
        ON mrd.upload_id = mu.id AND mrd.organization_id = mu.organization_id
      LEFT JOIN stream_direct_uploads direct
        ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
       AND direct.channel_id = mu.channel_id AND direct.asset_id = mu.asset_id
       AND direct.media_id = mu.target_media_id AND direct.provider = 'cloudflare_stream'
      WHERE mu.id = ? AND mu.organization_id = ?
        AND (
          (direct.id IS NULL
           AND mu.status IN ('uploaded_unverified', 'archive_validated')
           AND mpj.status IN ('blocked_rights', 'awaiting_archive_verification', 'awaiting_provider', 'awaiting_public_approval', 'submitting', 'processing', 'ready', 'provider_error', 'failed'))
          OR
          (direct.id IS NOT NULL
           AND mu.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
           AND mu.status IN ('uploading', 'processing', 'complete', 'processing_failed')
           AND mpj.provider = 'cloudflare_stream'
           AND mpj.status IN ('processing', 'ready', 'provider_error')
           AND direct.status IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error'))
        )
      GROUP BY mu.id, mu.asset_id, mu.status, mu.manufacturer_name, mu.territory,
               mu.target_media_id, workspace.terms_version, mpj.id, mpj.status, direct.id,
               channel.id, channel.name
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<RightsRecord>();
  if (!record) {
    return apiError(
      "RIGHTS_REVISION_NOT_AVAILABLE",
      "Rights can only be revised for a release-locked official film.",
      409,
    );
  }
  if (Number(payload.expectedVersion) !== Number(record.declarationVersion)) {
    return apiError(
      "RIGHTS_DECLARATION_CHANGED",
      "A newer rights declaration exists. Refresh the queue before saving another revision.",
      409,
    );
  }
  const commercialDisclosure = [record.officialChannelDisclosure, record.relationshipDisclosure]
    .filter(Boolean)
    .join(" ");
  if (commercialDisclosure.length < 2 || commercialDisclosure.length > 2000) {
    return apiError(
      "DISCLOSURE_CONFIGURATION_INVALID",
      "The canonical official-channel disclosure needs TNGO owner review.",
      409,
    );
  }

  const nextVersion = Number(record.declarationVersion) + 1;
  const now = new Date().toISOString();
  const rightsReady =
    payload.rightsConfirmed && new Set(["none", "owned", "licensed"]).has(musicRightsStatus);
  const privateProcessingAlreadyActive = new Set(["submitting", "processing", "ready"]).has(
    record.processingStatus,
  );
  const nextProcessingStatus =
    record.directStream || privateProcessingAlreadyActive
      ? record.processingStatus
      : rightsReady
        ? record.uploadStatus === "archive_validated"
          ? "awaiting_provider"
          : "awaiting_archive_verification"
        : "blocked_rights";
  const declaration = JSON.stringify({
    uploadId: record.uploadId,
    assetId: record.assetId,
    mediaId: record.mediaId,
    termsVersion: record.termsVersion,
    originLabel: "official_channel_submission",
    manufacturerName: record.manufacturerName,
    rightsOwner,
    rightsConfirmed: payload.rightsConfirmed,
    musicRightsStatus,
    publicReleaseConfirmed: payload.publicReleaseConfirmed,
    territory: record.territory,
    commercialDisclosure,
    supersedesVersion: record.declarationVersion,
    declaredBy: auth.actor,
    declaredAt: now,
  });
  const declarationSha256 = await sha256Hex(declaration);

  const rightsId = `rights_${crypto.randomUUID()}`;
  try {
    const changes = await db.batch([
      db
        .prepare(
          `
          INSERT INTO media_rights_declarations
            (id, organization_id, upload_id, declaration_version, terms_version,
             declarant_email, declaration_json, declaration_sha256, created_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1
            FROM media_uploads current_upload
            JOIN official_channel_media media
              ON media.id = current_upload.target_media_id
             AND media.organization_id = current_upload.organization_id
             AND media.channel_id = current_upload.channel_id
             AND media.archive_asset_id = current_upload.asset_id
            LEFT JOIN stream_direct_uploads direct
              ON direct.upload_id = current_upload.id
             AND direct.organization_id = current_upload.organization_id
             AND direct.channel_id = current_upload.channel_id
             AND direct.asset_id = current_upload.asset_id
             AND direct.media_id = current_upload.target_media_id
             AND direct.provider = 'cloudflare_stream'
            JOIN media_processing_jobs job
              ON job.asset_id = current_upload.asset_id
             AND job.organization_id = current_upload.organization_id
             AND job.job_type = 'adaptive_package'
            WHERE current_upload.id = ? AND current_upload.organization_id = ?
              AND current_upload.asset_id = ? AND current_upload.target_media_id = ?
              AND (
                (media.inclusion_status = 'included_private' AND media.release_status = 'draft_only')
                OR
                (media.inclusion_status = 'included_public' AND media.release_status = 'public_preview')
              )
              AND media.automatic_publish = 0
              AND media.automatic_syndication = 0
              AND COALESCE((SELECT MAX(declaration_version)
                            FROM media_rights_declarations current_rights
                            WHERE current_rights.upload_id = current_upload.id
                              AND current_rights.organization_id = current_upload.organization_id), 0) = ?
              AND (
                (direct.id IS NULL
                 AND current_upload.status IN ('uploaded_unverified', 'archive_validated')
                 AND job.status IN ('blocked_rights', 'awaiting_archive_verification', 'awaiting_provider', 'awaiting_public_approval', 'submitting', 'processing', 'ready', 'provider_error', 'failed'))
                OR
                (direct.id IS NOT NULL
                 AND current_upload.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
                 AND current_upload.status IN ('uploading', 'processing', 'complete', 'processing_failed')
                 AND job.provider = 'cloudflare_stream'
                 AND job.status IN ('processing', 'ready', 'provider_error')
                 AND direct.status IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error'))
              )
          )
        `,
        )
        .bind(
          rightsId,
          auth.organizationId,
          record.uploadId,
          nextVersion,
          record.termsVersion,
          auth.actor,
          declaration,
          declarationSha256,
          now,
          record.uploadId,
          auth.organizationId,
          record.assetId,
          record.mediaId,
          record.declarationVersion,
        ),
      db
        .prepare(
          `
          UPDATE media_uploads
          SET rights_owner = ?, rights_confirmed = ?, music_rights_status = ?,
              public_release_confirmed = ?, commercial_disclosure = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND EXISTS (SELECT 1 FROM media_rights_declarations own_revision
                        WHERE own_revision.id = ? AND own_revision.upload_id = media_uploads.id
                          AND own_revision.organization_id = media_uploads.organization_id)
            AND (SELECT COALESCE(MAX(declaration_version), 0)
                 FROM media_rights_declarations current_rights
                 WHERE current_rights.upload_id = media_uploads.id
                   AND current_rights.organization_id = media_uploads.organization_id) = ?
            AND EXISTS (
              SELECT 1 FROM official_channel_media media
              WHERE media.id = media_uploads.target_media_id
                AND media.organization_id = media_uploads.organization_id
                AND media.channel_id = media_uploads.channel_id
                AND media.archive_asset_id = media_uploads.asset_id
                AND (
                  (media.inclusion_status = 'included_private' AND media.release_status = 'draft_only')
                  OR
                  (media.inclusion_status = 'included_public' AND media.release_status = 'public_preview')
                )
                AND media.automatic_publish = 0
                AND media.automatic_syndication = 0
            )
            AND (
              (? = 0 AND status IN ('uploaded_unverified', 'archive_validated')
               AND NOT EXISTS (SELECT 1 FROM stream_direct_uploads direct
                               WHERE direct.upload_id = media_uploads.id
                                 AND direct.organization_id = media_uploads.organization_id))
              OR
              (? = 1 AND status IN ('uploading', 'processing', 'complete', 'processing_failed')
               AND EXISTS (SELECT 1 FROM stream_direct_uploads direct
                           WHERE direct.upload_id = media_uploads.id
                             AND direct.organization_id = media_uploads.organization_id
                             AND direct.channel_id = media_uploads.channel_id
                             AND direct.asset_id = media_uploads.asset_id
                             AND direct.media_id = media_uploads.target_media_id
                             AND direct.provider = 'cloudflare_stream'
                             AND media_uploads.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
                             AND direct.status IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error')))
            )
        `,
        )
        .bind(
          rightsOwner,
          payload.rightsConfirmed ? 1 : 0,
          musicRightsStatus,
          payload.publicReleaseConfirmed ? 1 : 0,
          commercialDisclosure,
          now,
          record.uploadId,
          auth.organizationId,
          rightsId,
          nextVersion,
          record.directStream,
          record.directStream,
        ),
      db
        .prepare(
          `
          UPDATE media_processing_jobs
          SET status = ?, last_error_code = NULL, updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND ? = 0
            AND EXISTS (SELECT 1 FROM media_rights_declarations own_revision
                        WHERE own_revision.id = ? AND own_revision.organization_id = media_processing_jobs.organization_id)
            AND status IN ('blocked_rights', 'awaiting_archive_verification', 'awaiting_provider', 'awaiting_public_approval', 'provider_error', 'failed')
        `,
        )
        .bind(
          nextProcessingStatus,
          now,
          record.processingJobId,
          auth.organizationId,
          record.directStream,
          rightsId,
        ),
      db
        .prepare(
          `
          UPDATE official_channel_media
          SET public_approved_at = NULL, public_approved_by = NULL,
              release_version = release_version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND public_approved_at IS NOT NULL
            AND automatic_publish = 0 AND automatic_syndication = 0
            AND EXISTS (
              SELECT 1 FROM media_rights_declarations current_rights
              WHERE current_rights.id = ?
                AND current_rights.organization_id = official_channel_media.organization_id
                AND current_rights.upload_id = ?
            )
        `,
        )
        .bind(now, record.mediaId, auth.organizationId, rightsId, record.uploadId),
      db
        .prepare(
          `
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          SELECT ?, ?, ?, 'media.rights.revised', 'media_upload', ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM media_rights_declarations
            WHERE id = ? AND organization_id = ? AND upload_id = ?
          )
        `,
        )
        .bind(
          `audit_${crypto.randomUUID()}`,
          auth.organizationId,
          auth.actor,
          record.uploadId,
          requestId(request),
          JSON.stringify({
            assetId: record.assetId,
            declarationVersion: nextVersion,
            processingStatus: nextProcessingStatus,
            rightsConfirmed: payload.rightsConfirmed,
            publicReleaseConfirmed: payload.publicReleaseConfirmed,
            musicRightsStatus,
            publicApprovalRevoked: Boolean(record.publicApprovedAt),
          }),
          now,
          rightsId,
          auth.organizationId,
          record.uploadId,
        ),
    ]);
    if (
      Number(changes[0]?.meta.changes ?? 0) !== 1 ||
      Number(changes[1]?.meta.changes ?? 0) !== 1 ||
      Number(changes[4]?.meta.changes ?? 0) !== 1
    ) {
      return apiError(
        "RIGHTS_DECLARATION_CONFLICT",
        "The private film or rights declaration changed while it was being saved. Refresh and try again.",
        409,
      );
    }
  } catch {
    return apiError(
      "RIGHTS_DECLARATION_CONFLICT",
      "The rights declaration changed while it was being saved. Refresh and try again.",
      409,
    );
  }

  return Response.json(
    {
      upload: {
        id: record.uploadId,
        declarationVersion: nextVersion,
        processingStatus: nextProcessingStatus,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
