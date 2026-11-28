import { getVerifiedBrandChannel } from "./founding-brand-channels";
import { BrandStudioInputError, type BrandStudioChannel } from "./brand-studio";
/** Publishing also selects the real film in the public channel projection. */
export async function studioPublicationStatements(
  db: D1Database,
  channel: BrandStudioChannel,
  mediaId: string,
  actor: string,
  at: string,
) {
  const statements: D1PreparedStatement[] = [];
  if (channel.channelType === "manufacturer") {
    const approved = await db
      .prepare(
        "SELECT 1 AS found FROM official_channel_media_editorial_versions WHERE media_id=? AND status='approved' LIMIT 1",
      )
      .bind(mediaId)
      .first();
    if (!approved) {
      const identity = await getVerifiedBrandChannel(channel.slug);
      if (!identity?.hero.image)
        throw new BrandStudioInputError(
          "CHANNEL_ARTWORK_REQUIRED",
          "Publish reviewed channel artwork first.",
          409,
        );
      statements.push(
        db
          .prepare(
            `INSERT INTO official_channel_media_editorial_versions(id,media_id,version,curated_title,curated_synopsis,channel_section,display_order,card_artwork_path,artwork_disclosure,status,created_by,approved_by,approved_at,created_at)
    SELECT ?,media.id,COALESCE((SELECT MAX(version) FROM official_channel_media_editorial_versions WHERE media_id=media.id),0)+1,substr(media.title,1,160),substr(media.description,1,4000),'Official films',MIN(9999,MAX(0,media.sort_order)),?,'Channel artwork','approved',?,?,?,?
    FROM official_channel_media media WHERE media.id=? AND media.channel_id=? AND media.organization_id='org_tngo' AND media.release_status='public_preview' AND media.public_approved_at=?
    AND NOT EXISTS(SELECT 1 FROM official_channel_media_editorial_versions current WHERE current.media_id=media.id AND current.status='approved')`,
          )
          .bind(
            `editorial_${crypto.randomUUID()}`,
            identity.hero.image,
            actor,
            actor,
            at,
            at,
            mediaId,
            channel.id,
            at,
          ),
      );
    }
  }
  statements.push(
    db
      .prepare(
        `INSERT INTO official_channel_video_details(media_id,organization_id,channel_id,category,show_on_channel,selected_at,updated_by,updated_at,video_format)
  SELECT media.id,media.organization_id,media.channel_id,'general',1,?,?,?,CASE WHEN metadata.width<metadata.height THEN 'short_form' ELSE 'standard' END
  FROM official_channel_media media JOIN media_asset_video_metadata metadata ON metadata.asset_id=media.archive_asset_id AND metadata.organization_id=media.organization_id WHERE media.id=? AND media.channel_id=? AND media.organization_id='org_tngo' AND media.release_status='public_preview' AND media.public_approved_at=?
  ON CONFLICT(media_id) DO UPDATE SET show_on_channel=1,selected_at=excluded.selected_at,updated_by=excluded.updated_by,updated_at=excluded.updated_at,video_format=excluded.video_format,version=official_channel_video_details.version+1`,
      )
      .bind(at, actor, at, mediaId, channel.id, at),
  );
  return statements;
}
