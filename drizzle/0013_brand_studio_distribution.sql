CREATE UNIQUE INDEX IF NOT EXISTS `channels_org_id_unique` ON `channels` (`organization_id`,`id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`invited_email` text NOT NULL,
	`role` text DEFAULT 'brand_viewer' NOT NULL,
	`token_sha256` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` text NOT NULL,
	`invited_by` text NOT NULL,
	`accepted_by` text,
	`accepted_at` text,
	`revoked_by` text,
	`revoked_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_invitations_role_check` CHECK(`role` IN ('brand_admin', 'brand_editor', 'brand_viewer')),
	CONSTRAINT `channel_invitations_status_check` CHECK(`status` IN ('pending', 'accepted', 'revoked', 'expired')),
	CONSTRAINT `channel_invitations_email_normalized_check` CHECK(`invited_email` = lower(trim(`invited_email`))),
	CONSTRAINT `channel_invitations_token_sha256_check` CHECK(length(`token_sha256`) = 64 AND `token_sha256` = lower(`token_sha256`)),
	CONSTRAINT `channel_invitations_resolution_check` CHECK(
		(`status` = 'accepted' AND `accepted_by` = `invited_email` AND `accepted_at` IS NOT NULL AND `revoked_by` IS NULL AND `revoked_at` IS NULL)
		OR (`status` = 'revoked' AND `accepted_by` IS NULL AND `accepted_at` IS NULL AND `revoked_by` IS NOT NULL AND `revoked_at` IS NOT NULL)
		OR (`status` IN ('pending', 'expired') AND `accepted_by` IS NULL AND `accepted_at` IS NULL AND `revoked_by` IS NULL AND `revoked_at` IS NULL)
	)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_invitations_token_unique` ON `channel_invitations` (`token_sha256`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_invitations_pending_email_unique` ON `channel_invitations` (`channel_id`,`invited_email`) WHERE `status` = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_invitations_channel_status_expiry_idx` ON `channel_invitations` (`channel_id`,`status`,`expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`user_email` text NOT NULL,
	`account_user_id` text NOT NULL,
	`role` text DEFAULT 'brand_viewer' NOT NULL,
	`status` text DEFAULT 'invited' NOT NULL,
	`invitation_id` text NOT NULL,
	`invited_by` text NOT NULL,
	`invited_at` text NOT NULL,
	`activated_by` text,
	`activated_at` text,
	`suspended_by` text,
	`suspended_at` text,
	`revoked_by` text,
	`revoked_at` text,
	`revocation_reason` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`invitation_id`) REFERENCES `channel_invitations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_memberships_role_check` CHECK(`role` IN ('brand_admin', 'brand_editor', 'brand_viewer')),
	CONSTRAINT `channel_memberships_status_check` CHECK(`status` IN ('invited', 'active', 'suspended', 'revoked')),
	CONSTRAINT `channel_memberships_email_normalized_check` CHECK(`user_email` = lower(trim(`user_email`))),
	CONSTRAINT `channel_memberships_account_user_id_check` CHECK(length(`account_user_id`) BETWEEN 1 AND 200 AND `account_user_id` = trim(`account_user_id`)),
	CONSTRAINT `channel_memberships_activation_check` CHECK(`status` <> 'active' OR (`activated_by` IS NOT NULL AND `activated_at` IS NOT NULL)),
	CONSTRAINT `channel_memberships_suspension_check` CHECK(`status` <> 'suspended' OR (`suspended_by` IS NOT NULL AND `suspended_at` IS NOT NULL)),
	CONSTRAINT `channel_memberships_revocation_check` CHECK(`status` <> 'revoked' OR (`revoked_by` IS NOT NULL AND `revoked_at` IS NOT NULL AND `revocation_reason` IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_memberships_open_user_unique` ON `channel_memberships` (`channel_id`,`user_email`) WHERE `status` IN ('invited', 'active', 'suspended');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_memberships_open_account_unique` ON `channel_memberships` (`channel_id`,`account_user_id`) WHERE `status` IN ('invited', 'active', 'suspended');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_memberships_invitation_unique` ON `channel_memberships` (`invitation_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_memberships_user_status_idx` ON `channel_memberships` (`user_email`,`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_memberships_account_status_idx` ON `channel_memberships` (`account_user_id`,`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_memberships_channel_status_idx` ON `channel_memberships` (`channel_id`,`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_social_links` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`provider` text NOT NULL,
	`label` text NOT NULL,
	`handle` text DEFAULT '' NOT NULL,
	`profile_url` text NOT NULL,
	`visibility` text DEFAULT 'draft' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_social_links_provider_check` CHECK(`provider` IN ('website', 'youtube', 'facebook', 'instagram', 'x', 'tiktok', 'rumble', 'twitch', 'linkedin')),
	CONSTRAINT `channel_social_links_visibility_check` CHECK(`visibility` IN ('draft', 'pending_review', 'public', 'hidden'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_social_links_channel_url_unique` ON `channel_social_links` (`channel_id`,`profile_url`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_social_links_visibility_order_idx` ON `channel_social_links` (`channel_id`,`visibility`,`sort_order`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_secret_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`purpose` text NOT NULL,
	`secret_version` integer NOT NULL,
	`algorithm` text DEFAULT 'AES-256-GCM' NOT NULL,
	`kdf` text DEFAULT 'HKDF-SHA-256' NOT NULL,
	`key_version` integer NOT NULL,
	`kdf_salt` text,
	`iv` text,
	`aad_sha256` text NOT NULL,
	`ciphertext` text,
	`expires_at` text,
	`created_by` text NOT NULL,
	`destroyed_by` text,
	`destroyed_at` text,
	`destruction_reason` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_secret_versions_subject_type_check` CHECK(`subject_type` IN ('distribution_connection', 'distribution_destination', 'oauth_state', 'live_event')),
	CONSTRAINT `channel_secret_versions_purpose_check` CHECK(`purpose` IN ('oauth_token_bundle', 'pkce_verifier', 'rtmp_stream_key', 'live_ingest_key')),
	CONSTRAINT `channel_secret_versions_algorithm_check` CHECK(`algorithm` = 'AES-256-GCM' AND `kdf` = 'HKDF-SHA-256'),
	CONSTRAINT `channel_secret_versions_version_check` CHECK(`secret_version` >= 1 AND `key_version` >= 1),
	CONSTRAINT `channel_secret_versions_aad_sha256_check` CHECK(length(`aad_sha256`) = 64 AND `aad_sha256` = lower(`aad_sha256`)),
	CONSTRAINT `channel_secret_versions_sealed_or_destroyed_check` CHECK(
		(`ciphertext` IS NOT NULL AND `kdf_salt` IS NOT NULL AND `iv` IS NOT NULL AND `destroyed_by` IS NULL AND `destroyed_at` IS NULL AND `destruction_reason` IS NULL)
		OR (`ciphertext` IS NULL AND `kdf_salt` IS NULL AND `iv` IS NULL AND `destroyed_by` IS NOT NULL AND `destroyed_at` IS NOT NULL AND `destruction_reason` IS NOT NULL)
	)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_secret_versions_subject_version_unique` ON `channel_secret_versions` (`organization_id`,`channel_id`,`subject_type`,`subject_id`,`purpose`,`secret_version`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_secret_versions_subject_idx` ON `channel_secret_versions` (`channel_id`,`subject_type`,`subject_id`,`purpose`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_distribution_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`provider` text NOT NULL,
	`display_name` text NOT NULL,
	`auth_mode` text NOT NULL,
	`status` text DEFAULT 'not_connected' NOT NULL,
	`external_account_ref` text,
	`external_account_label` text,
	`profile_url` text,
	`scopes_json` text DEFAULT '[]' NOT NULL,
	`capabilities_json` text DEFAULT '[]' NOT NULL,
	`current_secret_ref` text,
	`token_expires_at` text,
	`last_verified_at` text,
	`last_error_code` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`revoked_by` text,
	`revoked_at` text,
	`revocation_reason` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`current_secret_ref`) REFERENCES `channel_secret_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_distribution_connections_provider_check` CHECK(`provider` IN ('youtube', 'facebook', 'instagram', 'x', 'tiktok', 'rumble', 'twitch', 'custom_rtmp')),
	CONSTRAINT `channel_distribution_connections_auth_mode_check` CHECK(`auth_mode` IN ('oauth', 'manual_live')),
	CONSTRAINT `channel_distribution_connections_provider_auth_check` CHECK((`provider` = 'custom_rtmp' AND `auth_mode` = 'manual_live') OR (`provider` <> 'custom_rtmp' AND `auth_mode` IN ('oauth', 'manual_live'))),
	CONSTRAINT `channel_distribution_connections_status_check` CHECK(`status` IN ('not_connected', 'authorization_pending', 'connected', 'reauthorization_required', 'revocation_pending', 'error', 'revoked')),
	CONSTRAINT `channel_distribution_connections_revocation_check` CHECK(`status` <> 'revoked' OR (`revoked_by` IS NOT NULL AND `revoked_at` IS NOT NULL AND `revocation_reason` IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_distribution_connections_channel_status_idx` ON `channel_distribution_connections` (`channel_id`,`status`,`provider`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_distribution_connections_external_unique` ON `channel_distribution_connections` (`organization_id`,`provider`,`external_account_ref`) WHERE `external_account_ref` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_distribution_destinations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`external_destination_ref` text NOT NULL,
	`destination_type` text NOT NULL,
	`display_name` text NOT NULL,
	`profile_url` text,
	`capabilities_json` text DEFAULT '[]' NOT NULL,
	`secret_ref` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`last_verified_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`connection_id`) REFERENCES `channel_distribution_connections`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`secret_ref`) REFERENCES `channel_secret_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_distribution_destinations_type_check` CHECK(`destination_type` IN ('channel', 'page', 'profile', 'live_endpoint', 'custom_rtmp')),
	CONSTRAINT `channel_distribution_destinations_status_check` CHECK(`status` IN ('draft', 'pending_review', 'ready', 'disabled', 'revoked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_distribution_destinations_external_unique` ON `channel_distribution_destinations` (`connection_id`,`external_destination_ref`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_distribution_destinations_status_idx` ON `channel_distribution_destinations` (`channel_id`,`status`,`destination_type`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_oauth_states` (
	`id` text PRIMARY KEY NOT NULL,
	`state_sha256` text NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`provider` text NOT NULL,
	`initiated_by` text NOT NULL,
	`return_to` text DEFAULT '/brand-studio' NOT NULL,
	`pkce_secret_ref` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` text NOT NULL,
	`consumed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`connection_id`) REFERENCES `channel_distribution_connections`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`pkce_secret_ref`) REFERENCES `channel_secret_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_oauth_states_provider_check` CHECK(`provider` IN ('youtube', 'facebook', 'instagram', 'x', 'tiktok', 'rumble', 'twitch')),
	CONSTRAINT `channel_oauth_states_status_check` CHECK(`status` IN ('pending', 'consumed', 'expired', 'revoked')),
	CONSTRAINT `channel_oauth_states_hash_check` CHECK(length(`state_sha256`) = 64 AND `state_sha256` = lower(`state_sha256`)),
	CONSTRAINT `channel_oauth_states_consumed_check` CHECK((`status` = 'consumed' AND `consumed_at` IS NOT NULL) OR (`status` <> 'consumed' AND `consumed_at` IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_oauth_states_hash_unique` ON `channel_oauth_states` (`state_sha256`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_oauth_states_actor_expiry_idx` ON `channel_oauth_states` (`initiated_by`,`status`,`expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `media_distribution_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`media_id` text,
	`live_event_id` text,
	`distribution_kind` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`current_version_number` integer DEFAULT 0 NOT NULL,
	`automatic_dispatch` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`cancelled_by` text,
	`cancelled_at` text,
	`cancellation_reason` text,
	`revoked_by` text,
	`revoked_at` text,
	`revocation_reason` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`media_id`) REFERENCES `official_channel_media`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`live_event_id`) REFERENCES `live_events`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `media_distribution_plans_kind_check` CHECK(`distribution_kind` IN ('vod_publish', 'live_simulcast')),
	CONSTRAINT `media_distribution_plans_status_check` CHECK(`status` IN ('draft', 'pending_review', 'approved', 'rejected', 'awaiting_final_confirmation', 'confirmed', 'scheduled', 'ready_for_dispatch', 'cancelled', 'revoked')),
	CONSTRAINT `media_distribution_plans_source_check` CHECK((`distribution_kind` = 'vod_publish' AND `media_id` IS NOT NULL AND `live_event_id` IS NULL) OR (`distribution_kind` = 'live_simulcast' AND `live_event_id` IS NOT NULL AND `media_id` IS NULL)),
	CONSTRAINT `media_distribution_plans_manual_dispatch_check` CHECK(`automatic_dispatch` = 0),
	CONSTRAINT `media_distribution_plans_version_check` CHECK(`current_version_number` >= 0 AND `version` >= 1),
	CONSTRAINT `media_distribution_plans_cancellation_check` CHECK(`status` <> 'cancelled' OR (`cancelled_by` IS NOT NULL AND `cancelled_at` IS NOT NULL AND `cancellation_reason` IS NOT NULL)),
	CONSTRAINT `media_distribution_plans_revocation_check` CHECK(`status` <> 'revoked' OR (`revoked_by` IS NOT NULL AND `revoked_at` IS NOT NULL AND `revocation_reason` IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_plans_channel_status_idx` ON `media_distribution_plans` (`channel_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_plans_media_idx` ON `media_distribution_plans` (`media_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_plans_live_event_idx` ON `media_distribution_plans` (`live_event_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `media_distribution_plan_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`revision_number` integer NOT NULL,
	`destination_title` text NOT NULL,
	`destination_description` text DEFAULT '' NOT NULL,
	`privacy_status` text DEFAULT 'private' NOT NULL,
	`scheduled_for` text,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`screening_status` text DEFAULT 'not_screened' NOT NULL,
	`screening_policy_version` text DEFAULT '' NOT NULL,
	`screening_result_json` text DEFAULT '{}' NOT NULL,
	`snapshot_json` text NOT NULL,
	`snapshot_sha256` text NOT NULL,
	`destination_set_sha256` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_id`) REFERENCES `media_distribution_plans`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `media_distribution_plan_versions_revision_check` CHECK(`revision_number` >= 1),
	CONSTRAINT `media_distribution_plan_versions_privacy_check` CHECK(`privacy_status` IN ('private', 'unlisted', 'public')),
	CONSTRAINT `media_distribution_plan_versions_screening_check` CHECK(`screening_status` IN ('not_screened', 'passed', 'warning', 'blocked')),
	CONSTRAINT `media_distribution_plan_versions_snapshot_hash_check` CHECK(length(`snapshot_sha256`) = 64 AND `snapshot_sha256` = lower(`snapshot_sha256`)),
	CONSTRAINT `media_distribution_plan_versions_destination_hash_check` CHECK(length(`destination_set_sha256`) = 64 AND `destination_set_sha256` = lower(`destination_set_sha256`))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_plan_versions_plan_revision_unique` ON `media_distribution_plan_versions` (`plan_id`,`revision_number`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_plan_versions_channel_created_idx` ON `media_distribution_plan_versions` (`channel_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `media_distribution_plan_version_destinations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`plan_version_id` text NOT NULL,
	`destination_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_version_id`) REFERENCES `media_distribution_plan_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`destination_id`) REFERENCES `channel_distribution_destinations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `media_distribution_plan_version_destinations_position_check` CHECK(`position` >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_plan_version_destinations_unique` ON `media_distribution_plan_version_destinations` (`plan_version_id`,`destination_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_plan_version_destinations_destination_idx` ON `media_distribution_plan_version_destinations` (`destination_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `media_distribution_approval_events` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`plan_version_id` text NOT NULL,
	`event_type` text NOT NULL,
	`supersedes_approval_id` text,
	`actor_email` text NOT NULL,
	`actor_role` text NOT NULL,
	`policy_version` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`reason_codes_json` text DEFAULT '[]' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_id`) REFERENCES `media_distribution_plans`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_version_id`) REFERENCES `media_distribution_plan_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `media_distribution_approval_events_supersedes_fk` FOREIGN KEY (`supersedes_approval_id`) REFERENCES `media_distribution_approval_events`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `media_distribution_approval_events_type_check` CHECK(`event_type` IN ('approved', 'rejected', 'revoked')),
	CONSTRAINT `media_distribution_approval_events_role_check` CHECK(`actor_role` = 'platform_owner'),
	CONSTRAINT `media_distribution_approval_events_supersedes_check` CHECK((`event_type` = 'revoked' AND `supersedes_approval_id` IS NOT NULL) OR (`event_type` <> 'revoked' AND `supersedes_approval_id` IS NULL)),
	CONSTRAINT `media_distribution_approval_events_evidence_hash_check` CHECK(length(`evidence_sha256`) = 64 AND `evidence_sha256` = lower(`evidence_sha256`))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_approval_events_terminal_unique` ON `media_distribution_approval_events` (`plan_version_id`) WHERE `event_type` IN ('approved', 'rejected');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_approval_events_supersedes_unique` ON `media_distribution_approval_events` (`supersedes_approval_id`) WHERE `supersedes_approval_id` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_approval_events_request_unique` ON `media_distribution_approval_events` (`organization_id`,`request_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_approval_events_plan_created_idx` ON `media_distribution_approval_events` (`plan_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `media_distribution_final_confirmations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`plan_version_id` text NOT NULL,
	`approval_event_id` text NOT NULL,
	`actor_email` text NOT NULL,
	`actor_role` text NOT NULL,
	`snapshot_sha256` text NOT NULL,
	`destination_set_sha256` text NOT NULL,
	`scheduled_for` text,
	`confirmation_sha256` text NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_id`) REFERENCES `media_distribution_plans`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_version_id`) REFERENCES `media_distribution_plan_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approval_event_id`) REFERENCES `media_distribution_approval_events`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `media_distribution_final_confirmations_role_check` CHECK(`actor_role` = 'brand_admin'),
	CONSTRAINT `media_distribution_final_confirmations_hashes_check` CHECK(
		length(`snapshot_sha256`) = 64 AND `snapshot_sha256` = lower(`snapshot_sha256`)
		AND length(`destination_set_sha256`) = 64 AND `destination_set_sha256` = lower(`destination_set_sha256`)
		AND length(`confirmation_sha256`) = 64 AND `confirmation_sha256` = lower(`confirmation_sha256`)
	)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_final_confirmations_version_unique` ON `media_distribution_final_confirmations` (`plan_version_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `media_distribution_final_confirmations_request_unique` ON `media_distribution_final_confirmations` (`organization_id`,`request_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `media_distribution_final_confirmations_plan_created_idx` ON `media_distribution_final_confirmations` (`plan_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`actor_email` text NOT NULL,
	`actor_role` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`request_id` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`payload_sha256` text NOT NULL,
	`occurred_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `channel_audit_events_payload_hash_check` CHECK(length(`payload_sha256`) = 64 AND `payload_sha256` = lower(`payload_sha256`))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_audit_events_channel_occurred_idx` ON `channel_audit_events` (`channel_id`,`occurred_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_audit_events_org_occurred_idx` ON `channel_audit_events` (`organization_id`,`occurred_at`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_invitations_tenant_insert`
BEFORE INSERT ON `channel_invitations`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_invitations_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_invitations`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_invitations_transition_guard`
BEFORE UPDATE ON `channel_invitations`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`invited_email` IS NOT OLD.`invited_email`
	OR NEW.`role` IS NOT OLD.`role`
	OR NEW.`token_sha256` IS NOT OLD.`token_sha256`
	OR NEW.`expires_at` IS NOT OLD.`expires_at`
	OR NEW.`invited_by` IS NOT OLD.`invited_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (OLD.`status` = 'pending' AND NEW.`status` IN ('accepted', 'revoked', 'expired')))
	OR (NEW.`status` = 'accepted' AND julianday(NEW.`expires_at`) <= julianday('now'))
BEGIN SELECT RAISE(ABORT, 'invalid invitation mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_invitations_no_delete`
BEFORE DELETE ON `channel_invitations`
BEGIN SELECT RAISE(ABORT, 'channel invitations cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_memberships_tenant_insert`
BEFORE INSERT ON `channel_memberships`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR NOT EXISTS (SELECT 1 FROM `channel_invitations` WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `invited_email` = NEW.`user_email` AND `role` = NEW.`role` AND ((NEW.`status` = 'invited' AND `status` = 'pending') OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted')))
BEGIN SELECT RAISE(ABORT, 'channel membership tenant or invitation mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_memberships_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`invitation_id`,`user_email`,`role`,`status` ON `channel_memberships`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR NOT EXISTS (SELECT 1 FROM `channel_invitations` WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `invited_email` = NEW.`user_email` AND `role` = NEW.`role` AND ((NEW.`status` = 'invited' AND `status` = 'pending') OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted')))
BEGIN SELECT RAISE(ABORT, 'channel membership tenant or invitation mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_memberships_transition_guard`
BEFORE UPDATE ON `channel_memberships`
WHEN NEW.`id` IS NOT OLD.`id` OR NEW.`organization_id` IS NOT OLD.`organization_id` OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`invitation_id` IS NOT OLD.`invitation_id`
	OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`invited_at` IS NOT OLD.`invited_at` OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'invited' AND NEW.`status` IN ('active', 'revoked'))
		OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'revoked'))
		OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'revoked'))
	))
BEGIN SELECT RAISE(ABORT, 'invalid channel membership mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_memberships_no_delete`
BEFORE DELETE ON `channel_memberships`
BEGIN SELECT RAISE(ABORT, 'channel memberships cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_memberships_active_brand_insert`
BEFORE INSERT ON `channel_memberships`
WHEN NEW.`status` = 'active' AND NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `verification_status` = 'verified' AND `publishing_status` = 'active')
BEGIN SELECT RAISE(ABORT, 'active membership requires an active verified brand channel'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_memberships_active_brand_update`
BEFORE UPDATE OF `status`,`channel_id`,`organization_id` ON `channel_memberships`
WHEN NEW.`status` = 'active' AND NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `verification_status` = 'verified' AND `publishing_status` = 'active')
BEGIN SELECT RAISE(ABORT, 'active membership requires an active verified brand channel'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_social_links_tenant_insert`
BEFORE INSERT ON `channel_social_links`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
BEGIN SELECT RAISE(ABORT, 'channel social link tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_social_links_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_social_links`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
BEGIN SELECT RAISE(ABORT, 'channel social link tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_social_links_public_brand_insert`
BEFORE INSERT ON `channel_social_links`
WHEN NEW.`visibility` = 'public' AND NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `verification_status` = 'verified' AND `publishing_status` = 'active')
BEGIN SELECT RAISE(ABORT, 'public social link requires an active verified brand channel'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_social_links_public_brand_update`
BEFORE UPDATE OF `visibility`,`channel_id`,`organization_id` ON `channel_social_links`
WHEN NEW.`visibility` = 'public' AND NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `verification_status` = 'verified' AND `publishing_status` = 'active')
BEGIN SELECT RAISE(ABORT, 'public social link requires an active verified brand channel'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_secret_versions_tenant_insert`
BEFORE INSERT ON `channel_secret_versions`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR (NEW.`subject_type` = 'distribution_connection' AND NEW.`purpose` <> 'oauth_token_bundle')
	OR (NEW.`subject_type` = 'distribution_destination' AND NEW.`purpose` <> 'rtmp_stream_key')
	OR (NEW.`subject_type` = 'oauth_state' AND NEW.`purpose` <> 'pkce_verifier')
	OR (NEW.`subject_type` = 'live_event' AND NEW.`purpose` <> 'live_ingest_key')
	OR (NEW.`subject_type` = 'distribution_connection' AND NOT EXISTS (SELECT 1 FROM `channel_distribution_connections` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`subject_type` = 'distribution_destination' AND NOT EXISTS (SELECT 1 FROM `channel_distribution_destinations` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`subject_type` = 'oauth_state' AND NOT EXISTS (SELECT 1 FROM `channel_oauth_states` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`subject_type` = 'live_event' AND NOT EXISTS (SELECT 1 FROM `live_events` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'channel secret tenant or subject mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_secret_versions_oauth_lifecycle_insert`
BEFORE INSERT ON `channel_secret_versions`
WHEN NEW.`subject_type` = 'distribution_connection'
	AND NEW.`purpose` = 'oauth_token_bundle'
	AND NOT EXISTS (
		SELECT 1
		FROM `channel_distribution_connections`
		WHERE `id` = NEW.`subject_id`
			AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id`
			AND `provider` = 'youtube'
			AND `auth_mode` = 'oauth'
			AND `status` = 'authorization_pending'
	)
BEGIN SELECT RAISE(ABORT, 'oauth token secret requires an authorization-pending YouTube connection'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_secret_versions_destroy_only`
BEFORE UPDATE ON `channel_secret_versions`
WHEN NOT (
	OLD.`ciphertext` IS NOT NULL AND OLD.`kdf_salt` IS NOT NULL AND OLD.`iv` IS NOT NULL
	AND NEW.`ciphertext` IS NULL AND NEW.`kdf_salt` IS NULL AND NEW.`iv` IS NULL
	AND NEW.`destroyed_by` IS NOT NULL AND NEW.`destroyed_at` IS NOT NULL AND NEW.`destruction_reason` IS NOT NULL
	AND NEW.`id` IS OLD.`id` AND NEW.`organization_id` IS OLD.`organization_id` AND NEW.`channel_id` IS OLD.`channel_id`
	AND NEW.`subject_type` IS OLD.`subject_type` AND NEW.`subject_id` IS OLD.`subject_id` AND NEW.`purpose` IS OLD.`purpose`
	AND NEW.`secret_version` IS OLD.`secret_version` AND NEW.`algorithm` IS OLD.`algorithm` AND NEW.`kdf` IS OLD.`kdf`
	AND NEW.`key_version` IS OLD.`key_version` AND NEW.`aad_sha256` IS OLD.`aad_sha256` AND NEW.`expires_at` IS OLD.`expires_at`
	AND NEW.`created_by` IS OLD.`created_by` AND NEW.`created_at` IS OLD.`created_at`
)
BEGIN SELECT RAISE(ABORT, 'secret versions are immutable except one-way destruction'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_secret_versions_no_delete`
BEFORE DELETE ON `channel_secret_versions`
BEGIN SELECT RAISE(ABORT, 'secret versions cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_distribution_connections_tenant_insert`
BEFORE INSERT ON `channel_distribution_connections`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR (NEW.`current_secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`current_secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'distribution_connection' AND `subject_id` = NEW.`id` AND `purpose` = 'oauth_token_bundle' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'distribution connection tenant or secret mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_distribution_connections_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`current_secret_ref` ON `channel_distribution_connections`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR (NEW.`current_secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`current_secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'distribution_connection' AND `subject_id` = NEW.`id` AND `purpose` = 'oauth_token_bundle' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'distribution connection tenant or secret mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_distribution_destinations_tenant_insert`
BEFORE INSERT ON `channel_distribution_destinations`
WHEN NOT EXISTS (SELECT 1 FROM `channel_distribution_connections` WHERE `id` = NEW.`connection_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`)
	OR (NEW.`secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'distribution_destination' AND `subject_id` = NEW.`id` AND `purpose` = 'rtmp_stream_key' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'distribution destination tenant, connection, or secret mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_distribution_destinations_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`connection_id`,`secret_ref` ON `channel_distribution_destinations`
WHEN NOT EXISTS (SELECT 1 FROM `channel_distribution_connections` WHERE `id` = NEW.`connection_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`)
	OR (NEW.`secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'distribution_destination' AND `subject_id` = NEW.`id` AND `purpose` = 'rtmp_stream_key' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'distribution destination tenant, connection, or secret mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_distribution_destinations_readiness_insert`
BEFORE INSERT ON `channel_distribution_destinations`
WHEN NEW.`status` IN ('pending_review', 'ready')
	AND NOT (
		EXISTS (
			SELECT 1
			FROM `channel_distribution_connections` dc
			JOIN `channel_secret_versions` sv
				ON sv.`id` = dc.`current_secret_ref`
				AND sv.`organization_id` = dc.`organization_id`
				AND sv.`channel_id` = dc.`channel_id`
				AND sv.`subject_type` = 'distribution_connection'
				AND sv.`subject_id` = dc.`id`
				AND sv.`purpose` = 'oauth_token_bundle'
				AND sv.`ciphertext` IS NOT NULL
				AND sv.`kdf_salt` IS NOT NULL
				AND sv.`iv` IS NOT NULL
				AND sv.`destroyed_at` IS NULL
				AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
			WHERE dc.`id` = NEW.`connection_id`
				AND dc.`organization_id` = NEW.`organization_id`
				AND dc.`channel_id` = NEW.`channel_id`
				AND dc.`provider` = 'youtube'
				AND dc.`auth_mode` = 'oauth'
				AND dc.`status` = 'connected'
				AND dc.`external_account_ref` IS NOT NULL
				AND dc.`external_account_ref` = NEW.`external_destination_ref`
				AND dc.`token_expires_at` IS NOT NULL
				AND julianday(dc.`token_expires_at`) > julianday('now')
				AND NEW.`secret_ref` IS NULL
		)
		OR (
			NEW.`status` = 'ready'
			AND EXISTS (
				SELECT 1
				FROM `channel_distribution_connections` dc
				JOIN `channel_secret_versions` sv
					ON sv.`id` = NEW.`secret_ref`
					AND sv.`organization_id` = dc.`organization_id`
					AND sv.`channel_id` = dc.`channel_id`
					AND sv.`subject_type` = 'distribution_destination'
					AND sv.`subject_id` = NEW.`id`
					AND sv.`purpose` = 'rtmp_stream_key'
					AND sv.`ciphertext` IS NOT NULL
					AND sv.`kdf_salt` IS NOT NULL
					AND sv.`iv` IS NOT NULL
					AND sv.`destroyed_at` IS NULL
					AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
				WHERE dc.`id` = NEW.`connection_id`
					AND dc.`organization_id` = NEW.`organization_id`
					AND dc.`channel_id` = NEW.`channel_id`
					AND dc.`auth_mode` = 'manual_live'
					AND dc.`status` = 'connected'
			)
		)
	)
BEGIN SELECT RAISE(ABORT, 'distribution destination readiness requires active credentials'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_distribution_destinations_readiness_update`
BEFORE UPDATE ON `channel_distribution_destinations`
WHEN NEW.`status` IN ('pending_review', 'ready')
	AND NOT (
		EXISTS (
			SELECT 1
			FROM `channel_distribution_connections` dc
			JOIN `channel_secret_versions` sv
				ON sv.`id` = dc.`current_secret_ref`
				AND sv.`organization_id` = dc.`organization_id`
				AND sv.`channel_id` = dc.`channel_id`
				AND sv.`subject_type` = 'distribution_connection'
				AND sv.`subject_id` = dc.`id`
				AND sv.`purpose` = 'oauth_token_bundle'
				AND sv.`ciphertext` IS NOT NULL
				AND sv.`kdf_salt` IS NOT NULL
				AND sv.`iv` IS NOT NULL
				AND sv.`destroyed_at` IS NULL
				AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
			WHERE dc.`id` = NEW.`connection_id`
				AND dc.`organization_id` = NEW.`organization_id`
				AND dc.`channel_id` = NEW.`channel_id`
				AND dc.`provider` = 'youtube'
				AND dc.`auth_mode` = 'oauth'
				AND dc.`status` = 'connected'
				AND dc.`external_account_ref` IS NOT NULL
				AND dc.`external_account_ref` = NEW.`external_destination_ref`
				AND dc.`token_expires_at` IS NOT NULL
				AND julianday(dc.`token_expires_at`) > julianday('now')
				AND NEW.`secret_ref` IS NULL
		)
		OR (
			NEW.`status` = 'ready'
			AND EXISTS (
				SELECT 1
				FROM `channel_distribution_connections` dc
				JOIN `channel_secret_versions` sv
					ON sv.`id` = NEW.`secret_ref`
					AND sv.`organization_id` = dc.`organization_id`
					AND sv.`channel_id` = dc.`channel_id`
					AND sv.`subject_type` = 'distribution_destination'
					AND sv.`subject_id` = NEW.`id`
					AND sv.`purpose` = 'rtmp_stream_key'
					AND sv.`ciphertext` IS NOT NULL
					AND sv.`kdf_salt` IS NOT NULL
					AND sv.`iv` IS NOT NULL
					AND sv.`destroyed_at` IS NULL
					AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
				WHERE dc.`id` = NEW.`connection_id`
					AND dc.`organization_id` = NEW.`organization_id`
					AND dc.`channel_id` = NEW.`channel_id`
					AND dc.`auth_mode` = 'manual_live'
					AND dc.`status` = 'connected'
			)
		)
	)
BEGIN SELECT RAISE(ABORT, 'distribution destination readiness requires active credentials'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_oauth_states_tenant_insert`
BEFORE INSERT ON `channel_oauth_states`
WHEN NOT EXISTS (SELECT 1 FROM `channel_distribution_connections` WHERE `id` = NEW.`connection_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `provider` = NEW.`provider` AND `auth_mode` = 'oauth')
	OR (NEW.`pkce_secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`pkce_secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'oauth_state' AND `subject_id` = NEW.`id` AND `purpose` = 'pkce_verifier' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'oauth state tenant, connection, or PKCE secret mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_oauth_states_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`connection_id`,`provider`,`pkce_secret_ref` ON `channel_oauth_states`
WHEN NOT EXISTS (SELECT 1 FROM `channel_distribution_connections` WHERE `id` = NEW.`connection_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `provider` = NEW.`provider` AND `auth_mode` = 'oauth')
	OR (NEW.`pkce_secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`pkce_secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'oauth_state' AND `subject_id` = NEW.`id` AND `purpose` = 'pkce_verifier' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'oauth state tenant, connection, or PKCE secret mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_oauth_states_transition_guard`
BEFORE UPDATE ON `channel_oauth_states`
WHEN NEW.`id` IS NOT OLD.`id` OR NEW.`state_sha256` IS NOT OLD.`state_sha256` OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id` OR NEW.`connection_id` IS NOT OLD.`connection_id` OR NEW.`provider` IS NOT OLD.`provider`
	OR NEW.`initiated_by` IS NOT OLD.`initiated_by` OR NEW.`return_to` IS NOT OLD.`return_to` OR NEW.`expires_at` IS NOT OLD.`expires_at`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (OLD.`pkce_secret_ref` IS NOT NULL AND NEW.`pkce_secret_ref` IS NOT OLD.`pkce_secret_ref`)
	OR (NEW.`consumed_at` IS NOT OLD.`consumed_at` AND NOT (OLD.`status` = 'pending' AND NEW.`status` = 'consumed' AND OLD.`consumed_at` IS NULL AND NEW.`consumed_at` IS NOT NULL))
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (OLD.`status` = 'pending' AND NEW.`status` IN ('consumed', 'expired', 'revoked')))
BEGIN SELECT RAISE(ABORT, 'invalid oauth state mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plans_tenant_insert`
BEFORE INSERT ON `media_distribution_plans`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR (NEW.`distribution_kind` = 'vod_publish' AND NOT EXISTS (SELECT 1 FROM `official_channel_media` WHERE `id` = NEW.`media_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`distribution_kind` = 'live_simulcast' AND NOT EXISTS (SELECT 1 FROM `live_events` WHERE `id` = NEW.`live_event_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'distribution plan tenant or source mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plans_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`media_id`,`live_event_id`,`distribution_kind` ON `media_distribution_plans`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
	OR (NEW.`distribution_kind` = 'vod_publish' AND NOT EXISTS (SELECT 1 FROM `official_channel_media` WHERE `id` = NEW.`media_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`distribution_kind` = 'live_simulcast' AND NOT EXISTS (SELECT 1 FROM `live_events` WHERE `id` = NEW.`live_event_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'distribution plan tenant or source mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plans_transition_guard`
BEFORE UPDATE OF `status` ON `media_distribution_plans`
WHEN NEW.`status` IS NOT OLD.`status` AND NOT (
	(OLD.`status` = 'draft' AND NEW.`status` IN ('pending_review', 'cancelled'))
	OR (OLD.`status` = 'pending_review' AND NEW.`status` IN ('draft', 'approved', 'rejected', 'cancelled'))
	OR (OLD.`status` = 'approved' AND NEW.`status` IN ('awaiting_final_confirmation', 'revoked'))
	OR (OLD.`status` = 'awaiting_final_confirmation' AND NEW.`status` IN ('confirmed', 'revoked'))
	OR (OLD.`status` = 'confirmed' AND NEW.`status` IN ('scheduled', 'ready_for_dispatch', 'revoked'))
	OR (OLD.`status` = 'scheduled' AND NEW.`status` IN ('ready_for_dispatch', 'cancelled', 'revoked'))
	OR (OLD.`status` = 'ready_for_dispatch' AND NEW.`status` = 'revoked')
)
BEGIN SELECT RAISE(ABORT, 'invalid distribution plan transition'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plan_versions_tenant_insert`
BEFORE INSERT ON `media_distribution_plan_versions`
WHEN NOT EXISTS (SELECT 1 FROM `media_distribution_plans` WHERE `id` = NEW.`plan_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`)
BEGIN SELECT RAISE(ABORT, 'distribution plan version tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plan_version_destinations_tenant_insert`
BEFORE INSERT ON `media_distribution_plan_version_destinations`
WHEN NOT EXISTS (SELECT 1 FROM `media_distribution_plan_versions` WHERE `id` = NEW.`plan_version_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`)
	OR NOT EXISTS (
		SELECT 1
		FROM `channel_distribution_destinations` d
		JOIN `channel_distribution_connections` dc
			ON dc.`id` = d.`connection_id`
			AND dc.`organization_id` = d.`organization_id`
			AND dc.`channel_id` = d.`channel_id`
		WHERE d.`id` = NEW.`destination_id`
			AND d.`organization_id` = NEW.`organization_id`
			AND d.`channel_id` = NEW.`channel_id`
			AND d.`status` = 'ready'
			AND dc.`status` = 'connected'
			AND (
				(
					dc.`auth_mode` = 'oauth'
					AND dc.`current_secret_ref` IS NOT NULL
					AND dc.`token_expires_at` IS NOT NULL
					AND julianday(dc.`token_expires_at`) > julianday('now')
					AND EXISTS (
						SELECT 1
						FROM `channel_secret_versions` sv
						WHERE sv.`id` = dc.`current_secret_ref`
							AND sv.`organization_id` = dc.`organization_id`
							AND sv.`channel_id` = dc.`channel_id`
							AND sv.`subject_type` = 'distribution_connection'
							AND sv.`subject_id` = dc.`id`
							AND sv.`purpose` = 'oauth_token_bundle'
							AND sv.`ciphertext` IS NOT NULL
							AND sv.`kdf_salt` IS NOT NULL
							AND sv.`iv` IS NOT NULL
							AND sv.`destroyed_at` IS NULL
							AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
					)
				)
				OR (
					dc.`auth_mode` = 'manual_live'
					AND d.`secret_ref` IS NOT NULL
					AND EXISTS (
						SELECT 1
						FROM `channel_secret_versions` sv
						WHERE sv.`id` = d.`secret_ref`
							AND sv.`organization_id` = d.`organization_id`
							AND sv.`channel_id` = d.`channel_id`
							AND sv.`subject_type` = 'distribution_destination'
							AND sv.`subject_id` = d.`id`
							AND sv.`purpose` = 'rtmp_stream_key'
							AND sv.`ciphertext` IS NOT NULL
							AND sv.`kdf_salt` IS NOT NULL
							AND sv.`iv` IS NOT NULL
							AND sv.`destroyed_at` IS NULL
							AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
					)
				)
			)
	)
BEGIN SELECT RAISE(ABORT, 'plan version destination tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_approval_events_tenant_insert`
BEFORE INSERT ON `media_distribution_approval_events`
WHEN NOT EXISTS (SELECT 1 FROM `media_distribution_plan_versions` WHERE `id` = NEW.`plan_version_id` AND `plan_id` = NEW.`plan_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`)
	OR (NEW.`event_type` = 'approved' AND NOT EXISTS (SELECT 1 FROM `media_distribution_plan_versions` WHERE `id` = NEW.`plan_version_id` AND `screening_status` IN ('passed', 'warning')))
	OR (NEW.`event_type` = 'revoked' AND NOT EXISTS (SELECT 1 FROM `media_distribution_approval_events` WHERE `id` = NEW.`supersedes_approval_id` AND `event_type` = 'approved' AND `plan_id` = NEW.`plan_id` AND `plan_version_id` = NEW.`plan_version_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'approval event tenant, version, or superseded approval mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_final_confirmations_tenant_insert`
BEFORE INSERT ON `media_distribution_final_confirmations`
WHEN NOT EXISTS (SELECT 1 FROM `media_distribution_plan_versions` WHERE `id` = NEW.`plan_version_id` AND `plan_id` = NEW.`plan_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `snapshot_sha256` = NEW.`snapshot_sha256` AND `destination_set_sha256` = NEW.`destination_set_sha256` AND `scheduled_for` IS NEW.`scheduled_for`)
	OR NOT EXISTS (SELECT 1 FROM `media_distribution_approval_events` WHERE `id` = NEW.`approval_event_id` AND `event_type` = 'approved' AND `actor_role` = 'platform_owner' AND `actor_email` <> NEW.`actor_email` AND `plan_id` = NEW.`plan_id` AND `plan_version_id` = NEW.`plan_version_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`)
	OR EXISTS (SELECT 1 FROM `media_distribution_approval_events` WHERE `event_type` = 'revoked' AND `supersedes_approval_id` = NEW.`approval_event_id`)
BEGIN SELECT RAISE(ABORT, 'final confirmation tenant, snapshot, or approval mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_audit_events_tenant_insert`
BEFORE INSERT ON `channel_audit_events`
WHEN NOT EXISTS (SELECT 1 FROM `channels` WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id` AND `channel_type` = 'manufacturer')
BEGIN SELECT RAISE(ABORT, 'channel audit event tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_audit_events_youtube_oauth_connected_guard`
BEFORE INSERT ON `channel_audit_events`
WHEN NEW.`action` = 'youtube_oauth.connected'
	AND (
		NEW.`entity_type` <> 'channel_distribution_connection'
		OR json_valid(NEW.`payload_json`) <> 1
		OR NOT EXISTS (
			SELECT 1
			FROM `channel_distribution_connections` dc
			JOIN `channel_secret_versions` token_secret
				ON token_secret.`id` = dc.`current_secret_ref`
				AND token_secret.`organization_id` = dc.`organization_id`
				AND token_secret.`channel_id` = dc.`channel_id`
				AND token_secret.`subject_type` = 'distribution_connection'
				AND token_secret.`subject_id` = dc.`id`
				AND token_secret.`purpose` = 'oauth_token_bundle'
				AND token_secret.`ciphertext` IS NOT NULL
				AND token_secret.`kdf_salt` IS NOT NULL
				AND token_secret.`iv` IS NOT NULL
				AND token_secret.`destroyed_at` IS NULL
				AND (token_secret.`expires_at` IS NULL OR julianday(token_secret.`expires_at`) > julianday('now'))
			JOIN `channel_distribution_destinations` d
				ON d.`id` = json_extract(NEW.`payload_json`, '$.destinationId')
				AND d.`organization_id` = dc.`organization_id`
				AND d.`channel_id` = dc.`channel_id`
				AND d.`connection_id` = dc.`id`
				AND d.`external_destination_ref` = dc.`external_account_ref`
				AND d.`status` = 'pending_review'
				AND d.`secret_ref` IS NULL
			JOIN `channel_oauth_states` os
				ON os.`id` = json_extract(NEW.`payload_json`, '$.oauthStateId')
				AND os.`organization_id` = dc.`organization_id`
				AND os.`channel_id` = dc.`channel_id`
				AND os.`connection_id` = dc.`id`
				AND os.`provider` = 'youtube'
				AND os.`initiated_by` = NEW.`actor_email`
				AND os.`status` = 'consumed'
			JOIN `channel_secret_versions` pkce_secret
				ON pkce_secret.`id` = os.`pkce_secret_ref`
				AND pkce_secret.`organization_id` = os.`organization_id`
				AND pkce_secret.`channel_id` = os.`channel_id`
				AND pkce_secret.`subject_type` = 'oauth_state'
				AND pkce_secret.`subject_id` = os.`id`
				AND pkce_secret.`purpose` = 'pkce_verifier'
				AND pkce_secret.`ciphertext` IS NULL
				AND pkce_secret.`kdf_salt` IS NULL
				AND pkce_secret.`iv` IS NULL
				AND pkce_secret.`destroyed_at` IS NOT NULL
			WHERE dc.`id` = NEW.`entity_id`
				AND dc.`organization_id` = NEW.`organization_id`
				AND dc.`channel_id` = NEW.`channel_id`
				AND dc.`provider` = 'youtube'
				AND dc.`auth_mode` = 'oauth'
				AND dc.`status` = 'connected'
				AND dc.`external_account_ref` IS NOT NULL
				AND dc.`token_expires_at` IS NOT NULL
				AND julianday(dc.`token_expires_at`) > julianday('now')
				AND dc.`updated_by` = NEW.`actor_email`
		)
	)
BEGIN SELECT RAISE(ABORT, 'YouTube OAuth audit requires a complete active callback mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_audit_events_manual_destination_secured_guard`
BEFORE INSERT ON `channel_audit_events`
WHEN NEW.`action` = 'distribution_destination.secured'
	AND (
		NEW.`entity_type` <> 'channel_distribution_destination'
		OR NOT EXISTS (
			SELECT 1
			FROM `channel_distribution_destinations` d
			JOIN `channel_distribution_connections` dc
				ON dc.`id` = d.`connection_id`
				AND dc.`organization_id` = d.`organization_id`
				AND dc.`channel_id` = d.`channel_id`
			JOIN `channel_secret_versions` sv
				ON sv.`id` = d.`secret_ref`
				AND sv.`organization_id` = d.`organization_id`
				AND sv.`channel_id` = d.`channel_id`
				AND sv.`subject_type` = 'distribution_destination'
				AND sv.`subject_id` = d.`id`
				AND sv.`purpose` = 'rtmp_stream_key'
				AND sv.`ciphertext` IS NOT NULL
				AND sv.`kdf_salt` IS NOT NULL
				AND sv.`iv` IS NOT NULL
				AND sv.`destroyed_at` IS NULL
				AND (sv.`expires_at` IS NULL OR julianday(sv.`expires_at`) > julianday('now'))
			WHERE d.`id` = NEW.`entity_id`
				AND d.`organization_id` = NEW.`organization_id`
				AND d.`channel_id` = NEW.`channel_id`
				AND d.`status` = 'ready'
				AND d.`updated_by` = NEW.`actor_email`
				AND dc.`auth_mode` = 'manual_live'
				AND dc.`status` = 'connected'
		)
	)
BEGIN SELECT RAISE(ABORT, 'manual destination audit requires a complete ready credential mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plan_versions_no_update`
BEFORE UPDATE ON `media_distribution_plan_versions`
BEGIN SELECT RAISE(ABORT, 'distribution plan versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plan_versions_no_delete`
BEFORE DELETE ON `media_distribution_plan_versions`
BEGIN SELECT RAISE(ABORT, 'distribution plan versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plan_version_destinations_no_update`
BEFORE UPDATE ON `media_distribution_plan_version_destinations`
BEGIN SELECT RAISE(ABORT, 'distribution plan version destinations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plan_version_destinations_no_delete`
BEFORE DELETE ON `media_distribution_plan_version_destinations`
BEGIN SELECT RAISE(ABORT, 'distribution plan version destinations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_approval_events_no_update`
BEFORE UPDATE ON `media_distribution_approval_events`
BEGIN SELECT RAISE(ABORT, 'distribution approval events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_approval_events_no_delete`
BEFORE DELETE ON `media_distribution_approval_events`
BEGIN SELECT RAISE(ABORT, 'distribution approval events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_final_confirmations_no_update`
BEFORE UPDATE ON `media_distribution_final_confirmations`
BEGIN SELECT RAISE(ABORT, 'distribution final confirmations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_final_confirmations_no_delete`
BEFORE DELETE ON `media_distribution_final_confirmations`
BEGIN SELECT RAISE(ABORT, 'distribution final confirmations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_audit_events_no_update`
BEFORE UPDATE ON `channel_audit_events`
BEGIN SELECT RAISE(ABORT, 'channel audit events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_audit_events_no_delete`
BEFORE DELETE ON `channel_audit_events`
BEGIN SELECT RAISE(ABORT, 'channel audit events are immutable'); END;
--> statement-breakpoint
