CREATE TABLE IF NOT EXISTS `channel_artwork_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`slot` text NOT NULL,
	`asset_id` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`alt_text` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending_review' NOT NULL,
	`submitted_by` text NOT NULL,
	`reviewed_by` text,
	`reviewed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_artwork_assets_slot_check` CHECK(`slot` IN ('logo_on_light', 'logo_on_dark', 'compact_mark', 'channel_hero', 'channel_hero_mobile', 'film_thumbnail', 'portrait_cover', 'square_social', 'series_cover')),
	CONSTRAINT `channel_artwork_assets_status_check` CHECK(`status` IN ('pending_review', 'approved', 'hidden')),
	CONSTRAINT `channel_artwork_assets_dimensions_check` CHECK(
		(`slot` IN ('logo_on_light', 'logo_on_dark') AND `width` = 1800 AND `height` = 600)
		OR (`slot` = 'compact_mark' AND `width` = 1200 AND `height` = 1200)
		OR (`slot` = 'channel_hero' AND `width` = 2560 AND `height` = 1440)
		OR (`slot` = 'channel_hero_mobile' AND `width` = 1080 AND `height` = 1920)
		OR (`slot` IN ('film_thumbnail', 'series_cover') AND `width` = 1920 AND `height` = 1080)
		OR (`slot` = 'portrait_cover' AND `width` = 1080 AND `height` = 1920)
		OR (`slot` = 'square_social' AND `width` = 1080 AND `height` = 1080)
	),
	CONSTRAINT `channel_artwork_assets_review_check` CHECK(`status` <> 'approved' OR (`reviewed_by` IS NOT NULL AND `reviewed_at` IS NOT NULL)),
	CONSTRAINT `channel_artwork_assets_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_artwork_assets_channel_slot_unique`
ON `channel_artwork_assets` (`channel_id`, `slot`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_artwork_assets_org_channel_status_idx`
ON `channel_artwork_assets` (`organization_id`, `channel_id`, `status`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_artwork_assets_tenant_insert`
BEFORE INSERT ON `channel_artwork_assets`
WHEN NOT EXISTS (
	SELECT 1
	FROM `channels` channel
	JOIN `channel_studio_workspaces` workspace
		ON workspace.`channel_id` = channel.`id`
		AND workspace.`organization_id` = channel.`organization_id`
		AND workspace.`status` = 'active'
	JOIN `media_assets` asset
		ON asset.`id` = NEW.`asset_id`
		AND asset.`organization_id` = NEW.`organization_id`
		AND asset.`kind` = 'channel_artwork'
		AND asset.`status` = 'ready'
		AND asset.`archive_provider` = 'r2_owned'
		AND asset.`storage_key` IS NOT NULL
	WHERE channel.`id` = NEW.`channel_id`
		AND channel.`organization_id` = NEW.`organization_id`
)
BEGIN SELECT RAISE(ABORT, 'channel artwork is outside an active Studio workspace'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_artwork_assets_tenant_update`
BEFORE UPDATE ON `channel_artwork_assets`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`slot` IS NOT OLD.`slot`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR NOT EXISTS (
		SELECT 1
		FROM `channels` channel
		JOIN `channel_studio_workspaces` workspace
			ON workspace.`channel_id` = channel.`id`
			AND workspace.`organization_id` = channel.`organization_id`
			AND workspace.`status` = 'active'
		JOIN `media_assets` asset
			ON asset.`id` = NEW.`asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
			AND asset.`kind` = 'channel_artwork'
			AND asset.`status` = 'ready'
			AND asset.`archive_provider` = 'r2_owned'
			AND asset.`storage_key` IS NOT NULL
		WHERE channel.`id` = NEW.`channel_id`
			AND channel.`organization_id` = NEW.`organization_id`
	)
	OR (
		NEW.`asset_id` IS NOT OLD.`asset_id`
		AND (
			NEW.`status` <> 'pending_review'
			OR NEW.`reviewed_by` IS NOT NULL
			OR NEW.`reviewed_at` IS NOT NULL
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid channel artwork mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_artwork_assets_no_delete`
BEFORE DELETE ON `channel_artwork_assets`
BEGIN SELECT RAISE(ABORT, 'channel artwork history cannot be deleted'); END;
