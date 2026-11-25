import { CHANNEL_STUDIO_TYPE_SQL } from "../domain/channel-studio";
import { publicMediaTitle, publicText } from "../domain/public-media-title";
import { getD1 } from "../../db";

export async function publishedFilm(itemId: string, channelId: string | null) {
  const film = await getD1()
    .prepare(`
      SELECT ma.provider_asset_id AS providerAssetId, c.name AS channelName,
             ocm.title AS sourceTitle, (
               SELECT curated_title FROM official_channel_media_editorial_versions
               WHERE media_id = ocm.id AND status = 'approved'
               ORDER BY version DESC LIMIT 1
             ) AS curatedTitle
      FROM official_channel_media ocm
      JOIN channels c
        ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
       AND c.verification_status = 'verified'
       AND c.publishing_status = 'active'
      JOIN official_channel_media_playback playback
       ON playback.media_id = ocm.id
       AND playback.playback_status = 'stream_ready'
       AND playback.source_kind = 'cloudflare_stream'
      JOIN media_assets ma
       ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
       AND ma.status = 'ready' AND ma.video_provider = 'cloudflare_stream'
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
      WHERE ocm.id = ? AND ocm.organization_id = 'org_tngo'
        AND ((? IS NULL AND c.channel_type = 'manufacturer')
          OR (c.id = ? AND c.channel_type IN ${CHANNEL_STUDIO_TYPE_SQL}))
        AND ocm.media_kind = 'video'
        AND ocm.inclusion_status = 'included_public'
        AND ocm.release_status = 'public_preview'
        AND ocm.public_approved_at IS NOT NULL
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      LIMIT 1
    `)
    .bind(itemId, channelId, channelId)
    .first<{ providerAssetId: string; sourceTitle: string; curatedTitle: string | null; channelName: string }>();
  if (!film) return null;
  const title = film.curatedTitle ? publicText(film.curatedTitle, "Official film", 160) : publicMediaTitle(film.sourceTitle);
  return { providerAssetId: film.providerAssetId, channelName: film.channelName, title };
}
