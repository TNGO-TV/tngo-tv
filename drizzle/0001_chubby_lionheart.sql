CREATE TABLE `device_authorizations` (
	`id` text PRIMARY KEY NOT NULL,
	`device_code_hash` text NOT NULL,
	`user_code_hash` text NOT NULL,
	`device_token_hash` text NOT NULL,
	`device_identifier` text NOT NULL,
	`platform` text NOT NULL,
	`device_name` text DEFAULT 'TNGO TV device' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`approved_by` text,
	`approved_at` text,
	`approval_marker` text,
	`expires_at` text NOT NULL,
	`poll_interval_seconds` integer DEFAULT 5 NOT NULL,
	`last_polled_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `device_authorizations_device_code_unique` ON `device_authorizations` (`device_code_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `device_authorizations_user_code_unique` ON `device_authorizations` (`user_code_hash`);--> statement-breakpoint
CREATE INDEX `device_authorizations_status_expiry_idx` ON `device_authorizations` (`status`,`expires_at`);--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`user_email` text NOT NULL,
	`device_identifier` text NOT NULL,
	`platform` text NOT NULL,
	`device_name` text NOT NULL,
	`token_hash` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`token_expires_at` text NOT NULL,
	`last_seen_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `devices_token_hash_unique` ON `devices` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `devices_user_identifier_unique` ON `devices` (`user_email`,`device_identifier`);--> statement-breakpoint
CREATE INDEX `devices_user_status_idx` ON `devices` (`user_email`,`status`);--> statement-breakpoint
CREATE TABLE `media_bindings` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`episode_id` text NOT NULL,
	`role` text NOT NULL,
	`language` text DEFAULT 'en' NOT NULL,
	`ordinal` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_bindings_episode_role_language_unique` ON `media_bindings` (`episode_id`,`role`,`language`,`ordinal`);--> statement-breakpoint
CREATE INDEX `media_bindings_asset_idx` ON `media_bindings` (`asset_id`);--> statement-breakpoint
CREATE TABLE `playback_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`user_email` text NOT NULL,
	`episode_id` text NOT NULL,
	`position_ms` integer DEFAULT 0 NOT NULL,
	`duration_ms` integer DEFAULT 0 NOT NULL,
	`completed` integer DEFAULT false NOT NULL,
	`last_event_id` text NOT NULL,
	`occurred_at` text NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playback_progress_user_episode_unique` ON `playback_progress` (`user_email`,`episode_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `playback_progress_event_unique` ON `playback_progress` (`last_event_id`);--> statement-breakpoint
CREATE TABLE `playback_progress_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_email` text NOT NULL,
	`episode_id` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`occurred_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `playback_progress_events_user_episode_idx` ON `playback_progress_events` (`user_email`,`episode_id`);--> statement-breakpoint
CREATE TABLE `playback_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_email` text NOT NULL,
	`device_id` text,
	`episode_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playback_sessions_token_hash_unique` ON `playback_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `playback_sessions_episode_expiry_idx` ON `playback_sessions` (`episode_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `playback_sessions_user_device_expiry_idx` ON `playback_sessions` (`user_email`,`device_id`,`expires_at`);