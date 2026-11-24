-- D1 caps SQL expression depth at 100. The single editorial artwork trigger (0045) exceeded it once
-- SQLite flattened the artwork views into it, so every editorial insert failed in production.
-- Same rule, split into smaller checks: artwork is allowed when it is the founding brand's own
-- media, or the channel's published, reviewed hero (every profile condition must still hold).
DROP TRIGGER official_media_editorial_brand_artwork_insert;
--> statement-breakpoint
CREATE VIEW official_media_editorial_founding_artwork AS
 SELECT media.id AS media_id, channel.slug AS slug,
   CASE channel.slug WHEN 'pof-usa' THEN '/brands/pof/media/%' WHEN 'hardy-rifles' THEN '/brands/hardy/media/%'
     WHEN 'archon-firearms' THEN '/brands/archon/media/%' WHEN 'grayboe-rifle-stocks' THEN '/brands/grayboe/media/%' END AS pattern,
   channel.id AS channel_id, channel.organization_id AS organization_id, channel.version AS channel_version, channel.name AS channel_name
 FROM official_channel_media media
 JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_brand_artwork_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id
   AND NEW.channel_section='Official films' AND NEW.card_artwork_path='/api/v1/brand-artwork/' || f.slug || '/channel_hero')
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_hero_profile_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND NOT EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  JOIN channel_studio_workspaces workspace ON workspace.channel_id=profile.channel_id AND workspace.organization_id=profile.organization_id
  WHERE f.media_id=NEW.media_id AND workspace.status='active' AND profile.status='published'
    AND json_extract(profile.published_json,'$.channelVersion')=f.channel_version
    AND json_extract(profile.published_json,'$.name')=f.channel_name)
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_hero_artwork_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND NOT EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  JOIN json_each(profile.published_json,'$.artwork') snapshot
  JOIN channel_artwork_public_versions artwork ON artwork.id=json_extract(snapshot.value,'$.id')
    AND artwork.channel_id=profile.channel_id AND artwork.organization_id=profile.organization_id
  JOIN media_assets asset ON asset.id=artwork.asset_id AND asset.organization_id=artwork.organization_id
  WHERE f.media_id=NEW.media_id
    AND artwork.asset_id=json_extract(snapshot.value,'$.assetId')
    AND artwork.version=json_extract(snapshot.value,'$.version')
    AND artwork.alt_text=json_extract(snapshot.value,'$.alt')
    AND artwork.reviewed_by=json_extract(snapshot.value,'$.reviewedBy')
    AND artwork.reviewed_at=json_extract(snapshot.value,'$.reviewedAt')
    AND json_extract(snapshot.value,'$.channelId')=f.channel_id
    AND json_extract(snapshot.value,'$.slot')='channel_hero' AND json_extract(snapshot.value,'$.status')='approved'
    AND artwork.slot='channel_hero' AND artwork.status='approved'
    AND artwork.reviewed_by IS NOT NULL AND artwork.reviewed_at IS NOT NULL AND length(trim(artwork.alt_text))>0
    AND asset.kind='channel_artwork' AND asset.status='ready' AND asset.archive_provider='r2_owned' AND asset.storage_key IS NOT NULL)
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_hero_slots_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND NOT EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  WHERE f.media_id=NEW.media_id
    AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.artwork') required WHERE json_extract(required.value,'$.slot')='logo_on_light')
    AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.artwork') required WHERE json_extract(required.value,'$.slot')='channel_hero_mobile')
    AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.disclosures') official WHERE json_extract(official.value,'$.kind')='official_channel_authorship' AND length(trim(json_extract(official.value,'$.text')))>0))
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_hero_current_artwork_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  JOIN json_each(profile.published_json,'$.artwork') approved
  WHERE f.media_id=NEW.media_id AND NOT EXISTS (
    SELECT 1 FROM channel_artwork_public_versions current
    JOIN media_assets original ON original.id=current.asset_id AND original.organization_id=current.organization_id
    WHERE current.organization_id=profile.organization_id AND current.channel_id=profile.channel_id
      AND current.id=json_extract(approved.value,'$.id') AND current.slot=json_extract(approved.value,'$.slot')
      AND current.asset_id=json_extract(approved.value,'$.assetId') AND current.version=json_extract(approved.value,'$.version')
      AND current.alt_text=json_extract(approved.value,'$.alt') AND current.reviewed_by=json_extract(approved.value,'$.reviewedBy')
      AND current.reviewed_at=json_extract(approved.value,'$.reviewedAt')
      AND current.status='approved' AND json_extract(approved.value,'$.status')='approved'
      AND json_extract(approved.value,'$.channelId')=profile.channel_id AND length(trim(current.alt_text))>0
      AND original.kind='channel_artwork' AND original.status='ready' AND original.archive_provider='r2_owned' AND original.storage_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_hero_disclosures_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND (EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  JOIN json_each(profile.published_json,'$.disclosures') approved
  WHERE f.media_id=NEW.media_id AND NOT EXISTS (
    SELECT 1 FROM channel_relationship_disclosures current
    WHERE current.organization_id=profile.organization_id AND current.channel_id=profile.channel_id
      AND current.id=json_extract(approved.value,'$.id') AND current.version=json_extract(approved.value,'$.version')
      AND current.disclosure_kind=json_extract(approved.value,'$.kind') AND current.disclosure_text=json_extract(approved.value,'$.text')
      AND json_extract(approved.value,'$.channelId')=profile.channel_id AND current.status='active'
      AND current.version=(SELECT MAX(newer.version) FROM channel_relationship_disclosures newer WHERE newer.organization_id=current.organization_id AND newer.channel_id=current.channel_id AND newer.disclosure_kind=current.disclosure_kind)))
 OR NOT EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  WHERE f.media_id=NEW.media_id AND json_array_length(profile.published_json,'$.disclosures')=(
    SELECT COUNT(*) FROM channel_relationship_disclosures current
    WHERE current.organization_id=profile.organization_id AND current.channel_id=profile.channel_id AND current.status='active'
      AND current.version=(SELECT MAX(newer.version) FROM channel_relationship_disclosures newer WHERE newer.organization_id=current.organization_id AND newer.channel_id=current.channel_id AND newer.disclosure_kind=current.disclosure_kind))))
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
