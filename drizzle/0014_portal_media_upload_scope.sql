CREATE TRIGGER IF NOT EXISTS `media_uploads_target_scope_insert`
BEFORE INSERT ON `media_uploads`
WHEN NEW.`target_media_id` IS NOT NULL
 AND NOT EXISTS (
   SELECT 1
   FROM `official_channel_media` AS `ocm`
   WHERE `ocm`.`id` = NEW.`target_media_id`
     AND `ocm`.`organization_id` = NEW.`organization_id`
     AND `ocm`.`channel_id` = NEW.`channel_id`
 )
BEGIN
  SELECT RAISE(ABORT, 'media upload target tenant or channel mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_uploads_target_scope_update`
BEFORE UPDATE OF `organization_id`, `channel_id`, `target_media_id` ON `media_uploads`
WHEN NEW.`target_media_id` IS NOT NULL
 AND NOT EXISTS (
   SELECT 1
   FROM `official_channel_media` AS `ocm`
   WHERE `ocm`.`id` = NEW.`target_media_id`
     AND `ocm`.`organization_id` = NEW.`organization_id`
     AND `ocm`.`channel_id` = NEW.`channel_id`
 )
BEGIN
  SELECT RAISE(ABORT, 'media upload target tenant or channel mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_channel_media_portal_private_insert`
BEFORE INSERT ON `official_channel_media`
WHEN NEW.`source_provider` = 'tngo_portal'
 AND (
   NEW.`media_kind` <> 'video'
   OR NEW.`source_path` NOT LIKE 'tngo://private-ingest/%'
   OR NEW.`inclusion_status` <> 'included_private'
   OR NEW.`release_status` <> 'draft_only'
   OR NEW.`automatic_publish` <> 0
   OR NEW.`automatic_syndication` <> 0
   OR NEW.`archive_asset_id` IS NOT NULL
   OR NEW.`public_approved_at` IS NOT NULL
   OR NEW.`public_approved_by` IS NOT NULL
 )
BEGIN
  SELECT RAISE(ABORT, 'portal media must begin as a private non-automatic draft');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_channel_media_portal_no_automatic_update`
BEFORE UPDATE OF `automatic_publish`, `automatic_syndication` ON `official_channel_media`
WHEN OLD.`source_provider` = 'tngo_portal'
 AND (NEW.`automatic_publish` <> 0 OR NEW.`automatic_syndication` <> 0)
BEGIN
  SELECT RAISE(ABORT, 'portal media cannot enable automatic publishing or syndication');
END;
