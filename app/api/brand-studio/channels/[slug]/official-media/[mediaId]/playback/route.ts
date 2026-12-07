import { logError } from "../../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../../db";
import { requireBrandChannel } from "../../../../../../../../lib/server/brand-studio";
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
  if (!mux)
    return apiError(
      "PRIVATE_MEDIA_NOT_PLAYABLE",
      "This private film is still being prepared.",
      404,
    );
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
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("studio.official-media.playback-post", error, { request, status: 503 });
    return apiError(
      "PRIVATE_MEDIA_PLAYBACK_UNAVAILABLE",
      "This private film is temporarily unavailable.",
      503,
    );
  }
}
