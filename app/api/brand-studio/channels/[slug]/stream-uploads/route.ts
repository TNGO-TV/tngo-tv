import { logError } from "../../../../../../lib/server/log";
import { requireOriginalReceipt } from "../../../../../../lib/server/media-originals";
import { submitOriginalToStream } from "../../../../../../lib/server/video-provider-adapters";
import { getD1 } from "../../../../../../db";
import {
  videoUploadProblem,
  uploadStandardProblem,
} from "../../../../../../lib/domain/upload-standard";
import {
  MEDIA_UPLOAD_MAX_BYTES,
  MEDIA_UPLOAD_MAX_PARTS,
  isAcceptedVideo,
  isMediaContentCategory,
  parseModelNames,
  safeFilename,
} from "../../../../../../lib/domain/media-intake";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import {
  assertStreamProviderConfigured,
  STREAM_ALLOWED_ORIGINS,
} from "../../../../../../lib/server/cloudflare-stream";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ slug: string }> };

type DirectUploadInput = {
  format?: string;
  originalId?: string;
  channelId?: string;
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
  durationSeconds?: number;
  width?: number | null;
  height?: number | null;
  orientation?: string;
};

type ExistingDirectUpload = {
  id: string;
  assetId: string;
  mediaId: string;
  title: string;
  filename: string;
  byteSize: number;
  clientFingerprintSha256: string;
  initiationRequestSha256: string;
  uploadStatus: string;
  directStatus: string;
  providerAssetId: string;
  uploadUrl: string;
  expiresAt: string;
};

const TUS_CHUNK_SIZE = 52_428_800;
const DIRECT_UPLOAD_MAX_DURATION_SECONDS = 14_400;

function publicUpload(upload: ExistingDirectUpload, canonicalMetadataReused = false) {
  return {
    id: upload.id,
    assetId: upload.assetId,
    mediaId: upload.mediaId,
    title: upload.title,
    filename: upload.filename,
    byteSize: Number(upload.byteSize),
    clientFingerprintSha256: upload.clientFingerprintSha256,
    status: upload.directStatus,
    providerAssetId: upload.providerAssetId,
    uploadUrl: upload.uploadUrl,
    expiresAt: upload.expiresAt,
    chunkSize: TUS_CHUNK_SIZE,
    transferComplete: new Set(["processing", "ready"]).has(upload.directStatus),
    canonicalMetadataReused,
  };
}

async function findExisting(
  db: D1Database,
  actor: string,
  channelId: string,
  idempotencyKey: string,
) {
  return db
    .prepare(
      `
      SELECT mu.id, mu.asset_id AS assetId, mu.target_media_id AS mediaId,
             mu.title, mu.filename, mu.byte_size AS byteSize,
             mu.client_fingerprint_sha256 AS clientFingerprintSha256,
             mu.initiation_request_sha256 AS initiationRequestSha256,
             mu.status AS uploadStatus, direct.status AS directStatus,
             direct.provider_asset_id AS providerAssetId,
             direct.upload_url AS uploadUrl, direct.expires_at AS expiresAt
      FROM media_uploads mu
      JOIN stream_direct_uploads direct
        ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
      WHERE mu.organization_id = 'org_tngo' AND mu.initiated_by = ?
        AND mu.channel_id = ? AND mu.idempotency_key = ?
      LIMIT 1
    `,
    )
    .bind(actor, channelId, idempotencyKey)
    .first<ExistingDirectUpload>();
}

async function findRecoverable(
  db: D1Database,
  actor: string,
  channelId: string,
  clientFingerprintSha256: string,
  filename: string,
  byteSize: number,
) {
  return db
    .prepare(
      `
      SELECT mu.id, mu.asset_id AS assetId, mu.target_media_id AS mediaId,
             mu.title, mu.filename, mu.byte_size AS byteSize,
             mu.client_fingerprint_sha256 AS clientFingerprintSha256,
             mu.initiation_request_sha256 AS initiationRequestSha256,
             mu.status AS uploadStatus, direct.status AS directStatus,
             direct.provider_asset_id AS providerAssetId,
             direct.upload_url AS uploadUrl, direct.expires_at AS expiresAt
      FROM media_uploads mu
      JOIN stream_direct_uploads direct
        ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
      WHERE mu.organization_id = 'org_tngo' AND mu.initiated_by = ?
        AND mu.channel_id = ? AND mu.client_fingerprint_sha256 = ?
        AND mu.filename = ? AND mu.byte_size = ?
        AND (direct.status IN ('processing', 'ready') OR direct.expires_at > ?)
        AND direct.status IN ('provisioned', 'transferring', 'processing', 'ready')
      ORDER BY direct.created_at DESC
      LIMIT 1
    `,
    )
    .bind(actor, channelId, clientFingerprintSha256, filename, byteSize, new Date().toISOString())
    .first<ExistingDirectUpload>();
}

export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor");
  if (auth.response) return auth.response;
  const channelWide = auth.channel.role === "owner" || auth.channel.role === "brand_admin";
  const result = await getD1()
    .prepare(
      `
      SELECT upload.id, upload.title, upload.filename,
             upload.byte_size AS byteSize, upload.initiated_by AS initiatedBy,
             direct.status, direct.created_at AS createdAt,
             direct.expires_at AS expiresAt
      FROM media_uploads upload
      JOIN stream_direct_uploads direct
        ON direct.upload_id = upload.id
       AND direct.organization_id = upload.organization_id
       AND direct.channel_id = upload.channel_id
      JOIN official_channel_media media
        ON media.id = direct.media_id
       AND media.organization_id = direct.organization_id
       AND media.channel_id = direct.channel_id
       AND media.archive_asset_id = direct.asset_id
      WHERE upload.organization_id = 'org_tngo'
        AND upload.channel_id = ?
        AND upload.status IN ('initiated', 'uploading', 'aborting')
        AND direct.status IN ('provisioned', 'transferring')
        AND direct.expires_at > ?
        AND media.inclusion_status = 'included_private'
        AND media.release_status = 'draft_only'
        AND media.automatic_publish = 0
        AND media.automatic_syndication = 0
        AND (? = 1 OR upload.initiated_by = ?)
      ORDER BY direct.created_at DESC
      LIMIT 50
    `,
    )
    .bind(auth.channel.id, new Date().toISOString(), channelWide ? 1 : 0, auth.principal.actor)
    .all<{
      id: string;
      title: string;
      filename: string;
      byteSize: number;
      initiatedBy: string;
      status: string;
      createdAt: string;
      expiresAt: string;
    }>();
  return Response.json(
    {
      uploads: result.results.map((upload) => ({
        ...upload,
        initiatedBy: channelWide ? upload.initiatedBy : undefined,
      })),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  const { actor, organizationId } = auth.principal;
  const db = getD1();
  const logContext: { request: Request; jobId?: string } = { request };
  try {
    assertStreamProviderConfigured();
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.stream-uploads.post", error, { ...logContext, status: 503 });
    return apiError(
      "STREAM_PROVIDER_NOT_CONFIGURED",
      "Private Cloudflare Stream intake is not fully configured. No transfer was opened.",
      503,
    );
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return apiError(
      "IDEMPOTENCY_KEY_REQUIRED",
      "A 16 to 128 character upload idempotency key is required.",
    );
  }

  try {
    const payload = await readBoundedJson<DirectUploadInput>(request);
    if (payload.channelId?.trim() && payload.channelId.trim() !== auth.channel.id) {
      throw new BrandStudioInputError(
        "CHANNEL_FORBIDDEN",
        "This upload is outside your channel workspace.",
        403,
      );
    }

    const channelRow = await db
      .prepare(
        `
        SELECT workspace.terms_version AS termsVersion,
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
        WHERE channel.organization_id = 'org_tngo' AND channel.id = ?
        LIMIT 1
      `,
      )
      .bind(auth.channel.id)
      .first<{
        termsVersion: string;
        officialChannelDisclosure: string;
        relationshipDisclosure: string;
      }>();
    if (!channelRow) {
      throw new BrandStudioInputError(
        "CHANNEL_WORKSPACE_REQUIRED",
        "This channel does not have an active TNGO Studio workspace.",
        409,
      );
    }

    const title = payload.title?.trim() ?? "";
    const synopsis = payload.synopsis?.trim() ?? "";
    const contentCategory = payload.contentCategory?.trim() ?? "";
    const language = payload.language?.trim().toLowerCase() || "en";
    const rightsOwner = payload.rightsOwner?.trim() ?? "";
    const territory = payload.territory?.trim().toLowerCase() || "worldwide";
    const commercialDisclosure = [
      channelRow.officialChannelDisclosure,
      channelRow.relationshipDisclosure,
    ]
      .filter(Boolean)
      .join(" ");
    const canDeclareRights = auth.channel.role === "owner" || auth.channel.role === "brand_admin";
    const rightsConfirmed = canDeclareRights && payload.rightsConfirmed === true;
    const publicReleaseConfirmed = canDeclareRights && payload.publicReleaseConfirmed === true;
    const requestedMusicStatus = payload.musicRightsStatus?.trim().toLowerCase() ?? "unconfirmed";
    const musicRightsStatus = canDeclareRights ? requestedMusicStatus : "unconfirmed";
    const filename = safeFilename(payload.filename?.trim() ?? "");
    const mimeType = payload.mimeType?.trim().toLowerCase() ?? "";
    const byteSize = Number(payload.byteSize);
    const measuredDurationSeconds = Number(payload.durationSeconds);
    const width = payload.width == null ? null : Number(payload.width);
    const height = payload.height == null ? null : Number(payload.height);
    const orientation = payload.orientation?.trim().toLowerCase() ?? "";
    const clientFingerprintSha256 = payload.clientFingerprintSha256?.trim().toLowerCase() ?? "";
    const modelNames = parseModelNames(payload.modelNames);

    if (!title || !contentCategory || !rightsOwner) {
      throw new BrandStudioInputError(
        "REQUIRED_METADATA_MISSING",
        "Title, category and rights owner are required.",
      );
    }
    if (
      title.length > 160 ||
      synopsis.length > 4_000 ||
      rightsOwner.length > 160 ||
      language.length > 12 ||
      territory.length > 80 ||
      commercialDisclosure.length > 2_000
    ) {
      throw new BrandStudioInputError(
        "FIELD_TOO_LONG",
        "One or more media fields exceed their maximum length.",
      );
    }
    if (!isMediaContentCategory(contentCategory)) {
      throw new BrandStudioInputError(
        "INVALID_CONTENT_CATEGORY",
        "Select a supported channel-content category.",
      );
    }
    if (!new Set(["none", "owned", "licensed", "unconfirmed"]).has(musicRightsStatus)) {
      throw new BrandStudioInputError(
        "INVALID_MUSIC_RIGHTS",
        "Select a valid music-rights status.",
      );
    }
    if (!Number.isSafeInteger(byteSize) || byteSize <= 0 || byteSize > MEDIA_UPLOAD_MAX_BYTES) {
      throw new BrandStudioInputError(
        "INVALID_FILE_SIZE",
        "The video must be larger than zero bytes and no larger than 20 GiB.",
      );
    }
    if (!isAcceptedVideo(filename, mimeType)) {
      throw new BrandStudioInputError(
        "UNSUPPORTED_VIDEO",
        "Use an original MP4, MOV, WebM or MKV video master.",
      );
    }
    if (filename.toLowerCase().endsWith(".m4v") || mimeType === "video/x-m4v") {
      throw new BrandStudioInputError(
        "UNSUPPORTED_STREAM_VIDEO",
        "Cloudflare Stream does not guarantee M4V input. Export this original as MP4 or MOV before upload.",
      );
    }
    if (
      !Number.isFinite(measuredDurationSeconds) ||
      measuredDurationSeconds <= 0 ||
      measuredDurationSeconds > DIRECT_UPLOAD_MAX_DURATION_SECONDS
    ) {
      throw new BrandStudioInputError(
        "INVALID_VIDEO_DURATION",
        "Enter the film runtime. Studio accepts private films up to four hours.",
      );
    }
    const durationSeconds = Math.ceil(measuredDurationSeconds);
    const reservedDurationSeconds = Math.min(
      DIRECT_UPLOAD_MAX_DURATION_SECONDS,
      Math.max(60, Math.ceil(durationSeconds * 1.1) + 30),
    );
    if (!new Set(["landscape", "portrait", "square"]).has(orientation)) {
      throw new BrandStudioInputError(
        "INVALID_VIDEO_ORIENTATION",
        "Choose whether this film is landscape, portrait or square.",
      );
    }
    if (
      (width === null) !== (height === null) ||
      (width !== null && (!Number.isSafeInteger(width) || width <= 0)) ||
      (height !== null && (!Number.isSafeInteger(height) || height <= 0))
    ) {
      throw new BrandStudioInputError(
        "INVALID_VIDEO_DIMENSIONS",
        "The inspected video dimensions are invalid.",
      );
    }
    if (width !== null && height !== null) {
      const measuredOrientation =
        width === height ? "square" : width > height ? "landscape" : "portrait";
      if (orientation !== measuredOrientation) {
        throw new BrandStudioInputError(
          "VIDEO_ORIENTATION_MISMATCH",
          "The selected format does not match the inspected video dimensions.",
        );
      }
    }
    if (payload.format !== undefined && payload.format !== "film" && payload.format !== "story") {
      throw new BrandStudioInputError("INVALID_UPLOAD_FORMAT", "Choose Film or Story.");
    }
    const standardProblem = payload.format
      ? uploadStandardProblem(
          payload.format as "film" | "story",
          width,
          height,
          measuredDurationSeconds,
        )
      : videoUploadProblem(width, height, measuredDurationSeconds);
    if (standardProblem) {
      throw new BrandStudioInputError("UPLOAD_STANDARD_REJECTED", standardProblem);
    }
    const durationMs = Math.round(measuredDurationSeconds * 1000);
    if (!/^[a-f0-9]{64}$/.test(clientFingerprintSha256)) {
      throw new BrandStudioInputError(
        "INVALID_RESUME_FINGERPRINT",
        "The video resume fingerprint is missing or invalid.",
      );
    }
    const totalParts = Math.ceil(byteSize / TUS_CHUNK_SIZE);
    if (totalParts > MEDIA_UPLOAD_MAX_PARTS) {
      throw new BrandStudioInputError(
        "TOO_MANY_UPLOAD_PARTS",
        "The video exceeds the resumable-upload limit.",
      );
    }

    const original = await requireOriginalReceipt(
      payload.originalId,
      { organizationId, kind: "channel", id: auth.channel.id, actor },
      { filename, byteSize, fingerprint: clientFingerprintSha256 },
    );

    const initiationRequestSha256 = await sha256Hex(
      JSON.stringify({
        originalId: original.original_id,
        uploadTransport: "verified_original_copy",
        channelId: auth.channel.id,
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
        durationSeconds,
        reservedDurationSeconds,
        width,
        height,
        orientation,
      }),
    );

    const retainedChannelId = auth.channel.id;
    async function retainedReplayMatches(assetId: string) {
      const linked = await db
        .prepare(
          "SELECT original_id FROM media_original_deliveries WHERE asset_id=? AND organization_id=? AND provider='cloudflare_stream'",
        )
        .bind(assetId, organizationId)
        .first<{ original_id: string }>();
      // Existing legacy TUS sessions remain resumable and are still listed as original-retention gaps.
      if (!linked) return true;
      const saved = await requireOriginalReceipt(
        linked.original_id,
        { organizationId, kind: "channel", id: retainedChannelId, actor },
        { filename, byteSize, fingerprint: clientFingerprintSha256 },
      );
      return (
        saved.checksum_algorithm === original.checksum_algorithm &&
        saved.checksum === original.checksum
      );
    }

    const existing = await findExisting(db, actor, auth.channel.id, idempotencyKey);
    if (existing) {
      if (
        existing.clientFingerprintSha256 !== clientFingerprintSha256 ||
        existing.filename !== filename ||
        Number(existing.byteSize) !== byteSize ||
        !(await retainedReplayMatches(existing.assetId))
      ) {
        throw new BrandStudioInputError(
          "IDEMPOTENCY_CONFLICT",
          "This upload retry key belongs to a different original film.",
          409,
        );
      }
      if (
        existing.directStatus === "expired" ||
        (new Date(existing.expiresAt).getTime() <= Date.now() &&
          !new Set(["processing", "ready"]).has(existing.directStatus))
      ) {
        throw new BrandStudioInputError(
          "DIRECT_UPLOAD_EXPIRED",
          "This resumable link expired. Start the file again to create a fresh private transfer.",
          409,
        );
      }
      if (existing.directStatus === "provider_error") {
        throw new BrandStudioInputError(
          "DIRECT_PROCESSING_FAILED",
          "Cloudflare received this film but could not prepare it. Start the file again to create a fresh private transfer.",
          409,
        );
      }
      return Response.json(
        {
          upload: publicUpload(
            existing,
            existing.initiationRequestSha256 !== initiationRequestSha256,
          ),
          replayed: true,
        },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    const recoverable = await findRecoverable(
      db,
      actor,
      auth.channel.id,
      clientFingerprintSha256,
      filename,
      byteSize,
    );
    if (recoverable && (await retainedReplayMatches(recoverable.assetId))) {
      return Response.json(
        {
          upload: publicUpload(
            recoverable,
            recoverable.initiationRequestSha256 !== initiationRequestSha256,
          ),
          replayed: true,
          recovered: true,
        },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    const now = new Date();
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
        WHERE organization_id = 'org_tngo'
      `,
      )
      .bind(actor, now.toISOString(), now.toISOString(), dayAgo)
      .first<{
        activeUser: number | null;
        activeOrganization: number | null;
        dailyBytes: number | null;
      }>();
    if (Number(quota?.activeUser ?? 0) >= 3 || Number(quota?.activeOrganization ?? 0) >= 10) {
      throw new BrandStudioInputError(
        "ACTIVE_UPLOAD_LIMIT_REACHED",
        "Three files are already transferring. Studio will continue the queue as each transfer finishes.",
        429,
      );
    }
    if (Number(quota?.dailyBytes ?? 0) + byteSize > 100 * 1024 * 1024 * 1024) {
      throw new BrandStudioInputError(
        "DAILY_UPLOAD_LIMIT_REACHED",
        "The 24-hour channel upload limit is reached.",
        429,
      );
    }

    const uploadId = `upload_${crypto.randomUUID()}`;
    logContext.jobId = uploadId;
    let assetId = `asset_${await sha256Hex(JSON.stringify({ organizationId, actor, channelId: auth.channel.id, idempotencyKey }))}`;
    const mediaId = `official_media_${crypto.randomUUID().replaceAll("-", "")}`;

    const directId = `stream_direct_${crypto.randomUUID()}`;
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    let provisioned;
    try {
      const accepted = await submitOriginalToStream({
        originalId: original.original_id,
        scope: { organizationId, kind: "channel", id: auth.channel.id, actor },
        assetId,
        filename,
        byteSize,
        fingerprint: clientFingerprintSha256,
        sourceOrigin: new URL(request.url).origin,
      });
      assetId = accepted.assetId;
      provisioned = {
        uid: accepted.uid,
        expiresAt,
        uploadUrl: new URL(
          `/api/internal/original-source/${original.original_id}`,
          request.url,
        ).toString(),
      };
    } catch (reason) {
      if (reason instanceof BrandStudioInputError) {
        const failureResponse = brandStudioError(reason);
        if (
          failureResponse.status >= 500 &&
          !request.signal.aborted &&
          !(
            reason instanceof Error &&
            (reason.name === "AbortError" || reason.name === "SyntaxError")
          )
        )
          logError("studio.stream-uploads.post", reason, {
            ...logContext,
            status: failureResponse.status,
          });
        return failureResponse;
      }
      const code =
        reason instanceof Error && /^STREAM_[A-Z0-9_]{3,80}$/.test(reason.message)
          ? reason.message
          : "STREAM_DIRECT_REQUEST_FAILED";
      if (
        !request.signal.aborted &&
        !(
          reason instanceof Error &&
          (reason.name === "AbortError" || reason.name === "SyntaxError")
        )
      )
        logError("studio.stream-uploads.post", reason, { ...logContext, status: 503 });
      return apiError(
        code,
        "Cloudflare Stream could not open the private resumable transfer. Your original is retained; inspect the saved reservation before retrying.",
        503,
      );
    }

    const jobId = `processing_${assetId}_adaptive_package`;
    logContext.jobId = jobId;
    const timestamp = now.toISOString();
    const sourceKey = `stream-direct/${organizationId}/${assetId}`;
    const rightsDeclaration = JSON.stringify({
      termsVersion: channelRow.termsVersion,
      originLabel: "official_channel_submission",
      manufacturerName: auth.channel.name,
      rightsOwner,
      channelId: auth.channel.id,
      mediaId,
      uploadId,
      filename,
      byteSize,
      durationSeconds,
      reservedDurationSeconds,
      width,
      height,
      orientation,
      clientFingerprintSha256,
      actorRole: auth.channel.role,
      rightsConfirmed,
      musicRightsStatus,
      publicReleaseConfirmed,
      territory,
      commercialDisclosure,
      uploadTransport: "verified_original_copy",
      automaticPublish: false,
      automaticSyndication: false,
      declaredBy: actor,
      declaredAt: timestamp,
    });
    const rightsDeclarationSha256 = await sha256Hex(rightsDeclaration);
    const channelAudit = await channelAuditStatement(db, {
      actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "official_media.direct_stream_upload_started",
      entityType: "media_upload",
      entityId: uploadId,
      request,
      payload: {
        mediaId,
        assetId,
        providerAssetId: provisioned.uid,
        filename,
        byteSize,
        uploadTransport: "verified_original_copy",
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
               video_provider, provider_asset_id, stream_access_policy,
               filename, mime_type, byte_size, duration_ms, created_by, created_at, updated_at)
            VALUES (?, 'org_tngo', 'stream_source', 'uploading', 'cloudflare_stream', ?,
                    'cloudflare_stream', ?, 'signed_required', ?, ?, ?, ?, ?, ?, ?)
          `,
          )
          .bind(
            assetId,
            sourceKey,
            provisioned.uid,
            filename,
            mimeType,
            byteSize,
            durationMs,
            actor,
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO official_channel_media
              (id, organization_id, channel_id, source_provider, source_file_id,
               source_path, title, description, media_kind, mime_type, byte_size,
               width, height, orientation, duration_ms,
               collection, archive_asset_id, inclusion_status, release_status,
               automatic_publish, automatic_syndication, sort_order, created_at, updated_at)
            VALUES (?, 'org_tngo', ?, 'tngo_portal', ?, ?, ?, ?, 'video', ?, ?, ?, ?, ?, ?,
                    'Channel Studio uploads', ?, 'included_private', 'draft_only', 0, 0,
                    (SELECT COALESCE(MAX(sort_order), 0) + 10
                     FROM official_channel_media
                     WHERE organization_id = 'org_tngo' AND channel_id = ?),
                    ?, ?)
          `,
          )
          .bind(
            mediaId,
            auth.channel.id,
            provisioned.uid,
            `cloudflare-stream://${provisioned.uid}`,
            title,
            synopsis,
            mimeType,
            byteSize,
            width,
            height,
            orientation,
            durationMs,
            assetId,
            auth.channel.id,
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO official_channel_media_playback
              (media_id, playback_status, preview_path, source_kind, version, created_at, updated_at)
            VALUES (?, 'stream_processing', NULL, 'cloudflare_stream', 1, ?, ?)
          `,
          )
          .bind(mediaId, timestamp, timestamp),
        db
          .prepare(
            `
            INSERT INTO media_uploads
              (id, organization_id, channel_id, target_media_id, asset_id, initiated_by,
               intake_source, idempotency_key, initiation_request_sha256,
               manufacturer_name, title, synopsis, origin_label, content_category,
               model_names_json, language, rights_owner, rights_confirmed,
               music_rights_status, territory, commercial_disclosure, public_release_confirmed,
               filename, mime_type, byte_size, client_fingerprint_sha256,
               part_size, total_parts, uploaded_bytes, storage_key, provider_upload_id,
               status, archive_verification_status, expires_at, version, created_at, updated_at)
            VALUES (?, 'org_tngo', ?, ?, ?, ?, 'tngo_portal', ?, ?, ?, ?, ?,
                    'official_channel_submission', ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, 0, ?, ?, 'uploading', 'provider_managed', ?, 1, ?, ?)
          `,
          )
          .bind(
            uploadId,
            auth.channel.id,
            mediaId,
            assetId,
            actor,
            idempotencyKey,
            initiationRequestSha256,
            auth.channel.name,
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
            TUS_CHUNK_SIZE,
            totalParts,
            sourceKey,
            `stream-tus:${provisioned.uid}`,
            expiresAt,
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO stream_direct_uploads
              (id, organization_id, channel_id, upload_id, asset_id, media_id,
               provider, provider_asset_id, upload_url, upload_length,
                reserved_duration_seconds, status, expires_at, version, created_at, updated_at)
            VALUES (?, 'org_tngo', ?, ?, ?, ?, 'cloudflare_stream', ?, ?, ?,
                    ?, 'processing', ?, 1, ?, ?)
          `,
          )
          .bind(
            directId,
            auth.channel.id,
            uploadId,
            assetId,
            mediaId,
            provisioned.uid,
            provisioned.uploadUrl,
            byteSize,
            reservedDurationSeconds,
            provisioned.expiresAt,
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO media_processing_jobs
              (id, organization_id, asset_id, job_type, provider, status,
               input_storage_key, output_prefix, profile_json, attempts,
               requested_by, created_at, updated_at)
            VALUES (?, 'org_tngo', ?, 'adaptive_package', 'cloudflare_stream', 'processing',
                    ?, ?, ?, 1, ?, ?, ?)
          `,
          )
          .bind(
            jobId,
            assetId,
            sourceKey,
            `cloudflare-stream/${provisioned.uid}`,
            JSON.stringify({
              schemaVersion: 1,
              transport: "verified_original_copy",
              originalId: original.original_id,
              originalChecksum: original.checksum,
              originalChecksumAlgorithm: original.checksum_algorithm,
              providerAssetId: provisioned.uid,
              privatePlayback: true,
              allowedOrigins: STREAM_ALLOWED_ORIGINS,
              measuredDurationSeconds: durationSeconds,
              maxDurationSeconds: reservedDurationSeconds,
              automaticPublish: false,
              automaticSyndication: false,
            }),
            actor,
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO media_rights_declarations
              (id, organization_id, upload_id, declaration_version, terms_version,
               declarant_email, declaration_json, declaration_sha256, created_at)
            VALUES (?, 'org_tngo', ?, 1, ?, ?, ?, ?, ?)
          `,
          )
          .bind(
            `rights_${crypto.randomUUID()}`,
            uploadId,
            channelRow.termsVersion,
            actor,
            rightsDeclaration,
            rightsDeclarationSha256,
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO media_asset_events
              (id, organization_id, asset_id, upload_id, from_status, to_status,
               actor_email, reason_code, payload_json, created_at)
            VALUES (?, 'org_tngo', ?, ?, NULL, 'uploading', ?,
                    'stream_tus_provisioned', ?, ?)
          `,
          )
          .bind(
            `asset_event_${crypto.randomUUID()}`,
            assetId,
            uploadId,
            actor,
            JSON.stringify({
              provider: "cloudflare_stream",
              providerAssetId: provisioned.uid,
              byteSize,
              durationSeconds,
              reservedDurationSeconds,
              chunkSize: TUS_CHUNK_SIZE,
              totalParts,
            }),
            timestamp,
          ),
        db
          .prepare(
            `
            INSERT INTO audit_events
              (id, organization_id, actor_email, action, entity_type, entity_id,
               request_id, payload_json, created_at)
            VALUES (?, 'org_tngo', ?, 'media.stream_direct.provisioned',
                    'media_upload', ?, ?, ?, ?)
          `,
          )
          .bind(
            `audit_${crypto.randomUUID()}`,
            actor,
            uploadId,
            requestId(request),
            JSON.stringify({
              assetId,
              mediaId,
              channelId: auth.channel.id,
              providerAssetId: provisioned.uid,
              automaticPublish: false,
              automaticSyndication: false,
            }),
            timestamp,
          ),
        channelAudit,
      ]);
    } catch (reason) {
      // Retain the accepted provider receipt and original on a database failure.
      // A retry reconciles this exact reservation; it must not create or delete another provider asset.
      const raced = await findExisting(db, actor, auth.channel.id, idempotencyKey);
      if (raced?.initiationRequestSha256 === initiationRequestSha256) {
        return Response.json(
          {
            upload: publicUpload(raced, raced.initiationRequestSha256 !== initiationRequestSha256),
            replayed: true,
          },
          { headers: { "cache-control": "private, no-store" } },
        );
      }
      throw reason;
    }

    return Response.json(
      {
        upload: publicUpload({
          id: uploadId,
          assetId,
          mediaId,
          title,
          filename,
          byteSize,
          clientFingerprintSha256,
          initiationRequestSha256,
          uploadStatus: "uploading",
          directStatus: "processing",
          providerAssetId: provisioned.uid,
          uploadUrl: provisioned.uploadUrl,
          expiresAt: provisioned.expiresAt,
        }),
        replayed: false,
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.stream-uploads.post", reason, {
        ...logContext,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
