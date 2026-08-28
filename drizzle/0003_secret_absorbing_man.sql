CREATE TABLE `drive_intake_events` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`run_id` text NOT NULL,
	`item_id` text,
	`event_type` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`actor_email` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `drive_intake_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`run_id`) REFERENCES `drive_intake_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`item_id`) REFERENCES `drive_intake_items`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `drive_intake_events_run_created_idx` ON `drive_intake_events` (`run_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `drive_intake_events_item_created_idx` ON `drive_intake_events` (`item_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `drive_intake_items` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`source_file_id` text NOT NULL,
	`source_path` text NOT NULL,
	`title` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer,
	`source_modified_at` text,
	`classification` text NOT NULL,
	`collection` text NOT NULL,
	`model_tags_json` text DEFAULT '[]' NOT NULL,
	`dedup_key` text NOT NULL,
	`status` text DEFAULT 'discovered' NOT NULL,
	`archive_asset_id` text,
	`draft_entity_type` text,
	`draft_entity_id` text,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`last_error_code` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `drive_intake_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`archive_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drive_intake_items_source_file_unique` ON `drive_intake_items` (`source_id`,`source_file_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `drive_intake_items_source_dedup_unique` ON `drive_intake_items` (`source_id`,`dedup_key`);--> statement-breakpoint
CREATE INDEX `drive_intake_items_source_status_idx` ON `drive_intake_items` (`source_id`,`status`);--> statement-breakpoint
CREATE INDEX `drive_intake_items_collection_idx` ON `drive_intake_items` (`source_id`,`collection`);--> statement-breakpoint
CREATE TABLE `drive_intake_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`mode` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`discovered_items` integer DEFAULT 0 NOT NULL,
	`classified_items` integer DEFAULT 0 NOT NULL,
	`queued_items` integer DEFAULT 0 NOT NULL,
	`copied_items` integer DEFAULT 0 NOT NULL,
	`deduplicated_items` integer DEFAULT 0 NOT NULL,
	`failed_items` integer DEFAULT 0 NOT NULL,
	`last_error_code` text,
	`started_by` text NOT NULL,
	`started_at` text NOT NULL,
	`paused_at` text,
	`completed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `drive_intake_sources`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drive_intake_runs_source_key_unique` ON `drive_intake_runs` (`source_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `drive_intake_runs_source_status_idx` ON `drive_intake_runs` (`source_id`,`status`);--> statement-breakpoint
CREATE TABLE `drive_intake_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`provider` text DEFAULT 'google_drive' NOT NULL,
	`root_folder_id` text NOT NULL,
	`root_path` text NOT NULL,
	`allowlist_json` text NOT NULL,
	`exclusions_json` text NOT NULL,
	`access_mode` text DEFAULT 'read_only' NOT NULL,
	`archive_visibility` text DEFAULT 'private' NOT NULL,
	`imported_content_status` text DEFAULT 'draft_only' NOT NULL,
	`automatic_publish` integer DEFAULT false NOT NULL,
	`automatic_syndication` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'configured' NOT NULL,
	`manifest_sha256` text,
	`manifest_item_count` integer DEFAULT 0 NOT NULL,
	`manifest_bytes` integer DEFAULT 0 NOT NULL,
	`last_scanned_at` text,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drive_intake_sources_channel_root_unique` ON `drive_intake_sources` (`channel_id`,`root_folder_id`);--> statement-breakpoint
CREATE INDEX `drive_intake_sources_org_status_idx` ON `drive_intake_sources` (`organization_id`,`status`);