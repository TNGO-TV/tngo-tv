CREATE TABLE `channel_relationship_disclosures` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`disclosure_kind` text NOT NULL,
	`disclosure_text` text NOT NULL,
	`legal_entity_name` text,
	`version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`recorded_by` text NOT NULL,
	`effective_from` text NOT NULL,
	`effective_to` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `channel_relationship_version_unique` ON `channel_relationship_disclosures` (`channel_id`,`disclosure_kind`,`version`);--> statement-breakpoint
CREATE INDEX `channel_relationship_active_idx` ON `channel_relationship_disclosures` (`channel_id`,`status`);--> statement-breakpoint
CREATE TABLE `media_asset_events` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`upload_id` text,
	`from_status` text,
	`to_status` text NOT NULL,
	`actor_email` text NOT NULL,
	`reason_code` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`upload_id`) REFERENCES `media_uploads`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `media_asset_events_asset_created_idx` ON `media_asset_events` (`asset_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `media_processing_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`job_type` text NOT NULL,
	`provider` text DEFAULT 'unconfigured' NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`input_storage_key` text NOT NULL,
	`output_prefix` text NOT NULL,
	`profile_json` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error_code` text,
	`requested_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_processing_jobs_asset_type_unique` ON `media_processing_jobs` (`asset_id`,`job_type`);--> statement-breakpoint
CREATE INDEX `media_processing_jobs_status_created_idx` ON `media_processing_jobs` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `media_rights_declarations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`upload_id` text NOT NULL,
	`declaration_version` integer DEFAULT 1 NOT NULL,
	`terms_version` text NOT NULL,
	`declarant_email` text NOT NULL,
	`declaration_json` text NOT NULL,
	`declaration_sha256` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`upload_id`) REFERENCES `media_uploads`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_rights_upload_version_unique` ON `media_rights_declarations` (`upload_id`,`declaration_version`);--> statement-breakpoint
CREATE TABLE `media_upload_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`upload_id` text NOT NULL,
	`part_number` integer NOT NULL,
	`etag` text NOT NULL,
	`sha256` text NOT NULL,
	`byte_size` integer NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`upload_id`) REFERENCES `media_uploads`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_upload_parts_upload_number_unique` ON `media_upload_parts` (`upload_id`,`part_number`);--> statement-breakpoint
CREATE TABLE `media_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`programme_id` text,
	`episode_id` text,
	`initiated_by` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`initiation_request_sha256` text NOT NULL,
	`manufacturer_name` text NOT NULL,
	`title` text NOT NULL,
	`synopsis` text DEFAULT '' NOT NULL,
	`origin_label` text DEFAULT 'manufacturer_published' NOT NULL,
	`content_category` text NOT NULL,
	`model_names_json` text DEFAULT '[]' NOT NULL,
	`language` text DEFAULT 'en' NOT NULL,
	`rights_owner` text NOT NULL,
	`rights_confirmed` integer DEFAULT false NOT NULL,
	`music_rights_status` text DEFAULT 'unconfirmed' NOT NULL,
	`territory` text DEFAULT 'worldwide' NOT NULL,
	`commercial_disclosure` text DEFAULT '' NOT NULL,
	`public_release_confirmed` integer DEFAULT false NOT NULL,
	`filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`client_fingerprint_sha256` text NOT NULL,
	`part_size` integer NOT NULL,
	`total_parts` integer NOT NULL,
	`uploaded_bytes` integer DEFAULT 0 NOT NULL,
	`storage_key` text NOT NULL,
	`provider_upload_id` text NOT NULL,
	`active_part_number` integer,
	`active_part_claim` text,
	`active_part_claimed_at` text,
	`status` text DEFAULT 'initiated' NOT NULL,
	`client_sha256` text,
	`integrity_manifest_sha256` text,
	`archive_etag` text,
	`failure_code` text,
	`expires_at` text NOT NULL,
	`completed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`programme_id`) REFERENCES `programmes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_uploads_asset_unique` ON `media_uploads` (`asset_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `media_uploads_provider_upload_unique` ON `media_uploads` (`provider_upload_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `media_uploads_storage_key_unique` ON `media_uploads` (`storage_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `media_uploads_idempotency_unique` ON `media_uploads` (`organization_id`,`initiated_by`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `media_uploads_org_status_idx` ON `media_uploads` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `media_uploads_status_expiry_idx` ON `media_uploads` (`status`,`expires_at`);--> statement-breakpoint
CREATE INDEX `media_uploads_channel_created_idx` ON `media_uploads` (`channel_id`,`created_at`);
--> statement-breakpoint
CREATE TRIGGER `media_asset_events_no_update`
BEFORE UPDATE ON `media_asset_events`
BEGIN
	SELECT RAISE(ABORT, 'media_asset_events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `media_asset_events_no_delete`
BEFORE DELETE ON `media_asset_events`
BEGIN
	SELECT RAISE(ABORT, 'media_asset_events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `media_rights_declarations_no_update`
BEFORE UPDATE ON `media_rights_declarations`
BEGIN
	SELECT RAISE(ABORT, 'media_rights_declarations are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `media_rights_declarations_no_delete`
BEFORE DELETE ON `media_rights_declarations`
BEGIN
	SELECT RAISE(ABORT, 'media_rights_declarations are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `media_upload_parts_no_update`
BEFORE UPDATE ON `media_upload_parts`
BEGIN
	SELECT RAISE(ABORT, 'media_upload_parts are immutable integrity evidence');
END;
--> statement-breakpoint
CREATE TRIGGER `media_upload_parts_no_delete`
BEFORE DELETE ON `media_upload_parts`
BEGIN
	SELECT RAISE(ABORT, 'media_upload_parts are immutable integrity evidence');
END;
--> statement-breakpoint
CREATE TRIGGER `channel_relationship_disclosures_no_update`
BEFORE UPDATE ON `channel_relationship_disclosures`
BEGIN
	SELECT RAISE(ABORT, 'channel_relationship_disclosures are versioned records');
END;
--> statement-breakpoint
CREATE TRIGGER `channel_relationship_disclosures_no_delete`
BEFORE DELETE ON `channel_relationship_disclosures`
BEGIN
	SELECT RAISE(ABORT, 'channel_relationship_disclosures are versioned records');
END;
