import { getD1 } from "../../../../../../../../db";
import { requireBrandChannel } from "../../../../../../../../lib/server/brand-studio";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
  validStreamUid,
} from "../../../../../../../../lib/server/cloudflare-stream";
import { apiError } from "../../../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ slug: string; mediaId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { slug, mediaId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer", { sameOrigin: true });
  if (auth.response) return auth.response;

  const media = await getD1()
    .prepare(`
      SELECT asset.provider_asset_id AS providerAssetId
      FROM official_channel_media media
      JOIN media_uploads upload
        ON upload.organization_id = media.organization_id
       AND upload.channel_id = media.channel_id
       AND upload.target_media_id = media.id
       AND upload.asset_id = media.archive_asset_id
      JOIN media_assets asset
        ON asset.id = upload.asset_id
       AND asset.organization_id = upload.organization_id
      JOIN stream_direct_uploads direct
        ON direct.upload_id = upload.id
       AND direct.organization_id = upload.organization_id
       AND direct.channel_id = upload.channel_id
       AND direct.asset_id = asset.id
       AND direct.media_id = media.id
       AND direct.provider_asset_id = asset.provider_asset_id
      JOIN media_processing_jobs job
        ON job.asset_id = asset.id
       AND job.organization_id = asset.organization_id
       AND job.job_type = 'adaptive_package'
       AND job.provider = 'cloudflare_stream'
      JOIN official_channel_media_playback playback
        ON playback.media_id = media.id
       AND playback.playback_status = 'stream_ready'
       AND playback.source_kind = 'cloudflare_stream'
      WHERE media.id = ?
        AND media.organization_id = 'org_tngo'
        AND media.channel_id = ?
        AND media.media_kind = 'video'
        AND media.inclusion_status = 'included_private'
        AND media.release_status = 'draft_only'
        AND media.automatic_publish = 0
        AND media.automatic_syndication = 0
        AND asset.kind = 'stream_source'
        AND asset.status = 'ready'
        AND asset.archive_provider = 'cloudflare_stream'
        AND asset.video_provider = 'cloudflare_stream'
        AND asset.stream_access_policy = 'signed_required'
        AND upload.status = 'complete'
        AND upload.archive_verification_status = 'provider_managed'
        AND upload.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
        AND direct.provider = 'cloudflare_stream'
        AND direct.status = 'ready'
        AND job.status = 'ready'
      LIMIT 1
    `)
    .bind(mediaId, auth.channel.id)
    .first<{ providerAssetId: string }>();

  if (!media || !validStreamUid(media.providerAssetId)) {
    return apiError(
      "PRIVATE_MEDIA_NOT_PLAYABLE",
      "This private film is still being prepared.",
      404,
    );
  }

  try {
    const token = await createStreamPlaybackToken(media.providerAssetId);
    return Response.json(
      { kind: "stream_hls", manifestUrl: streamSignedHlsUrl(token) },
      {
        headers: {
          "cache-control": "private, no-store",
          "content-security-policy": "default-src 'none'",
          "referrer-policy": "no-referrer",
          "x-content-type-options": "nosniff",
        },
      },
    );
  } catch {
    return apiError(
      "PRIVATE_MEDIA_PLAYBACK_UNAVAILABLE",
      "This private film is temporarily unavailable.",
      503,
    );
  }
}
