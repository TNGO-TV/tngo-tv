DROP TRIGGER IF EXISTS `drive_transfer_item_canonical_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER `drive_transfer_item_canonical_scope_insert`
BEFORE INSERT ON `drive_transfer_items`
WHEN NOT EXISTS (
	SELECT 1
	FROM `official_channel_media` media
	JOIN `channels` channel
		ON channel.`id` = media.`channel_id`
		AND channel.`organization_id` = media.`organization_id`
	WHERE media.`id` = NEW.`media_id`
		AND media.`organization_id` = NEW.`organization_id`
		AND media.`channel_id` = NEW.`channel_id`
		AND media.`source_provider` = 'google_drive'
		AND media.`source_file_id` = NEW.`source_file_id`
		AND media.`source_path` = NEW.`source_path`
		AND (
			replace(media.`source_path`, char(92), '/') = NEW.`source_filename`
			OR (
				length(NEW.`source_filename`) > 0
				AND substr(
					replace(media.`source_path`, char(92), '/'),
					-(length(NEW.`source_filename`) + 1)
				) = '/' || NEW.`source_filename`
			)
		)
		AND media.`mime_type` = NEW.`mime_type`
		AND media.`byte_size` = NEW.`byte_size`
		AND media.`media_kind` = 'video'
		AND media.`inclusion_status` IN ('included_private', 'included_public')
		AND media.`release_status` IN ('draft_only', 'public_preview')
		AND media.`automatic_publish` = 0
		AND media.`automatic_syndication` = 0
		AND media.`archive_asset_id` IS NULL
		AND channel.`slug` IN ('pof-usa', 'hardy-rifles', 'archon-firearms', 'grayboe-rifle-stocks')
		AND channel.`channel_type` = 'manufacturer'
		AND channel.`verification_status` = 'verified'
		AND channel.`publishing_status` = 'active'
)
	OR instr('/' || lower(replace(NEW.`source_path`, char(92), '/')) || '/', '/01. strategy/') > 0
	OR NEW.`source_file_id` IN ('1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg', '1P1t548M8ASIHRFt36XA9TXbQ4MLfES-z')
	OR lower(NEW.`source_filename`) LIKE '%letter of demand edco services (pty) ltd%'
BEGIN SELECT RAISE(ABORT, 'drive transfer item is outside the immutable canonical source set'); END;
