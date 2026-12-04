import { CHANNEL_STUDIO_TYPE_SQL } from "../domain/channel-studio";
import { publicMediaTitle, publicText } from "../domain/public-media-title";
import { getVerifiedBrandChannel } from "./founding-brand-channels";
import { isExcludedMarketingVideo } from "../domain/original-video-selection";
import { getD1 } from "../../db";

export async function publishedFilm(itemId: string, channelId: string | null) {
  const film = await getD1()
    .prepare(
      `
      SELECT ma.provider_asset_id AS providerAssetId, c.name AS channelName,
             ma.video_provider AS videoProvider, ma.id AS assetId, c.channel_type AS channelType, c.slug AS channelSlug,
             ocm.id, ocm.source_path AS sourcePath, ocm.title AS sourceFilename,
             ma.filename AS archiveFilename, ma.sha256 AS archiveSha256, COALESCE(ocm.studio_title, (
               SELECT curated_title FROM official_channel_media_editorial_versions
               WHERE media_id = ocm.id AND status = 'approved'
               ORDER BY version DESC LIMIT 1
             )) AS curatedTitle
      FROM official_channel_media ocm
      LEFT JOIN official_channel_video_details details ON details.media_id=ocm.id AND details.organization_id=ocm.organization_id AND details.channel_id=ocm.channel_id
      JOIN channels c
        ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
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
        AND ((? IS NULL AND c.channel_type = 'manufacturer')
          OR (c.id = ? AND c.channel_type IN ${CHANNEL_STUDIO_TYPE_SQL}))
        AND ocm.media_kind = 'video'
        AND ocm.inclusion_status = 'included_public'
        AND ocm.release_status = 'public_preview'
        AND ocm.public_approved_at IS NOT NULL
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      LIMIT 1
    `,
    )
    .bind(itemId, channelId, channelId)
    .first<{
      providerAssetId: string;
      videoProvider: string;
      assetId: string;
      channelType: string;
      channelSlug: string;
      id: string;
      sourcePath: string;
      sourceFilename: string;
      archiveFilename: string | null;
      archiveSha256: string | null;
      curatedTitle: string | null;
      channelName: string;
    }>();
  if (!film?.providerAssetId || isExcludedMarketingVideo(film)) return null;
  if (
    (channelId === null || film.channelType === "manufacturer") &&
    !(await getVerifiedBrandChannel(film.channelSlug))
  )
    return null;
  const title = film.curatedTitle
    ? publicText(film.curatedTitle, "Official film", 160)
    : publicMediaTitle(film.sourceFilename);
  return {
    assetId: film.assetId,
    videoProvider: film.videoProvider,
    providerAssetId: film.providerAssetId,
    channelName: film.channelName,
    title,
  };
}
