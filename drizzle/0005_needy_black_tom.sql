CREATE TABLE IF NOT EXISTS `official_channel_media` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`source_provider` text DEFAULT 'google_drive' NOT NULL,
	`source_file_id` text NOT NULL,
	`source_path` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`media_kind` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer,
	`width` integer,
	`height` integer,
	`rotation_degrees` integer DEFAULT 0 NOT NULL,
	`orientation` text DEFAULT 'unknown' NOT NULL,
	`duration_ms` integer,
	`collection` text DEFAULT 'Official channel' NOT NULL,
	`local_preview_path` text,
	`archive_asset_id` text,
	`inclusion_status` text DEFAULT 'included_private' NOT NULL,
	`release_status` text DEFAULT 'draft_only' NOT NULL,
	`automatic_publish` integer DEFAULT false NOT NULL,
	`automatic_syndication` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`archive_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `official_channel_media_source_unique` ON `official_channel_media` (`channel_id`,`source_provider`,`source_file_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `official_channel_media_channel_status_idx` ON `official_channel_media` (`channel_id`,`inclusion_status`,`sort_order`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `official_channel_media_archive_asset_idx` ON `official_channel_media` (`archive_asset_id`);
