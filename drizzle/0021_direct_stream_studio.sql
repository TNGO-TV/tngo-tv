CREATE TABLE IF NOT EXISTS `stream_direct_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`upload_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`media_id` text NOT NULL,
	`provider` text DEFAULT 'cloudflare_stream' NOT NULL,
	`provider_asset_id` text NOT NULL,
	`upload_url` text NOT NULL,
	`upload_length` integer NOT NULL,
	`reserved_duration_seconds` integer NOT NULL,
	`status` text DEFAULT 'provisioned' NOT NULL,
	`expires_at` text NOT NULL,
	`transferred_at` text,
	`failure_code` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`upload_id`) REFERENCES `media_uploads`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`media_id`) REFERENCES `official_channel_media`(`id`) ON UPDATE no action ON DELETE restrict,
	CHECK (`provider` = 'cloudflare_stream'),
	CHECK (`provider_asset_id` = lower(`provider_asset_id`) AND length(`provider_asset_id`) = 32 AND `provider_asset_id` NOT GLOB '*[^0-9a-f]*'),
	CHECK (`upload_url` LIKE 'https://%'),
	CHECK (`upload_length` > 0),
	CHECK (`reserved_duration_seconds` BETWEEN 60 AND 14400),
	CHECK (`status` IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error', 'expired'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `stream_direct_uploads_upload_unique` ON `stream_direct_uploads` (`upload_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `stream_direct_uploads_asset_unique` ON `stream_direct_uploads` (`asset_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `stream_direct_uploads_media_unique` ON `stream_direct_uploads` (`media_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `stream_direct_uploads_provider_asset_unique` ON `stream_direct_uploads` (`provider`,`provider_asset_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `stream_direct_uploads_channel_status_idx` ON `stream_direct_uploads` (`channel_id`,`status`,`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `stream_direct_uploads_status_expiry_idx` ON `stream_direct_uploads` (`status`,`expires_at`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `stream_direct_uploads_scope_insert`
BEFORE INSERT ON `stream_direct_uploads`
WHEN NOT EXISTS (
	SELECT 1
	FROM `media_uploads` upload
	JOIN `media_assets` asset
		ON asset.`id` = upload.`asset_id`
		AND asset.`organization_id` = upload.`organization_id`
	JOIN `official_channel_media` media
		ON media.`id` = upload.`target_media_id`
		AND media.`organization_id` = upload.`organization_id`
		AND media.`channel_id` = upload.`channel_id`
	WHERE upload.`id` = NEW.`upload_id`
		AND upload.`organization_id` = NEW.`organization_id`
		AND upload.`channel_id` = NEW.`channel_id`
		AND upload.`asset_id` = NEW.`asset_id`
		AND upload.`target_media_id` = NEW.`media_id`
		AND upload.`byte_size` = NEW.`upload_length`
		AND asset.`archive_provider` = 'cloudflare_stream'
		AND asset.`video_provider` = 'cloudflare_stream'
		AND asset.`provider_asset_id` = NEW.`provider_asset_id`
		AND media.`archive_asset_id` = NEW.`asset_id`
		AND media.`inclusion_status` = 'included_private'
		AND media.`release_status` = 'draft_only'
		AND media.`automatic_publish` = 0
		AND media.`automatic_syndication` = 0
)
BEGIN SELECT RAISE(ABORT, 'direct Stream upload tenant, channel, or private-media scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `stream_direct_uploads_scope_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`upload_id`,`asset_id`,`media_id`,`provider`,`provider_asset_id`,`upload_url`,`upload_length`,`reserved_duration_seconds` ON `stream_direct_uploads`
BEGIN SELECT RAISE(ABORT, 'direct Stream upload identity is immutable'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `official_channel_media_portal_private_insert`;
--> statement-breakpoint
CREATE TRIGGER `official_channel_media_portal_private_insert`
BEFORE INSERT ON `official_channel_media`
WHEN NEW.`source_provider` = 'tngo_portal'
 AND (
	NEW.`media_kind` <> 'video'
	OR NEW.`inclusion_status` <> 'included_private'
	OR NEW.`release_status` <> 'draft_only'
	OR NEW.`automatic_publish` <> 0
	OR NEW.`automatic_syndication` <> 0
	OR NEW.`public_approved_at` IS NOT NULL
	OR NEW.`public_approved_by` IS NOT NULL
	OR CASE
		WHEN NEW.`source_path` LIKE 'tngo://private-ingest/%'
		 AND NEW.`archive_asset_id` IS NULL
			THEN 0
		WHEN NEW.`source_path` = 'cloudflare-stream://' || NEW.`source_file_id`
		 AND NEW.`source_file_id` = lower(NEW.`source_file_id`)
		 AND length(NEW.`source_file_id`) = 32
		 AND NEW.`source_file_id` NOT GLOB '*[^0-9a-f]*'
		 AND NEW.`archive_asset_id` IS NOT NULL
		 AND EXISTS (
			SELECT 1
			FROM `media_assets` asset
			WHERE asset.`id` = NEW.`archive_asset_id`
				AND asset.`organization_id` = NEW.`organization_id`
				AND asset.`kind` = 'stream_source'
				AND asset.`status` = 'uploading'
				AND asset.`archive_provider` = 'cloudflare_stream'
				AND asset.`video_provider` = 'cloudflare_stream'
				AND asset.`provider_asset_id` = NEW.`source_file_id`
				AND asset.`stream_access_policy` = 'signed_required'
		 )
			THEN 0
		ELSE 1
	END = 1
 )
BEGIN
	SELECT RAISE(ABORT, 'portal media must begin as a private non-automatic draft');
END;
