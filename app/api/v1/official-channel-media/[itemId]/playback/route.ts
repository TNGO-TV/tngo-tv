import { logError } from "../../../../../../lib/server/log";
import { isExcludedMarketingVideo } from "../../../../../../lib/domain/original-video-selection";
import { getD1 } from "../../../../../../db";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
import { apiError } from "../../../../../../lib/server/request";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";

type RouteContext = { params: Promise<{ itemId: string }> };

export async function findPlayableOfficialFilm(itemId: string) {
  const media = await getD1()
    .prepare(
      `
      SELECT ma.provider_asset_id AS providerAssetId, ma.video_provider AS videoProvider, ma.id AS assetId, c.id AS channelId, c.slug AS channelSlug, ocm.id, ocm.source_path AS sourcePath, ocm.title AS sourceFilename, ma.filename AS archiveFilename, ma.sha256 AS archiveSha256
      FROM official_channel_media ocm
      LEFT JOIN official_channel_video_details details ON details.media_id=ocm.id AND details.organization_id=ocm.organization_id AND details.channel_id=ocm.channel_id
      JOIN channels c
        ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
       AND c.channel_type = 'manufacturer'
       AND c.verification_status = 'verified'
       AND c.publishing_status = 'active'
      JOIN official_channel_media_playback playback
       ON playback.media_id = ocm.id
       AND playback.playback_status = 'stream_ready'
       AND playback.source_kind IN ('cloudflare_stream', 'mux')
      JOIN media_assets ma
       ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
       AND ma.status = 'ready' AND ma.video_provider = playback.source_kind
       AND ma.stream_access_policy = 'signed_required'
       AND ma.provider_asset_id IS NOT NULL
      JOIN media_uploads upload
       ON upload.organization_id = ocm.organization_id
       AND upload.channel_id = ocm.channel_id
       AND upload.target_media_id = ocm.id
       AND upload.asset_id = ocm.archive_asset_id
       AND upload.rights_confirmed = 1
       AND upload.public_release_confirmed = 1
       AND upload.music_rights_status IN ('none', 'owned', 'licensed')
      JOIN verified_studio_video_slots slot ON slot.asset_id=ma.id AND slot.slot=CASE WHEN details.video_format='short_form' THEN 'story' ELSE 'film' END
      WHERE ocm.id = ? AND ocm.organization_id = 'org_tngo'
        AND ocm.media_kind = 'video'
        AND ocm.inclusion_status = 'included_public'
        AND ocm.release_status = 'public_preview'
        AND ocm.public_approved_at IS NOT NULL
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      LIMIT 1
    `,
    )
    .bind(itemId)
    .first<{
      providerAssetId: string;
      videoProvider: string;
      assetId: string;
      channelId: string;
      channelSlug: string;
      id: string;
      sourcePath: string;
      sourceFilename: string;
      archiveFilename: string;
      archiveSha256: string;
    }>();
  if (
    !media?.providerAssetId ||
    isExcludedMarketingVideo(media) ||
    !(await getVerifiedBrandChannel(media.channelSlug))
  ) {
    return null;
  }
  return media;
}

export async function GET(request: Request, context: RouteContext) {
  const { itemId } = await context.params;
  const media = await findPlayableOfficialFilm(itemId);
  if (!media) {
    return apiError(
      "OFFICIAL_MEDIA_NOT_PLAYABLE",
      "This official-channel film is still being prepared.",
      404,
    );
  }

  try {
    let manifestUrl: string;
    if (media.videoProvider === "mux") {
      const mux = await issueMuxPlayback(getD1(), media.assetId);
      if (!mux) throw new Error("MUX_PLAYBACK_UNAVAILABLE");
      manifestUrl = mux;
    } else {
      const token = await createStreamPlaybackToken(media.providerAssetId);
      manifestUrl = streamSignedHlsUrl(token);
    }
    return Response.json(
      { kind: "stream_hls", manifestUrl },
      {
        headers: {
          "cache-control": "no-store",
          "content-security-policy": "default-src 'none'",
          "referrer-policy": "no-referrer",
        },
      },
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.brands.playback", error, { request, status: 503 });
    }

    return apiError(
      "OFFICIAL_MEDIA_PLAYBACK_UNAVAILABLE",
      "This official-channel film is temporarily unavailable.",
      503,
    );
  }
}
