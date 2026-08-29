CREATE TABLE IF NOT EXISTS `official_channel_media_presentation` (
	`media_id` text PRIMARY KEY NOT NULL,
	`card_artwork_path` text NOT NULL,
	`channel_section` text NOT NULL,
	`artwork_disclosure` text DEFAULT 'Brand-supplied channel artwork' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `official_channel_media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `official_media_presentation_section_idx` ON `official_channel_media_presentation` (`channel_section`);
