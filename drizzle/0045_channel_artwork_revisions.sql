-- An approved public revision survives later working-slot uploads and reviews.
-- Revocations append separately: reviewing a replacement cannot restore a revoked identity.
CREATE TABLE channel_artwork_approved_versions (
 id TEXT NOT NULL REFERENCES channel_artwork_assets(id) ON DELETE RESTRICT,
 version INTEGER NOT NULL CHECK(version >= 1),
 organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
 channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 slot TEXT NOT NULL,
 asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
 alt_text TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'approved' CHECK(status='approved'),
 reviewed_by TEXT NOT NULL,
 reviewed_at TEXT NOT NULL,
 PRIMARY KEY(id, version)
);
--> statement-breakpoint
INSERT INTO channel_artwork_approved_versions
 (id,version,organization_id,channel_id,slot,asset_id,alt_text,status,reviewed_by,reviewed_at)
 SELECT id,version,organization_id,channel_id,slot,asset_id,alt_text,status,reviewed_by,reviewed_at
 FROM channel_artwork_assets WHERE status='approved';
--> statement-breakpoint
CREATE INDEX channel_artwork_approved_versions_channel_idx
 ON channel_artwork_approved_versions(organization_id,channel_id,slot);
--> statement-breakpoint
CREATE INDEX channel_artwork_approved_versions_asset_idx
 ON channel_artwork_approved_versions(asset_id);
--> statement-breakpoint
CREATE TRIGGER channel_artwork_approved_versions_source_insert
BEFORE INSERT ON channel_artwork_approved_versions
WHEN NOT EXISTS (
 SELECT 1 FROM channel_artwork_assets a
 WHERE a.id=NEW.id AND a.version=NEW.version
 AND a.organization_id=NEW.organization_id AND a.channel_id=NEW.channel_id
 AND a.slot=NEW.slot AND a.asset_id=NEW.asset_id AND a.alt_text=NEW.alt_text
 AND a.status='approved' AND a.reviewed_by=NEW.reviewed_by AND a.reviewed_at=NEW.reviewed_at
)
BEGIN SELECT RAISE(ABORT,'artwork approval requires exact reviewed revision'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_approved_versions_no_update
BEFORE UPDATE ON channel_artwork_approved_versions
BEGIN SELECT RAISE(ABORT,'approved artwork revisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_approved_versions_no_delete
BEFORE DELETE ON channel_artwork_approved_versions
BEGIN SELECT RAISE(ABORT,'approved artwork revisions cannot be deleted'); END;
--> statement-breakpoint
CREATE TABLE channel_artwork_revocations (
 artwork_id TEXT NOT NULL,
 artwork_version INTEGER NOT NULL,
 revoked_by TEXT NOT NULL,
 revoked_at TEXT NOT NULL,
 PRIMARY KEY(artwork_id,artwork_version),
 FOREIGN KEY(artwork_id,artwork_version) REFERENCES channel_artwork_approved_versions(id,version) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TRIGGER channel_artwork_revocations_source_insert
BEFORE INSERT ON channel_artwork_revocations
WHEN NOT EXISTS (
 SELECT 1 FROM channel_artwork_assets a
 WHERE a.id=NEW.artwork_id AND a.version>NEW.artwork_version AND a.status='hidden'
)
BEGIN SELECT RAISE(ABORT,'artwork revocation requires an owner-hidden slot'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_revocations_no_update
BEFORE UPDATE ON channel_artwork_revocations
BEGIN SELECT RAISE(ABORT,'artwork revocations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_revocations_no_delete
BEFORE DELETE ON channel_artwork_revocations
BEGIN SELECT RAISE(ABORT,'artwork revocations cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_capture_approval_insert
AFTER INSERT ON channel_artwork_assets WHEN NEW.status='approved'
BEGIN
 INSERT INTO channel_artwork_approved_versions
 (id,version,organization_id,channel_id,slot,asset_id,alt_text,status,reviewed_by,reviewed_at)
 VALUES(NEW.id,NEW.version,NEW.organization_id,NEW.channel_id,NEW.slot,NEW.asset_id,NEW.alt_text,NEW.status,NEW.reviewed_by,NEW.reviewed_at);
END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_capture_approval_update
AFTER UPDATE ON channel_artwork_assets WHEN NEW.status='approved'
BEGIN
 INSERT INTO channel_artwork_approved_versions
 (id,version,organization_id,channel_id,slot,asset_id,alt_text,status,reviewed_by,reviewed_at)
 VALUES(NEW.id,NEW.version,NEW.organization_id,NEW.channel_id,NEW.slot,NEW.asset_id,NEW.alt_text,NEW.status,NEW.reviewed_by,NEW.reviewed_at);
END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_revoke_hidden_slot
AFTER UPDATE ON channel_artwork_assets WHEN NEW.status='hidden'
BEGIN
 INSERT INTO channel_artwork_revocations(artwork_id,artwork_version,revoked_by,revoked_at)
 SELECT a.id,a.version,COALESCE(NEW.reviewed_by,NEW.submitted_by),NEW.updated_at
 FROM channel_artwork_approved_versions a WHERE a.id=NEW.id
 AND NOT EXISTS (SELECT 1 FROM channel_artwork_revocations r WHERE r.artwork_id=a.id AND r.artwork_version=a.version);
END;
--> statement-breakpoint
CREATE VIEW channel_artwork_public_versions AS
 SELECT a.* FROM channel_artwork_approved_versions a
 WHERE NOT EXISTS (SELECT 1 FROM channel_artwork_revocations r WHERE r.artwork_id=a.id AND r.artwork_version=a.version);
--> statement-breakpoint
DROP TRIGGER channel_artwork_bytes_immutable;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_bytes_immutable BEFORE UPDATE ON media_assets
WHEN (EXISTS (SELECT 1 FROM channel_artwork_assets a WHERE a.asset_id=OLD.id)
 OR EXISTS (SELECT 1 FROM channel_artwork_approved_versions a WHERE a.asset_id=OLD.id))
 AND (NEW.storage_key IS NOT OLD.storage_key OR NEW.sha256 IS NOT OLD.sha256
 OR NEW.organization_id IS NOT OLD.organization_id OR NEW.mime_type IS NOT OLD.mime_type
 OR NEW.byte_size IS NOT OLD.byte_size OR NEW.kind IS NOT OLD.kind
 OR NEW.archive_provider IS NOT OLD.archive_provider)
BEGIN SELECT RAISE(ABORT,'reviewed channel artwork bytes are immutable'); END;
--> statement-breakpoint
-- Editorial review resolves the same unrevoked published artwork identities.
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
         JOIN channel_artwork_public_versions artwork ON artwork.id=json_extract(snapshot.value,'$.id')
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
               SELECT 1 FROM channel_artwork_public_versions current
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
