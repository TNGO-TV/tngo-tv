CREATE TABLE IF NOT EXISTS `official_channel_media_playback` (
	`media_id` text PRIMARY KEY NOT NULL,
	`playback_status` text DEFAULT 'awaiting_private_archive' NOT NULL,
	`preview_path` text,
	`source_kind` text DEFAULT 'none' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `official_channel_media`(`id`) ON UPDATE no action ON DELETE cascade
);
