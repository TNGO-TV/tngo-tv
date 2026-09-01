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
  manufacturerName: string;
  termsVersion: string;
  territory: string;
  processingJobId: string;
  processingStatus: string;
  declarationVersion: number;
  uploadStatus: string;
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
    return brandStudioError(reason);
  }

  const rightsOwner = payload.rightsOwner?.trim() ?? "";
  const commercialDisclosure = payload.commercialDisclosure?.trim() ?? "";
  const musicRightsStatus = payload.musicRightsStatus?.trim() ?? "";
  if (rightsOwner.length < 2 || rightsOwner.length > 160) {
    return apiError("RIGHTS_OWNER_REQUIRED", "Enter the rights owner using 2 to 160 characters.");
  }
  if (commercialDisclosure.length < 2 || commercialDisclosure.length > 2000) {
    return apiError("DISCLOSURE_REQUIRED", "Enter the viewer-facing disclosure using 2 to 2,000 characters.");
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
    .prepare(`
      SELECT mu.id AS uploadId, mu.asset_id AS assetId,
             mu.status AS uploadStatus,
             mu.manufacturer_name AS manufacturerName, mu.territory,
             workspace.terms_version AS termsVersion,
             mpj.id AS processingJobId, mpj.status AS processingStatus,
             COALESCE(MAX(mrd.declaration_version), 0) AS declarationVersion
      FROM media_uploads mu
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = mu.channel_id
       AND workspace.organization_id = mu.organization_id
      JOIN media_processing_jobs mpj
        ON mpj.asset_id = mu.asset_id AND mpj.organization_id = mu.organization_id
       AND mpj.job_type = 'adaptive_package'
      LEFT JOIN media_rights_declarations mrd
        ON mrd.upload_id = mu.id AND mrd.organization_id = mu.organization_id
      WHERE mu.id = ? AND mu.organization_id = ?
        AND mu.status IN ('uploaded_unverified', 'archive_validated')
        AND mpj.status IN ('blocked_rights', 'awaiting_archive_verification', 'awaiting_provider', 'awaiting_public_approval')
      GROUP BY mu.id, mu.asset_id, mu.status, mu.manufacturer_name, mu.territory,
               workspace.terms_version, mpj.id, mpj.status
      LIMIT 1
    `)
    .bind(uploadId, auth.organizationId)
    .first<RightsRecord>();
  if (!record) {
    return apiError(
      "RIGHTS_REVISION_NOT_AVAILABLE",
      "Rights can only be revised before Stream submission begins.",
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

  const nextVersion = Number(record.declarationVersion) + 1;
  const now = new Date().toISOString();
  const rightsReady =
    payload.rightsConfirmed &&
    payload.publicReleaseConfirmed &&
    musicRightsStatus !== "unconfirmed";
  const nextProcessingStatus = rightsReady
    ? record.uploadStatus === "archive_validated"
      ? "awaiting_provider"
      : "awaiting_archive_verification"
    : "blocked_rights";
  const declaration = JSON.stringify({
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

  try {
    await db.batch([
      db
        .prepare(`
          INSERT INTO media_rights_declarations
            (id, organization_id, upload_id, declaration_version, terms_version,
             declarant_email, declaration_json, declaration_sha256, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(
          `rights_${crypto.randomUUID()}`,
          auth.organizationId,
          record.uploadId,
          nextVersion,
          record.termsVersion,
          auth.actor,
          declaration,
          declarationSha256,
          now,
        ),
      db
        .prepare(`
          UPDATE media_uploads
          SET rights_owner = ?, rights_confirmed = ?, music_rights_status = ?,
              public_release_confirmed = ?, commercial_disclosure = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND status IN ('uploaded_unverified', 'archive_validated')
        `)
        .bind(
          rightsOwner,
          payload.rightsConfirmed ? 1 : 0,
          musicRightsStatus,
          payload.publicReleaseConfirmed ? 1 : 0,
          commercialDisclosure,
          now,
          record.uploadId,
          auth.organizationId,
        ),
      db
        .prepare(`
          UPDATE media_processing_jobs
          SET status = ?, last_error_code = NULL, updated_at = ?
          WHERE id = ? AND organization_id = ?
            AND status IN ('blocked_rights', 'awaiting_archive_verification', 'awaiting_provider', 'awaiting_public_approval')
        `)
        .bind(nextProcessingStatus, now, record.processingJobId, auth.organizationId),
      db
        .prepare(`
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          VALUES (?, ?, ?, 'media.rights.revised', 'media_upload', ?, ?, ?, ?)
        `)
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
          }),
          now,
        ),
    ]);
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
