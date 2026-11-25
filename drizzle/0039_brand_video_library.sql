-- Organisation only: categorising a film never grants public release or playback.
CREATE TABLE official_channel_video_details (
  media_id TEXT PRIMARY KEY NOT NULL REFERENCES official_channel_media(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  channel_id TEXT NOT NULL REFERENCES channels(id),
  category TEXT NOT NULL CHECK(category IN ('instructional','product','brand_story','general')),
  show_on_channel INTEGER NOT NULL DEFAULT 0 CHECK(show_on_channel IN (0,1)),
  selected_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((show_on_channel=0 AND selected_at IS NULL) OR (show_on_channel=1 AND selected_at IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX official_channel_video_details_channel_idx ON official_channel_video_details(organization_id, channel_id);
--> statement-breakpoint
CREATE TRIGGER official_channel_video_details_scope_insert
BEFORE INSERT ON official_channel_video_details
WHEN NOT EXISTS (
  SELECT 1 FROM official_channel_media media JOIN channels channel
    ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
  WHERE media.id=NEW.media_id AND media.organization_id=NEW.organization_id
    AND media.channel_id=NEW.channel_id AND media.media_kind='video'
    AND NEW.organization_id='org_tngo'
)
BEGIN SELECT RAISE(ABORT,'video details must belong to the channel video'); END;
--> statement-breakpoint
CREATE TRIGGER official_channel_video_details_scope_update
BEFORE UPDATE ON official_channel_video_details
WHEN NEW.media_id<>OLD.media_id OR NEW.organization_id<>OLD.organization_id OR NEW.channel_id<>OLD.channel_id
 OR NOT EXISTS (
  SELECT 1 FROM official_channel_media media JOIN channels channel
    ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
  WHERE media.id=NEW.media_id AND media.organization_id=NEW.organization_id
    AND media.channel_id=NEW.channel_id AND media.media_kind='video'
    AND NEW.organization_id='org_tngo'
)
BEGIN SELECT RAISE(ABORT,'video details identity cannot change'); END;
--> statement-breakpoint
CREATE TRIGGER official_channel_video_details_media_identity
BEFORE UPDATE OF id,organization_id,channel_id,media_kind ON official_channel_media
WHEN EXISTS (SELECT 1 FROM official_channel_video_details WHERE media_id=OLD.id)
 AND (NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.channel_id<>OLD.channel_id OR NEW.media_kind<>'video')
BEGIN SELECT RAISE(ABORT,'categorised video identity cannot change'); END;
