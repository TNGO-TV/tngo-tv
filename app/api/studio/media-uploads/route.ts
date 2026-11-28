import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import {
  MEDIA_UPLOAD_MAX_BYTES,
  MEDIA_UPLOAD_MAX_PARTS,
  MEDIA_UPLOAD_PART_SIZE,
  isAcceptedVideo,
  isMediaContentCategory,
  parseModelNames,
  safeFilename,
} from "../../../../lib/domain/media-intake";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../lib/server/request";
import { getMediaBucket } from "../../../../lib/server/storage";
import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  brandChannelAccessById,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandStudio,
} from "../../../../lib/server/brand-studio";

type CreateUploadRequest = {
  channelId?: string;
  canonicalMode?: "create" | "existing";
  targetMediaId?: string;
  title?: string;
  synopsis?: string;
  contentCategory?: string;
  modelNames?: unknown;
  language?: string;
  rightsOwner?: string;
  rightsConfirmed?: boolean;
  musicRightsStatus?: string;
  territory?: string;
  commercialDisclosure?: string;
  publicReleaseConfirmed?: boolean;
  filename?: string;
  mimeType?: string;
  byteSize?: number;
  clientFingerprintSha256?: string;
};

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const uploads = await db
    .prepare(
      `
      SELECT mu.id, mu.manufacturer_name AS manufacturerName, mu.title,
             mu.channel_id AS channelId, mu.target_media_id AS targetMediaId,
             mu.intake_source AS intakeSource, mu.asset_id AS assetId,
             mu.content_category AS contentCategory, mu.filename,
             mu.mime_type AS mimeType, mu.byte_size AS byteSize,
             mu.uploaded_bytes AS uploadedBytes, mu.part_size AS partSize,
             mu.total_parts AS totalParts, mu.status,
             mu.failure_code AS failureCode,
             mu.archive_verification_status AS archiveVerificationStatus,
             mu.archive_verified_at AS archiveVerifiedAt,
             mu.client_fingerprint_sha256 AS clientFingerprintSha256,
              mu.rights_confirmed AS rightsConfirmed,
              mu.rights_owner AS rightsOwner,
              mu.music_rights_status AS musicRightsStatus,
              mu.public_release_confirmed AS publicReleaseConfirmed,
              mu.commercial_disclosure AS commercialDisclosure,
             mu.programme_id AS programmeId, mu.episode_id AS episodeId,
             mu.created_at AS createdAt, mu.updated_at AS updatedAt,
             c.name AS channelName, c.verification_status AS channelVerification,
             ma.status AS assetStatus, ma.provider_asset_id AS providerAssetId,
             ma.stream_access_policy AS streamAccessPolicy,
             mpj.id AS processingJobId, mpj.status AS processingStatus,
             mpj.provider AS processingProvider, mpj.last_error_code AS processingErrorCode,
              CASE WHEN direct.id IS NULL THEN 0 ELSE 1 END AS directStream,
              attached.id AS attachedMediaId, attached.title AS attachedMediaTitle,
              attached.inclusion_status AS attachedInclusionStatus,
              attached.release_status AS attachedReleaseStatus,
              attached.release_version AS attachedReleaseVersion,
              (SELECT MAX(mrd.declaration_version)
                 FROM media_rights_declarations mrd
                WHERE mrd.upload_id = mu.id) AS rightsDeclarationVersion,
              (SELECT COUNT(*) FROM media_upload_parts mup WHERE mup.upload_id = mu.id) AS uploadedParts
      FROM media_uploads mu
      JOIN channels c ON c.id = mu.channel_id AND c.organization_id = mu.organization_id
      JOIN media_assets ma ON ma.id = mu.asset_id AND ma.organization_id = mu.organization_id
      LEFT JOIN media_processing_jobs mpj
        ON mpj.asset_id = mu.asset_id AND mpj.organization_id = mu.organization_id
       AND mpj.job_type = 'adaptive_package'
      LEFT JOIN official_channel_media attached
        ON attached.archive_asset_id = mu.asset_id AND attached.organization_id = mu.organization_id
      LEFT JOIN stream_direct_uploads direct
        ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
       AND direct.channel_id = mu.channel_id AND direct.asset_id = mu.asset_id
       AND direct.media_id = mu.target_media_id AND direct.provider = 'cloudflare_stream'
      WHERE mu.organization_id = ?
      ORDER BY mu.created_at DESC
      LIMIT 50
    `,
    )
    .bind(auth.organizationId)
    .all();

  const candidates = await db
    .prepare(
      `
      SELECT ocm.id, ocm.channel_id AS channelId, ocm.title, ocm.collection,
             ocm.mime_type AS mimeType, ocm.byte_size AS byteSize,
             ocm.archive_asset_id AS archiveAssetId,
             ocm.inclusion_status AS inclusionStatus,
             ocm.release_status AS releaseStatus,
             ocm.release_version AS releaseVersion
      FROM official_channel_media ocm
      JOIN channels c
        ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = c.id
       AND workspace.organization_id = c.organization_id
       AND workspace.status = 'active'
      WHERE ocm.organization_id = ? AND ocm.media_kind = 'video'
        AND (
          (ocm.inclusion_status = 'included_private' AND ocm.release_status = 'draft_only')
          OR
          (ocm.inclusion_status = 'included_public' AND ocm.release_status = 'public_preview')
        )
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      ORDER BY c.name ASC, ocm.sort_order ASC, ocm.title ASC
    `,
    )
    .bind(auth.organizationId)
    .all();

  return Response.json(
    { uploads: uploads.results, candidates: candidates.results },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireBrandStudio(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { actor, organizationId } = auth.principal;
  const db = getD1();

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return apiError(
      "IDEMPOTENCY_KEY_REQUIRED",
      "A 16 to 128 character upload idempotency key is required.",
    );
  }

  let payload: CreateUploadRequest;
  try {
    payload = await readBoundedJson<CreateUploadRequest>(request);
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.media-uploads.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }

  const requestedChannelId = payload.channelId?.trim() ?? "";
  if (!requestedChannelId) {
    return apiError(
      "CHANNEL_REQUIRED",
      "Select an active Channel Studio workspace for this intake.",
    );
  }
  const databaseChannel = await db
    .prepare(
      `
      SELECT channel.id, channel.name, channel.channel_type AS channelType,
             workspace.terms_version AS termsVersion,
             COALESCE((
               SELECT disclosure_text
               FROM channel_relationship_disclosures
               WHERE organization_id = channel.organization_id
                 AND channel_id = channel.id
                 AND disclosure_kind = 'official_channel_authorship'
                 AND status = 'active'
               ORDER BY version DESC LIMIT 1
             ), 'From ' || channel.name || '’s official channel.') AS officialChannelDisclosure,
             COALESCE((
               SELECT disclosure_text
               FROM channel_relationship_disclosures
               WHERE organization_id = channel.organization_id
                 AND channel_id = channel.id
                 AND disclosure_kind <> 'official_channel_authorship'
                 AND status = 'active'
               ORDER BY version DESC LIMIT 1
             ), '') AS relationshipDisclosure
      FROM channels channel
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = channel.id
       AND workspace.organization_id = channel.organization_id
       AND workspace.status = 'active'
      WHERE channel.organization_id = ? AND channel.id = ?
      LIMIT 1
    `,
    )
    .bind(auth.principal.organizationId, requestedChannelId)
    .first<{
      id: string;
      name: string;
      channelType: string;
      termsVersion: string;
      officialChannelDisclosure: string;
      relationshipDisclosure: string;
    }>();
  if (!databaseChannel) {
    return apiError(
      "CHANNEL_WORKSPACE_REQUIRED",
      "This channel does not have an active TNGO Studio workspace.",
      409,
    );
  }
  const channelAccess = brandChannelAccessById(auth.principal, databaseChannel.id, "brand_editor");
  if (!channelAccess) {
    return apiError("CHANNEL_FORBIDDEN", "This channel is outside your upload scope.", 403);
  }
  const manufacturerName = databaseChannel.name;
  const termsVersion = databaseChannel.termsVersion;
  const canonicalMode =
    payload.canonicalMode ?? (payload.targetMediaId?.trim() ? "existing" : "create");
  const targetMediaId = payload.targetMediaId?.trim() ?? "";
  const title = payload.title?.trim() ?? "";
  const synopsis = payload.synopsis?.trim() ?? "";
  const contentCategory = payload.contentCategory?.trim() ?? "";
  const language = payload.language?.trim().toLowerCase() || "en";
  const rightsOwner = payload.rightsOwner?.trim() ?? "";
  const territory = payload.territory?.trim().toLowerCase() || "worldwide";
  const itemDisclosure =
    payload.commercialDisclosure?.trim() || databaseChannel.officialChannelDisclosure;
  const commercialDisclosure = [itemDisclosure, databaseChannel.relationshipDisclosure]
    .filter(Boolean)
    .join(" ");
  const musicRightsStatus = payload.musicRightsStatus?.trim().toLowerCase() ?? "unconfirmed";
  const filename = safeFilename(payload.filename?.trim() ?? "");
  const mimeType = payload.mimeType?.trim().toLowerCase() ?? "";
  const byteSize = Number(payload.byteSize);
  const clientFingerprintSha256 = payload.clientFingerprintSha256?.trim().toLowerCase() ?? "";
  const modelNames = parseModelNames(payload.modelNames);
  const canDeclareRights = channelAccess.role === "owner" || channelAccess.role === "brand_admin";
  const rightsConfirmed = canDeclareRights && Boolean(payload.rightsConfirmed);
  const publicReleaseConfirmed = canDeclareRights && Boolean(payload.publicReleaseConfirmed);

  if (!new Set(["create", "existing"]).has(canonicalMode)) {
    return apiError("CANONICAL_MODE_INVALID", "Choose a supported canonical record mode.");
  }
  if (canonicalMode === "existing" && !auth.principal.isOwner) {
    return apiError(
      "OWNER_RECOVERY_REQUIRED",
      "Only TNGO Operations can bind a new master to a legacy canonical record.",
      403,
    );
  }
  if (
    (canonicalMode === "existing" && !/^official_media_[a-z0-9]{20,80}$/i.test(targetMediaId)) ||
    (canonicalMode === "create" && Boolean(targetMediaId))
  ) {
    return apiError(
      "CANONICAL_MODE_INVALID",
      "Choose either a new private film or one exact owner-managed recovery record.",
    );
  }

  if (!title || !contentCategory || !rightsOwner) {
    return apiError(
      "REQUIRED_METADATA_MISSING",
      "Channel, title, category and rights owner are required.",
    );
  }
  if (
    manufacturerName.length > 160 ||
    title.length > 160 ||
    synopsis.length > 4_000 ||
    rightsOwner.length > 160 ||
    language.length > 12 ||
    territory.length > 80 ||
    commercialDisclosure.length > 2_000
  ) {
    return apiError("FIELD_TOO_LONG", "One or more media fields exceed their maximum length.");
  }
  if (!isMediaContentCategory(contentCategory)) {
    return apiError("INVALID_CONTENT_CATEGORY", "Select a supported channel-content category.");
  }
  if (!new Set(["none", "owned", "licensed", "unconfirmed"]).has(musicRightsStatus)) {
    return apiError("INVALID_MUSIC_RIGHTS", "Select a valid music-rights status.");
  }
  if (!Number.isSafeInteger(byteSize) || byteSize <= 0 || byteSize > MEDIA_UPLOAD_MAX_BYTES) {
    return apiError(
      "INVALID_FILE_SIZE",
      "The video must be larger than zero bytes and no larger than 20 GiB.",
    );
  }
  if (!isAcceptedVideo(filename, mimeType)) {
    return apiError(
      "UNSUPPORTED_VIDEO",
      "Use an original MP4, MOV, M4V, WebM or MKV video master.",
    );
  }
  if (!/^[a-f0-9]{64}$/.test(clientFingerprintSha256)) {
    return apiError(
      "INVALID_RESUME_FINGERPRINT",
      "The video resume fingerprint is missing or invalid.",
    );
  }

  const totalParts = Math.ceil(byteSize / MEDIA_UPLOAD_PART_SIZE);
  if (totalParts > MEDIA_UPLOAD_MAX_PARTS) {
    return apiError("TOO_MANY_UPLOAD_PARTS", "The video exceeds the resumable-upload limit.");
  }

  const channelId = databaseChannel.id;
  const initiationRequestSha256 = await sha256Hex(
    JSON.stringify({
      channelId,
      canonicalMode,
      canonicalTarget: canonicalMode === "existing" ? targetMediaId : "new_private_canonical",
      intakeSource: "tngo_portal",
      title,
      synopsis,
      contentCategory,
      modelNames,
      language,
      rightsOwner,
      rightsConfirmed,
      musicRightsStatus,
      publicReleaseConfirmed,
      territory,
      commercialDisclosure,
      filename,
      mimeType,
      byteSize,
      clientFingerprintSha256,
    }),
  );
  const existing = await db
    .prepare(
      `
      SELECT id, target_media_id AS targetMediaId, intake_source AS intakeSource,
             manufacturer_name AS manufacturerName, title, filename, mime_type AS mimeType,
             byte_size AS byteSize, uploaded_bytes AS uploadedBytes,
             part_size AS partSize, total_parts AS totalParts, status,
             client_fingerprint_sha256 AS clientFingerprintSha256,
             initiation_request_sha256 AS initiationRequestSha256,
             expires_at AS expiresAt, origin_label AS originLabel,
             content_category AS contentCategory,
             (SELECT COUNT(*) FROM media_upload_parts mup WHERE mup.upload_id = media_uploads.id)
               AS uploadedParts
      FROM media_uploads
      WHERE organization_id = ? AND initiated_by = ? AND idempotency_key = ?
      LIMIT 1
    `,
    )
    .bind(organizationId, actor, idempotencyKey)
    .first<Record<string, unknown>>();
  if (existing) {
    if (existing.initiationRequestSha256 !== initiationRequestSha256) {
      return apiError(
        "IDEMPOTENCY_CONFLICT",
        "This upload retry key was already used with different media metadata.",
        409,
      );
    }
    const { initiationRequestSha256: _, ...safeExisting } = existing;
    void _;
    return Response.json(
      { upload: safeExisting, replayed: true },
      { headers: { "cache-control": "no-store" } },
    );
  }
  let canonicalMediaId = targetMediaId;
  if (canonicalMode === "existing") {
    const targetMedia = await db
      .prepare(
        `
        SELECT id, mime_type AS mimeType, byte_size AS byteSize,
               archive_asset_id AS archiveAssetId
        FROM official_channel_media
        WHERE id = ? AND organization_id = ? AND channel_id = ?
          AND media_kind = 'video'
          AND (
            (inclusion_status = 'included_private' AND release_status = 'draft_only')
            OR
            (inclusion_status = 'included_public' AND release_status = 'public_preview')
          )
          AND automatic_publish = 0 AND automatic_syndication = 0
        LIMIT 1
      `,
      )
      .bind(targetMediaId, organizationId, databaseChannel.id)
      .first<{
        id: string;
        mimeType: string;
        byteSize: number | null;
        archiveAssetId: string | null;
      }>();
    if (!targetMedia) {
      return apiError(
        "CANONICAL_MEDIA_NOT_FOUND",
        "That canonical film is not available in the selected verified channel.",
        404,
      );
    }
    if (targetMedia.archiveAssetId) {
      return apiError(
        "CANONICAL_MEDIA_ALREADY_ARCHIVED",
        "That canonical film already has an archived master.",
        409,
      );
    }
    if (
      targetMedia.mimeType !== mimeType ||
      (targetMedia.byteSize !== null && Number(targetMedia.byteSize) !== byteSize)
    ) {
      return apiError(
        "SOURCE_IDENTITY_MISMATCH",
        "This original file does not match the canonical film's expected MIME type and byte size.",
        409,
      );
    }
  } else {
    canonicalMediaId = `official_media_${crypto.randomUUID().replaceAll("-", "")}`;
  }
  const uploadId = `upload_${crypto.randomUUID()}`;
  const assetId = `asset_${crypto.randomUUID()}`;
  const storageKey = `private-ingest/${organizationId}/${assetId}/source`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const quota = await db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN initiated_by = ? AND status IN ('initiated', 'uploading', 'completing')
                       AND expires_at > ? THEN 1 ELSE 0 END) AS activeUser,
        SUM(CASE WHEN status IN ('initiated', 'uploading', 'completing')
                       AND expires_at > ? THEN 1 ELSE 0 END) AS activeOrganization,
        SUM(CASE WHEN created_at >= ? THEN byte_size ELSE 0 END) AS dailyBytes
      FROM media_uploads
      WHERE organization_id = ?
    `,
    )
    .bind(actor, now.toISOString(), now.toISOString(), dayAgo, organizationId)
    .first<{
      activeUser: number | null;
      activeOrganization: number | null;
      dailyBytes: number | null;
    }>();
  if (Number(quota?.activeUser ?? 0) >= 3 || Number(quota?.activeOrganization ?? 0) >= 10) {
    return apiError(
      "ACTIVE_UPLOAD_LIMIT_REACHED",
      "Finish or expire an existing upload before starting another.",
      429,
    );
  }
  if (Number(quota?.dailyBytes ?? 0) + byteSize > 100 * 1024 * 1024 * 1024) {
    return apiError(
      "DAILY_UPLOAD_LIMIT_REACHED",
      "The 24-hour organization upload limit is reached.",
      429,
    );
  }
  const bucket = getMediaBucket();
  const multipart = await bucket.createMultipartUpload(storageKey, {
    httpMetadata: { contentType: mimeType, cacheControl: "private, no-store" },
    customMetadata: {
      organization: organizationId,
      channel: channelId,
      asset: assetId,
      targetMedia: canonicalMediaId,
      intakeSource: "tngo_portal",
      origin: "official_channel_submission",
    },
  });

  const rightsDeclaration = JSON.stringify({
    termsVersion,
    originLabel: "official_channel_submission",
    manufacturerName,
    rightsOwner,
    channelId,
    mediaId: canonicalMediaId,
    uploadId,
    filename,
    byteSize,
    clientFingerprintSha256,
    actorRole: channelAccess.role,
    rightsConfirmed,
    musicRightsStatus,
    publicReleaseConfirmed,
    territory,
    commercialDisclosure,
    declaredBy: actor,
    declaredAt: now.toISOString(),
  });
  const rightsDeclarationSha256 = await sha256Hex(rightsDeclaration);
  const channelAudit = await channelAuditStatement(db, {
    actor,
    actorRole: channelAccess.role,
    channelId,
    action: "official_media.private_upload_started",
    entityType: "media_upload",
    entityId: uploadId,
    request,
    payload: {
      mediaId: canonicalMediaId,
      canonicalMode,
      assetId,
      filename,
      byteSize,
      rightsConfirmed,
      publicReleaseConfirmed,
      automaticPublish: false,
      automaticSyndication: false,
    },
  });
  try {
    await db.batch([
      db
        .prepare(
          `
          INSERT INTO media_assets
            (id, organization_id, kind, status, archive_provider, storage_key,
             filename, mime_type, byte_size, created_by, created_at, updated_at)
          VALUES (?, ?, 'video_master', 'uploading', 'r2_owned', ?, ?, ?, ?, ?, ?, ?)
        `,
        )
        .bind(
          assetId,
          organizationId,
          storageKey,
          filename,
          mimeType,
          byteSize,
          actor,
          now.toISOString(),
          now.toISOString(),
        ),
      db
        .prepare(
          `
          INSERT INTO official_channel_media
            (id, organization_id, channel_id, source_provider, source_file_id,
             source_path, title, description, media_kind, mime_type, byte_size,
             collection, inclusion_status, release_status, automatic_publish,
             automatic_syndication, sort_order, created_at, updated_at)
          SELECT ?, ?, ?, 'tngo_portal', ?, ?, ?, ?, 'video', ?, ?,
                 'Channel Studio uploads', 'included_private', 'draft_only', 0, 0,
                 (SELECT COALESCE(MAX(sort_order), 0) + 10
                    FROM official_channel_media
                   WHERE organization_id = ? AND channel_id = ?),
                 ?, ?
          WHERE ? = 'create'
        `,
        )
        .bind(
          canonicalMediaId,
          organizationId,
          channelId,
          assetId,
          `tngo://private-ingest/${organizationId}/${channelId}/${assetId}/${filename}`,
          title,
          synopsis,
          mimeType,
          byteSize,
          organizationId,
          channelId,
          now.toISOString(),
          now.toISOString(),
          canonicalMode,
        ),
      db
        .prepare(
          `
          INSERT INTO official_channel_media_playback
            (media_id, playback_status, preview_path, source_kind, version, created_at, updated_at)
          SELECT ?, 'awaiting_private_archive', NULL, 'none', 1, ?, ?
          WHERE ? = 'create'
        `,
        )
        .bind(canonicalMediaId, now.toISOString(), now.toISOString(), canonicalMode),
      db
        .prepare(
          `
          INSERT INTO media_uploads
            (id, organization_id, channel_id, target_media_id, asset_id, initiated_by,
             intake_source, idempotency_key,
             initiation_request_sha256,
             manufacturer_name, title, synopsis, origin_label, content_category,
             model_names_json, language, rights_owner, rights_confirmed,
             music_rights_status, territory, commercial_disclosure, public_release_confirmed,
             filename, mime_type, byte_size,
             client_fingerprint_sha256,
             part_size, total_parts, uploaded_bytes, storage_key, provider_upload_id,
             status, expires_at, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'tngo_portal', ?, ?, ?, ?, ?, 'official_channel_submission', ?, ?, ?, ?, ?, ?, ?, ?, ?,
                  ?, ?, ?, ?, ?, ?, 0, ?, ?, 'initiated', ?, 1, ?, ?)
        `,
        )
        .bind(
          uploadId,
          organizationId,
          channelId,
          canonicalMediaId,
          assetId,
          actor,
          idempotencyKey,
          initiationRequestSha256,
          manufacturerName,
          title,
          synopsis,
          contentCategory,
          JSON.stringify(modelNames),
          language,
          rightsOwner,
          rightsConfirmed ? 1 : 0,
          musicRightsStatus,
          territory,
          commercialDisclosure,
          publicReleaseConfirmed ? 1 : 0,
          filename,
          mimeType,
          byteSize,
          clientFingerprintSha256,
          MEDIA_UPLOAD_PART_SIZE,
          totalParts,
          storageKey,
          multipart.uploadId,
          expiresAt.toISOString(),
          now.toISOString(),
          now.toISOString(),
        ),
      db
        .prepare(
          `
          INSERT INTO media_rights_declarations
            (id, organization_id, upload_id, declaration_version, terms_version,
             declarant_email, declaration_json, declaration_sha256, created_at)
          VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)
        `,
        )
        .bind(
          `rights_${crypto.randomUUID()}`,
          organizationId,
          uploadId,
          termsVersion,
          actor,
          rightsDeclaration,
          rightsDeclarationSha256,
          now.toISOString(),
        ),
      db
        .prepare(
          `
          INSERT INTO media_asset_events
            (id, organization_id, asset_id, upload_id, from_status, to_status,
             actor_email, reason_code, payload_json, created_at)
          VALUES (?, ?, ?, ?, NULL, 'uploading', ?, 'multipart_started', ?, ?)
        `,
        )
        .bind(
          `asset_event_${crypto.randomUUID()}`,
          organizationId,
          assetId,
          uploadId,
          actor,
          JSON.stringify({ byteSize, partSize: MEDIA_UPLOAD_PART_SIZE, totalParts }),
          now.toISOString(),
        ),
      db
        .prepare(
          `
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          VALUES (?, ?, ?, 'media.upload.started', 'media_upload', ?, ?, ?, ?)
        `,
        )
        .bind(
          `audit_${crypto.randomUUID()}`,
          organizationId,
          actor,
          uploadId,
          requestId(request),
          JSON.stringify({
            manufacturerName,
            filename,
            byteSize,
            totalParts,
            targetMediaId: canonicalMediaId,
            canonicalMode,
            intakeSource: "tngo_portal",
            originLabel: "official_channel_submission",
            contentCategory,
          }),
          now.toISOString(),
        ),
      db
        .prepare(
          `
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          SELECT ?, ?, ?, 'official_media.private_portal_created',
                 'official_channel_media', ?, ?, ?, ?
          WHERE ? = 'create'
        `,
        )
        .bind(
          `audit_${canonicalMediaId}_private_created`,
          organizationId,
          actor,
          canonicalMediaId,
          requestId(request),
          JSON.stringify({
            channelId,
            sourceProvider: "tngo_portal",
            automaticPublish: false,
            automaticSyndication: false,
          }),
          now.toISOString(),
          canonicalMode,
        ),
      channelAudit,
    ]);
  } catch (reason) {
    await multipart.abort().catch((error) => {
      if (
        !request.signal.aborted &&
        !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
      ) {
        const context = { request, jobId: uploadId };
        logError("studio.uploads.cleanup", error, context);
      }
    });
    const winner = await db
      .prepare(
        `
        SELECT id, target_media_id AS targetMediaId, intake_source AS intakeSource,
               manufacturer_name AS manufacturerName, title, filename,
               mime_type AS mimeType, byte_size AS byteSize,
               uploaded_bytes AS uploadedBytes, part_size AS partSize,
               total_parts AS totalParts, status,
               client_fingerprint_sha256 AS clientFingerprintSha256,
               initiation_request_sha256 AS initiationRequestSha256,
               expires_at AS expiresAt, origin_label AS originLabel,
               content_category AS contentCategory,
               (SELECT COUNT(*) FROM media_upload_parts mup WHERE mup.upload_id = media_uploads.id)
                 AS uploadedParts
        FROM media_uploads
        WHERE organization_id = ? AND initiated_by = ? AND idempotency_key = ?
        LIMIT 1
      `,
      )
      .bind(organizationId, actor, idempotencyKey)
      .first<Record<string, unknown>>();
    if (winner?.initiationRequestSha256 === initiationRequestSha256) {
      const { initiationRequestSha256: _, ...safeWinner } = winner;
      void _;
      return Response.json(
        { upload: safeWinner, replayed: true },
        { headers: { "cache-control": "no-store" } },
      );
    }
    if (
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    ) {
      const context = { request, status: 500, jobId: uploadId };
      logError("studio.uploads.reserve", reason, context);
    }
    throw reason;
  }

  return Response.json(
    {
      upload: {
        id: uploadId,
        targetMediaId: canonicalMediaId,
        canonicalMode,
        intakeSource: "tngo_portal",
        manufacturerName,
        title,
        filename,
        mimeType,
        byteSize,
        uploadedBytes: 0,
        clientFingerprintSha256,
        partSize: MEDIA_UPLOAD_PART_SIZE,
        totalParts,
        uploadedParts: [],
        status: "initiated",
        expiresAt: expiresAt.toISOString(),
        originLabel: "official_channel_submission",
        contentCategory,
      },
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
