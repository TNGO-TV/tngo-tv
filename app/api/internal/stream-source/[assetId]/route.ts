import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import { verifyStreamSourceSignature } from "../../../../../lib/server/cloudflare-stream";
import { apiError } from "../../../../../lib/server/request";
import { serveR2Range } from "../../../../../lib/server/r2-range";
import { getMediaBucket } from "../../../../../lib/server/storage";

type RouteContext = { params: Promise<{ assetId: string }> };

async function serve(request: Request, context: RouteContext, includeBody: boolean) {
  const { assetId } = await context.params;
  const url = new URL(request.url);
  const expiresAt = Number(url.searchParams.get("exp"));
  const signature = url.searchParams.get("sig") ?? "";
  if (!/^asset_[a-f0-9-]{20,80}$/i.test(assetId)) {
    return apiError("INVALID_STREAM_SOURCE", "The Stream source request is invalid.", 401);
  }

  let authorized = false;
  try {
    authorized = await verifyStreamSourceSignature(assetId, expiresAt, signature);
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.stream-source.serve", error, { request, status: 503 });
    return apiError("STREAM_SOURCE_UNAVAILABLE", "The Stream source is not configured.", 503);
  }
  if (!authorized) {
    return apiError(
      "INVALID_STREAM_SOURCE",
      "The Stream source request is invalid or expired.",
      401,
    );
  }

  const media = await getD1()
    .prepare(
      `
      SELECT ma.storage_key AS storageKey, ma.mime_type AS mimeType,
             mu.archive_etag AS archiveEtag, ma.byte_size AS byteSize
      FROM media_assets ma
      JOIN media_uploads mu
        ON mu.asset_id = ma.id AND mu.organization_id = ma.organization_id
      JOIN media_processing_jobs mpj
        ON mpj.asset_id = ma.id AND mpj.organization_id = ma.organization_id
       AND mpj.job_type = 'adaptive_package'
      JOIN official_channel_media ocm
        ON ocm.archive_asset_id = ma.id AND ocm.organization_id = ma.organization_id
       AND mu.target_media_id = ocm.id AND mu.channel_id = ocm.channel_id
      WHERE ma.id = ? AND ma.organization_id = 'org_tngo'
        AND ma.archive_provider = 'r2_owned' AND ma.storage_key IS NOT NULL
        AND mu.storage_key = ma.storage_key AND mu.byte_size = ma.byte_size AND ma.byte_size > 0
        AND mu.status = 'archive_validated'
        AND mu.archive_verification_status = 'verified'
        AND mu.archive_verified_at IS NOT NULL
        AND mu.rights_confirmed = 1
        AND mu.music_rights_status IN ('none', 'owned', 'licensed')
        AND mpj.provider = 'cloudflare_stream'
        AND mpj.status IN ('submitting', 'processing')
        AND ocm.media_kind = 'video'
        AND (
          (ocm.inclusion_status = 'included_private' AND ocm.release_status = 'draft_only')
          OR
          (ocm.inclusion_status = 'included_public' AND ocm.release_status = 'public_preview')
        )
        AND ocm.automatic_publish = 0
        AND ocm.automatic_syndication = 0
      LIMIT 1
    `,
    )
    .bind(assetId)
    .first<{ storageKey: string; mimeType: string; archiveEtag: string; byteSize: number }>();
  if (!media?.storageKey) {
    return apiError(
      "STREAM_SOURCE_NOT_AVAILABLE",
      "The approved private source is unavailable.",
      404,
    );
  }

  const bucket = getMediaBucket();
  try {
    const original = await bucket.head(media.storageKey);
    if (
      !original ||
      original.etag !== media.archiveEtag ||
      original.size !== media.byteSize ||
      original.customMetadata?.organization !== "org_tngo" ||
      original.customMetadata?.asset !== assetId
    )
      return apiError(
        "STREAM_ORIGINAL_MISSING_OR_CHANGED",
        "The independently retained source is missing or changed.",
        409,
      );
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.stream-source.serve", error, { request, status: 503 });
    return apiError("STREAM_SOURCE_UNAVAILABLE", "The retained source could not be checked.", 503);
  }
  return serveR2Range({
    request,
    bucket,
    storageKey: media.storageKey,
    mimeType: media.mimeType,
    includeBody,
    cacheControl: "private, no-store",
    headContentRange: true,
    expectedEtag: media.archiveEtag,
  });
}

export function GET(request: Request, context: RouteContext) {
  return serve(request, context, true);
}

export function HEAD(request: Request, context: RouteContext) {
  return serve(request, context, false);
}
