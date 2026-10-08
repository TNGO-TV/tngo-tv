-- Extend editorial review only to explicitly published manufacturer profiles.
-- Existing founding-brand artwork rules and all release/rights gates remain unchanged.
DROP TRIGGER official_media_editorial_scope_insert;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_scope_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (
 SELECT 1 FROM official_channel_media media
 JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
 WHERE media.id=NEW.media_id AND media.organization_id='org_tngo'
   AND media.media_kind='video' AND media.automatic_publish=0 AND media.automatic_syndication=0
   AND channel.channel_type='manufacturer' AND channel.verification_status='verified' AND channel.publishing_status='active'
   AND (
     channel.slug IN ('pof-usa','hardy-rifles','archon-firearms','grayboe-rifle-stocks')
     OR EXISTS (
       SELECT 1 FROM channel_public_profiles profile
       JOIN channel_studio_workspaces workspace ON workspace.channel_id=profile.channel_id AND workspace.organization_id=profile.organization_id
       WHERE profile.channel_id=channel.id AND profile.organization_id=channel.organization_id
         AND workspace.status='active' AND profile.status='published'
         AND json_extract(profile.published_json,'$.channelVersion')=channel.version
         AND json_extract(profile.published_json,'$.name')=channel.name
     )
   )
)
BEGIN SELECT RAISE(ABORT,'editorial media must be an approved verified brand film'); END;
--> statement-breakpoint
DROP TRIGGER official_media_editorial_brand_artwork_insert;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_brand_artwork_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (
 SELECT 1 FROM official_channel_media media
 JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
 WHERE media.id=NEW.media_id
   AND (
     (channel.slug='pof-usa' AND NEW.card_artwork_path LIKE '/brands/pof/media/%')
     OR (channel.slug='hardy-rifles' AND NEW.card_artwork_path LIKE '/brands/hardy/media/%')
     OR (channel.slug='archon-firearms' AND NEW.card_artwork_path LIKE '/brands/archon/media/%')
     OR (channel.slug='grayboe-rifle-stocks' AND NEW.card_artwork_path LIKE '/brands/grayboe/media/%')
     OR (
       NEW.channel_section='Official films'
       AND NEW.card_artwork_path='/api/v1/brand-artwork/' || channel.slug || '/channel_hero'
       AND EXISTS (
         SELECT 1 FROM channel_public_profiles profile
         JOIN channel_studio_workspaces workspace ON workspace.channel_id=profile.channel_id AND workspace.organization_id=profile.organization_id
         JOIN json_each(profile.published_json,'$.artwork') snapshot
         JOIN channel_artwork_assets artwork ON artwork.id=json_extract(snapshot.value,'$.id')
           AND artwork.channel_id=profile.channel_id AND artwork.organization_id=profile.organization_id
           AND artwork.asset_id=json_extract(snapshot.value,'$.assetId')
           AND artwork.version=json_extract(snapshot.value,'$.version')
           AND artwork.alt_text=json_extract(snapshot.value,'$.alt')
           AND artwork.reviewed_by=json_extract(snapshot.value,'$.reviewedBy')
           AND artwork.reviewed_at=json_extract(snapshot.value,'$.reviewedAt')
         JOIN media_assets asset ON asset.id=artwork.asset_id AND asset.organization_id=artwork.organization_id
         WHERE profile.channel_id=channel.id AND profile.organization_id=channel.organization_id
           AND workspace.status='active' AND profile.status='published'
           AND json_extract(profile.published_json,'$.channelVersion')=channel.version
           AND json_extract(profile.published_json,'$.name')=channel.name
           AND json_extract(snapshot.value,'$.channelId')=channel.id
           AND json_extract(snapshot.value,'$.slot')='channel_hero'
           AND json_extract(snapshot.value,'$.status')='approved'
           AND artwork.slot='channel_hero' AND artwork.status='approved'
           AND artwork.reviewed_by IS NOT NULL AND artwork.reviewed_at IS NOT NULL
           AND length(trim(artwork.alt_text))>0
           AND asset.kind='channel_artwork' AND asset.status='ready'
           AND asset.archive_provider='r2_owned' AND asset.storage_key IS NOT NULL
           AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.artwork') required WHERE json_extract(required.value,'$.slot')='logo_on_light')
           AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.artwork') required WHERE json_extract(required.value,'$.slot')='channel_hero_mobile')
           AND NOT EXISTS (
             SELECT 1 FROM json_each(profile.published_json,'$.artwork') approved
             WHERE NOT EXISTS (
               SELECT 1 FROM channel_artwork_assets current
               JOIN media_assets original ON original.id=current.asset_id AND original.organization_id=current.organization_id
               WHERE current.organization_id=profile.organization_id AND current.channel_id=profile.channel_id
                 AND current.id=json_extract(approved.value,'$.id')
                 AND current.slot=json_extract(approved.value,'$.slot')
                 AND current.asset_id=json_extract(approved.value,'$.assetId')
                 AND current.version=json_extract(approved.value,'$.version')
                 AND current.alt_text=json_extract(approved.value,'$.alt')
                 AND current.reviewed_by=json_extract(approved.value,'$.reviewedBy')
                 AND current.reviewed_at=json_extract(approved.value,'$.reviewedAt')
                 AND current.status='approved' AND json_extract(approved.value,'$.status')='approved'
                 AND json_extract(approved.value,'$.channelId')=profile.channel_id
                 AND length(trim(current.alt_text))>0
                 AND original.kind='channel_artwork' AND original.status='ready'
                 AND original.archive_provider='r2_owned' AND original.storage_key IS NOT NULL
             )
           )
           AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.disclosures') official WHERE json_extract(official.value,'$.kind')='official_channel_authorship' AND length(trim(json_extract(official.value,'$.text')))>0)
           AND NOT EXISTS (
             SELECT 1 FROM json_each(profile.published_json,'$.disclosures') approved
             WHERE NOT EXISTS (
               SELECT 1 FROM channel_relationship_disclosures current
               WHERE current.organization_id=profile.organization_id AND current.channel_id=profile.channel_id
                 AND current.id=json_extract(approved.value,'$.id')
                 AND current.version=json_extract(approved.value,'$.version')
                 AND current.disclosure_kind=json_extract(approved.value,'$.kind')
                 AND current.disclosure_text=json_extract(approved.value,'$.text')
                 AND json_extract(approved.value,'$.channelId')=profile.channel_id
                 AND current.status='active'
                 AND current.version=(SELECT MAX(newer.version) FROM channel_relationship_disclosures newer WHERE newer.organization_id=current.organization_id AND newer.channel_id=current.channel_id AND newer.disclosure_kind=current.disclosure_kind)
             )
           )
           AND json_array_length(profile.published_json,'$.disclosures')=(
             SELECT COUNT(*) FROM channel_relationship_disclosures current
             WHERE current.organization_id=profile.organization_id AND current.channel_id=profile.channel_id AND current.status='active'
               AND current.version=(SELECT MAX(newer.version) FROM channel_relationship_disclosures newer WHERE newer.organization_id=current.organization_id AND newer.channel_id=current.channel_id AND newer.disclosure_kind=current.disclosure_kind)
           )
       )
     )
   )
)
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
