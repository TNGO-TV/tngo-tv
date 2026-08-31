CREATE TABLE IF NOT EXISTS `official_channel_media_editorial_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`media_id` text NOT NULL,
	`version` integer NOT NULL,
	`curated_title` text NOT NULL,
	`curated_synopsis` text DEFAULT '' NOT NULL,
	`channel_section` text NOT NULL,
	`display_order` integer NOT NULL,
	`card_artwork_path` text NOT NULL,
	`artwork_disclosure` text DEFAULT 'Brand-supplied channel artwork' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_by` text NOT NULL,
	`approved_by` text,
	`approved_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `official_channel_media`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `official_media_editorial_version_check` CHECK(`version` >= 1),
	CONSTRAINT `official_media_editorial_title_check` CHECK(length(trim(`curated_title`)) BETWEEN 1 AND 160),
	CONSTRAINT `official_media_editorial_synopsis_check` CHECK(length(`curated_synopsis`) <= 4000),
	CONSTRAINT `official_media_editorial_section_check` CHECK(length(trim(`channel_section`)) BETWEEN 1 AND 80),
	CONSTRAINT `official_media_editorial_display_order_check` CHECK(`display_order` BETWEEN 0 AND 9999),
	CONSTRAINT `official_media_editorial_status_check` CHECK(`status` IN ('draft', 'approved')),
	CONSTRAINT `official_media_editorial_approval_check` CHECK(
		(`status` = 'approved' AND `approved_by` IS NOT NULL AND `approved_at` IS NOT NULL)
		OR (`status` = 'draft' AND `approved_by` IS NULL AND `approved_at` IS NULL)
	),
	CONSTRAINT `official_media_editorial_artwork_path_check` CHECK(
		substr(`card_artwork_path`, 1, 1) = '/'
		AND substr(`card_artwork_path`, 1, 2) <> '//'
		AND instr(`card_artwork_path`, '..') = 0
		AND instr(`card_artwork_path`, '\') = 0
		AND instr(`card_artwork_path`, '?') = 0
		AND instr(`card_artwork_path`, '#') = 0
		AND instr(`card_artwork_path`, '%') = 0
	)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `official_media_editorial_media_version_unique`
ON `official_channel_media_editorial_versions` (`media_id`, `version`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `official_media_editorial_approved_idx`
ON `official_channel_media_editorial_versions` (`media_id`, `status`, `version`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_media_editorial_no_update`
BEFORE UPDATE ON `official_channel_media_editorial_versions`
BEGIN
	SELECT RAISE(ABORT, 'editorial versions are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_media_editorial_scope_insert`
BEFORE INSERT ON `official_channel_media_editorial_versions`
WHEN NOT EXISTS (
	SELECT 1
	FROM `official_channel_media` media
	JOIN `channels` channel
		ON channel.`id` = media.`channel_id`
		AND channel.`organization_id` = media.`organization_id`
	WHERE media.`id` = NEW.`media_id`
		AND media.`organization_id` = 'org_tngo'
		AND media.`media_kind` = 'video'
		AND media.`automatic_publish` = 0
		AND media.`automatic_syndication` = 0
		AND channel.`slug` IN ('pof-usa', 'hardy-rifles', 'archon-firearms', 'grayboe-rifle-stocks')
		AND channel.`channel_type` = 'manufacturer'
		AND channel.`verification_status` = 'verified'
		AND channel.`publishing_status` = 'active'
)
BEGIN
	SELECT RAISE(ABORT, 'editorial media must be a founding verified brand film');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_media_editorial_brand_artwork_insert`
BEFORE INSERT ON `official_channel_media_editorial_versions`
WHEN NOT EXISTS (
	SELECT 1
	FROM `official_channel_media` media
	JOIN `channels` channel
		ON channel.`id` = media.`channel_id`
		AND channel.`organization_id` = media.`organization_id`
	WHERE media.`id` = NEW.`media_id`
		AND (
			(channel.`slug` = 'pof-usa' AND NEW.`card_artwork_path` LIKE '/brands/pof/media/%')
			OR (channel.`slug` = 'hardy-rifles' AND NEW.`card_artwork_path` LIKE '/brands/hardy/media/%')
			OR (channel.`slug` = 'archon-firearms' AND NEW.`card_artwork_path` LIKE '/brands/archon/media/%')
			OR (channel.`slug` = 'grayboe-rifle-stocks' AND NEW.`card_artwork_path` LIKE '/brands/grayboe/media/%')
		)
)
BEGIN
	SELECT RAISE(ABORT, 'editorial artwork must belong to the film brand');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_channel_media_source_identity_immutable`
BEFORE UPDATE OF `source_provider`, `source_file_id`, `source_path`, `title` ON `official_channel_media`
WHEN OLD.`source_provider` IS NOT NEW.`source_provider`
	OR OLD.`source_file_id` IS NOT NEW.`source_file_id`
	OR OLD.`source_path` IS NOT NEW.`source_path`
	OR OLD.`title` IS NOT NEW.`title`
BEGIN
	SELECT RAISE(ABORT, 'canonical media source identity is immutable');
END;
