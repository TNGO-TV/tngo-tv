import { logError } from "../../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../../db";
import { requireBrandChannel } from "../../../../../../../../lib/server/brand-studio";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
  validStreamUid,
} from "../../../../../../../../lib/server/cloudflare-stream";
import { apiError } from "../../../../../../../../lib/server/request";
import { issueMuxPlayback } from "../../../../../../../../lib/server/mux-playback";

type RouteContext = { params: Promise<{ slug: string; mediaId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { slug, mediaId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer", { sameOrigin: true });
  if (auth.response) return auth.response;

  const mux = await getD1()
    .prepare(
      `SELECT asset.id AS assetId FROM official_channel_media media
    JOIN media_assets asset ON asset.id=media.archive_asset_id AND asset.organization_id=media.organization_id
    JOIN media_uploads upload ON upload.target_media_id=media.id AND upload.channel_id=media.channel_id AND upload.organization_id=media.organization_id AND upload.asset_id=asset.id
    JOIN media_asset_mux_playback mux ON mux.asset_id=asset.id AND mux.organization_id=asset.organization_id AND mux.mux_asset_id=asset.provider_asset_id
    JOIN official_channel_media_playback playback ON playback.media_id=media.id AND playback.source_kind='mux' AND playback.playback_status='stream_ready'
    WHERE media.id=? AND media.organization_id='org_tngo' AND media.channel_id=? AND media.media_kind='video'
    AND media.inclusion_status IN ('included_private','included_public') AND media.release_status IN ('draft_only','public_preview')
    AND media.automatic_publish=0 AND media.automatic_syndication=0 AND asset.video_provider='mux' AND asset.status='ready'
    AND asset.kind='video_master' AND asset.archive_provider='r2_owned' AND asset.stream_access_policy='signed_required'
    AND upload.status='archive_validated' AND upload.archive_verification_status='verified' AND upload.archive_verified_at IS NOT NULL
    AND upload.rights_confirmed=1 AND upload.music_rights_status IN ('none','owned','licensed')
    AND mux.status='ready' AND mux.playback_policy='signed' LIMIT 1`,
    )
    .bind(mediaId, auth.channel.id)
    .first<{ assetId: string }>();
  if (mux) {
    try {
      const manifestUrl = await issueMuxPlayback(getD1(), mux.assetId);
      if (!manifestUrl) throw new Error("MUX_PLAYBACK_UNAVAILABLE");
      return Response.json(
        { kind: "stream_hls", manifestUrl },
        {
          headers: {
            "cache-control": "private, no-store",
            "content-security-policy": "default-src 'none'",
            "referrer-policy": "no-referrer",
            "x-content-type-options": "nosniff",
          },
        },
      );
    } catch (error) {
      if (
        !request.signal.aborted &&
        !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
      )
        logError("studio.official-media.playback-post", error, { request, status: 503 });
      return apiError(
        "PRIVATE_MEDIA_PLAYBACK_UNAVAILABLE",
        "This private film is temporarily unavailable.",
        503,
      );
    }
  }

  const media = await getD1()
    .prepare(
      `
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
        AND (
          (media.inclusion_status = 'included_private' AND media.release_status = 'draft_only')
          OR
          (media.inclusion_status = 'included_public' AND media.release_status = 'public_preview')
        )
        AND media.automatic_publish = 0
        AND media.automatic_syndication = 0
        AND asset.status = 'ready'
        AND asset.video_provider = 'cloudflare_stream'
        AND asset.stream_access_policy = 'signed_required'
        AND upload.rights_confirmed = 1
        AND upload.music_rights_status IN ('none', 'owned', 'licensed')
        AND job.status = 'ready'
        AND (
          (
            asset.kind = 'video_master'
            AND asset.archive_provider = 'r2_owned'
            AND upload.status = 'archive_validated'
            AND upload.archive_verification_status = 'verified'
            AND upload.archive_verified_at IS NOT NULL
          )
          OR
          (
            asset.kind = 'stream_source'
            AND asset.archive_provider = 'cloudflare_stream'
            AND upload.status = 'complete'
            AND upload.archive_verification_status = 'provider_managed'
            AND EXISTS (
              SELECT 1 FROM stream_direct_uploads direct
              WHERE direct.upload_id = upload.id
                AND direct.organization_id = upload.organization_id
                AND direct.channel_id = upload.channel_id
                AND direct.asset_id = asset.id
                AND direct.media_id = media.id
                AND direct.provider_asset_id = asset.provider_asset_id
                AND direct.provider = 'cloudflare_stream'
                AND direct.status = 'ready'
                AND upload.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
            )
          )
        )
      LIMIT 1
    `,
    )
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
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.official-media.playback-post", error, { request, status: 503 });
    return apiError(
      "PRIVATE_MEDIA_PLAYBACK_UNAVAILABLE",
      "This private film is temporarily unavailable.",
      503,
    );
  }
}
