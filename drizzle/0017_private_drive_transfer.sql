CREATE TABLE IF NOT EXISTS `drive_transfer_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`provider` text DEFAULT 'google_drive' NOT NULL,
	`status` text DEFAULT 'not_connected' NOT NULL,
	`account_label` text,
	`scopes_json` text DEFAULT '[]' NOT NULL,
	`current_secret_ref` text,
	`token_expires_at` text,
	`last_verified_at` text,
	`last_error_code` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `drive_transfer_connections_provider_check` CHECK(`provider` = 'google_drive'),
	CONSTRAINT `drive_transfer_connections_status_check` CHECK(`status` IN ('not_connected', 'authorization_pending', 'connected', 'reauthorization_required', 'error', 'revoked')),
	CONSTRAINT `drive_transfer_connections_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drive_transfer_connections_org_provider_unique`
ON `drive_transfer_connections` (`organization_id`, `provider`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `drive_transfer_secret_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`purpose` text NOT NULL,
	`secret_version` integer NOT NULL,
	`algorithm` text DEFAULT 'AES-256-GCM' NOT NULL,
	`kdf` text DEFAULT 'HKDF-SHA-256' NOT NULL,
	`key_version` integer DEFAULT 1 NOT NULL,
	`kdf_salt` text NOT NULL,
	`iv` text NOT NULL,
	`aad_sha256` text NOT NULL,
	`ciphertext` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`connection_id`) REFERENCES `drive_transfer_connections`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `drive_transfer_secret_purpose_check` CHECK(`purpose` = 'oauth_token_bundle'),
	CONSTRAINT `drive_transfer_secret_algorithm_check` CHECK(`algorithm` = 'AES-256-GCM' AND `kdf` = 'HKDF-SHA-256' AND `key_version` = 1),
	CONSTRAINT `drive_transfer_secret_version_check` CHECK(`secret_version` >= 1),
	CONSTRAINT `drive_transfer_secret_aad_check` CHECK(length(`aad_sha256`) = 64 AND `aad_sha256` = lower(`aad_sha256`))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drive_transfer_secret_version_unique`
ON `drive_transfer_secret_versions` (`organization_id`, `connection_id`, `purpose`, `secret_version`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `drive_transfer_oauth_states` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`state_sha256` text NOT NULL,
	`initiated_by` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` text NOT NULL,
	`consumed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`connection_id`) REFERENCES `drive_transfer_connections`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `drive_transfer_oauth_state_hash_check` CHECK(length(`state_sha256`) = 64 AND `state_sha256` = lower(`state_sha256`)),
	CONSTRAINT `drive_transfer_oauth_state_status_check` CHECK(`status` IN ('pending', 'consumed', 'expired', 'revoked')),
	CONSTRAINT `drive_transfer_oauth_state_consumed_check` CHECK((`status` = 'consumed' AND `consumed_at` IS NOT NULL) OR (`status` <> 'consumed' AND `consumed_at` IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drive_transfer_oauth_state_hash_unique`
ON `drive_transfer_oauth_states` (`state_sha256`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `drive_transfer_oauth_actor_expiry_idx`
ON `drive_transfer_oauth_states` (`initiated_by`, `status`, `expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `drive_transfer_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`manifest_sha256` text NOT NULL,
	`status` text DEFAULT 'ready' NOT NULL,
	`total_items` integer NOT NULL,
	`total_bytes` integer NOT NULL,
	`automatic_publish` integer DEFAULT 0 NOT NULL,
	`automatic_syndication` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`started_by` text NOT NULL,
	`started_at` text,
	`paused_at` text,
	`completed_at` text,
	`last_checkpoint_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `drive_transfer_run_manifest_check` CHECK(length(`manifest_sha256`) = 64 AND `manifest_sha256` = lower(`manifest_sha256`)),
	CONSTRAINT `drive_transfer_run_status_check` CHECK(`status` IN ('ready', 'running', 'paused', 'completed_with_errors', 'completed', 'cancelled')),
	CONSTRAINT `drive_transfer_run_count_check` CHECK(`total_items` > 0 AND `total_bytes` > 0),
	CONSTRAINT `drive_transfer_run_release_lock_check` CHECK(`automatic_publish` = 0 AND `automatic_syndication` = 0),
	CONSTRAINT `drive_transfer_run_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drive_transfer_run_manifest_unique`
ON `drive_transfer_runs` (`organization_id`, `manifest_sha256`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `drive_transfer_items` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`media_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`source_file_id` text NOT NULL,
	`source_path` text NOT NULL,
	`source_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`source_snapshot_sha256` text,
	`source_revision_id` text,
	`source_content_sha256` text,
	`archive_object_version` text,
	`archive_manifest_sha256` text,
	`upload_id` text,
	`status` text DEFAULT 'waiting' NOT NULL,
	`transferred_bytes` integer DEFAULT 0 NOT NULL,
	`hashed_parts` integer DEFAULT 0 NOT NULL,
	`hashed_bytes` integer DEFAULT 0 NOT NULL,
	`sha256` text,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`retryable` integer DEFAULT 1 NOT NULL,
	`last_error_code` text,
	`lease_token` text,
	`lease_claimed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `drive_transfer_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `official_channel_media`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`upload_id`) REFERENCES `media_uploads`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `drive_transfer_item_status_check` CHECK(`status` IN ('waiting', 'preflighted', 'initializing', 'transferring', 'completing', 'verifying', 'archived_private', 'rights_hold', 'failed', 'cancelled')),
	CONSTRAINT `drive_transfer_item_bytes_check` CHECK(`byte_size` > 0 AND `transferred_bytes` BETWEEN 0 AND `byte_size` AND `hashed_bytes` BETWEEN 0 AND `byte_size` AND `hashed_parts` >= 0),
	CONSTRAINT `drive_transfer_item_sha_check` CHECK(`sha256` IS NULL OR (length(`sha256`) = 64 AND `sha256` = lower(`sha256`))),
	CONSTRAINT `drive_transfer_item_snapshot_check` CHECK(`source_snapshot_sha256` IS NULL OR (length(`source_snapshot_sha256`) = 64 AND `source_snapshot_sha256` = lower(`source_snapshot_sha256`))),
	CONSTRAINT `drive_transfer_item_revision_check` CHECK(`source_revision_id` IS NULL OR length(`source_revision_id`) BETWEEN 1 AND 255),
	CONSTRAINT `drive_transfer_item_source_hash_check` CHECK(`source_content_sha256` IS NULL OR (length(`source_content_sha256`) = 64 AND `source_content_sha256` = lower(`source_content_sha256`))),
	CONSTRAINT `drive_transfer_item_archive_version_check` CHECK(`archive_object_version` IS NULL OR length(`archive_object_version`) BETWEEN 1 AND 255),
	CONSTRAINT `drive_transfer_item_archive_manifest_check` CHECK(`archive_manifest_sha256` IS NULL OR (length(`archive_manifest_sha256`) = 64 AND `archive_manifest_sha256` = lower(`archive_manifest_sha256`))),
	CONSTRAINT `drive_transfer_item_retry_check` CHECK(`retryable` IN (0, 1)),
	CONSTRAINT `drive_transfer_item_archive_hash_check` CHECK(`status` NOT IN ('archived_private', 'rights_hold') OR (`sha256` IS NOT NULL AND `sha256` = `source_content_sha256` AND `source_revision_id` IS NOT NULL AND `archive_object_version` IS NOT NULL AND `archive_manifest_sha256` IS NOT NULL AND `hashed_bytes` = `byte_size`))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drive_transfer_item_run_media_unique`
ON `drive_transfer_items` (`run_id`, `media_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `drive_transfer_item_upload_unique`
ON `drive_transfer_items` (`upload_id`) WHERE `upload_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `drive_transfer_item_run_status_idx`
ON `drive_transfer_items` (`run_id`, `status`, `updated_at`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_secret_no_update`
BEFORE UPDATE ON `drive_transfer_secret_versions`
BEGIN SELECT RAISE(ABORT, 'drive transfer secrets are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_secret_no_delete`
BEFORE DELETE ON `drive_transfer_secret_versions`
BEGIN SELECT RAISE(ABORT, 'drive transfer secrets are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_oauth_transition_guard`
BEFORE UPDATE ON `drive_transfer_oauth_states`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`connection_id` IS NOT OLD.`connection_id`
	OR NEW.`state_sha256` IS NOT OLD.`state_sha256`
	OR NEW.`initiated_by` IS NOT OLD.`initiated_by`
	OR NEW.`expires_at` IS NOT OLD.`expires_at`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (OLD.`status` = 'pending' AND NEW.`status` IN ('consumed', 'expired', 'revoked')))
	OR (NEW.`consumed_at` IS NOT OLD.`consumed_at` AND NOT (OLD.`status` = 'pending' AND NEW.`status` = 'consumed' AND OLD.`consumed_at` IS NULL AND NEW.`consumed_at` IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'invalid drive oauth state transition'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_item_canonical_scope_insert`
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
			media.`source_path` = NEW.`source_filename`
			OR media.`source_path` LIKE '%/' || NEW.`source_filename`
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
	OR instr('/' || lower(replace(NEW.`source_path`, '\\', '/')) || '/', '/01. strategy/') > 0
	OR NEW.`source_file_id` IN ('1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg', '1P1t548M8ASIHRFt36XA9TXbQ4MLfES-z')
	OR lower(NEW.`source_filename`) LIKE '%letter of demand edco services (pty) ltd%'
BEGIN SELECT RAISE(ABORT, 'drive transfer item is outside the immutable canonical source set'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_item_source_identity_immutable`
BEFORE UPDATE OF `run_id`, `organization_id`, `media_id`, `channel_id`, `source_file_id`, `source_path`, `source_filename`, `mime_type`, `byte_size` ON `drive_transfer_items`
WHEN NEW.`run_id` IS NOT OLD.`run_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`media_id` IS NOT OLD.`media_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`source_file_id` IS NOT OLD.`source_file_id`
	OR NEW.`source_path` IS NOT OLD.`source_path`
	OR NEW.`source_filename` IS NOT OLD.`source_filename`
	OR NEW.`mime_type` IS NOT OLD.`mime_type`
	OR NEW.`byte_size` IS NOT OLD.`byte_size`
BEGIN SELECT RAISE(ABORT, 'drive transfer source identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_item_upload_scope_update`
BEFORE UPDATE OF `upload_id` ON `drive_transfer_items`
WHEN NEW.`upload_id` IS NOT NULL AND NOT EXISTS (
	SELECT 1 FROM `media_uploads` upload
	WHERE upload.`id` = NEW.`upload_id`
		AND upload.`organization_id` = NEW.`organization_id`
		AND upload.`channel_id` = NEW.`channel_id`
		AND upload.`target_media_id` = NEW.`media_id`
		AND upload.`intake_source` = 'drive_cloud_migration'
)
BEGIN SELECT RAISE(ABORT, 'drive transfer upload does not match the canonical item'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_item_snapshot_immutable`
BEFORE UPDATE OF `source_snapshot_sha256`, `source_revision_id`, `source_content_sha256`, `archive_object_version`, `archive_manifest_sha256` ON `drive_transfer_items`
WHEN (OLD.`source_snapshot_sha256` IS NOT NULL AND NEW.`source_snapshot_sha256` IS NOT OLD.`source_snapshot_sha256`)
	OR (OLD.`source_revision_id` IS NOT NULL AND NEW.`source_revision_id` IS NOT OLD.`source_revision_id`)
	OR (OLD.`source_content_sha256` IS NOT NULL AND NEW.`source_content_sha256` IS NOT OLD.`source_content_sha256`)
	OR (OLD.`archive_object_version` IS NOT NULL AND NEW.`archive_object_version` IS NOT OLD.`archive_object_version`)
	OR (OLD.`archive_manifest_sha256` IS NOT NULL AND NEW.`archive_manifest_sha256` IS NOT OLD.`archive_manifest_sha256`)
BEGIN SELECT RAISE(ABORT, 'drive transfer source snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_item_no_delete`
BEFORE DELETE ON `drive_transfer_items`
BEGIN SELECT RAISE(ABORT, 'drive transfer evidence cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `drive_transfer_run_no_delete`
BEFORE DELETE ON `drive_transfer_runs`
BEGIN SELECT RAISE(ABORT, 'drive transfer runs cannot be deleted'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO `drive_transfer_connections`
	(`id`, `organization_id`, `provider`, `status`, `scopes_json`, `version`,
	 `created_by`, `updated_by`, `created_at`, `updated_at`)
SELECT 'drive_connection_founding_library_v1', 'org_tngo', 'google_drive',
	'not_connected', '["https://www.googleapis.com/auth/drive.readonly"]', 1,
	'system@tngotv.com', 'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations` WHERE `id` = 'org_tngo';
