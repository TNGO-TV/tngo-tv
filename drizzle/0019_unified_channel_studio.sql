CREATE TABLE IF NOT EXISTS `channel_studio_workspaces` (
	`channel_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`status` text DEFAULT 'provisioning' NOT NULL,
	`template_key` text DEFAULT 'standard_channel_v1' NOT NULL,
	`template_version` integer DEFAULT 1 NOT NULL,
	`terms_version` text NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `channel_studio_workspaces_status_check` CHECK(`status` IN ('provisioning', 'active', 'suspended', 'retired')),
	CONSTRAINT `channel_studio_workspaces_template_check` CHECK(`template_key` = 'standard_channel_v1' AND `template_version` >= 1),
	CONSTRAINT `channel_studio_workspaces_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_studio_workspaces_org_channel_unique`
ON `channel_studio_workspaces` (`organization_id`,`channel_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_studio_workspaces_org_status_idx`
ON `channel_studio_workspaces` (`organization_id`,`status`);
--> statement-breakpoint
INSERT OR IGNORE INTO `channel_studio_workspaces`
	(`channel_id`, `organization_id`, `status`, `template_key`, `template_version`,
	 `terms_version`, `created_by`, `updated_by`, `version`, `created_at`, `updated_at`)
SELECT `id`, `organization_id`, 'active', 'standard_channel_v1', 1,
	'manufacturer_media_terms_v1', 'system@tngotv.com', 'system@tngotv.com', 1,
	CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels`
WHERE `channel_type` = 'manufacturer'
	AND `verification_status` = 'verified'
	AND `publishing_status` = 'active';
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_studio_workspaces_tenant_insert`
BEFORE INSERT ON `channel_studio_workspaces`
WHEN NOT EXISTS (
	SELECT 1 FROM `channels`
	WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `channel_type` IN ('manufacturer', 'creator', 'range', 'instructor')
)
BEGIN SELECT RAISE(ABORT, 'channel studio workspace tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_studio_workspaces_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_studio_workspaces`
WHEN NOT EXISTS (
	SELECT 1 FROM `channels`
	WHERE `id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `channel_type` IN ('manufacturer', 'creator', 'range', 'instructor')
)
BEGIN SELECT RAISE(ABORT, 'channel studio workspace tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_studio_workspaces_transition_guard`
BEFORE UPDATE ON `channel_studio_workspaces`
WHEN NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`template_key` IS NOT OLD.`template_key`
	OR NEW.`template_version` < OLD.`template_version`
	OR NEW.`version` <> OLD.`version` + 1
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'provisioning' AND NEW.`status` IN ('active', 'suspended', 'retired'))
		OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'retired'))
		OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'retired'))
	))
BEGIN SELECT RAISE(ABORT, 'invalid channel studio workspace mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `channel_studio_workspaces_no_delete`
BEFORE DELETE ON `channel_studio_workspaces`
BEGIN SELECT RAISE(ABORT, 'channel studio workspaces cannot be deleted'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_invitations_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_invitations_tenant_insert`
BEFORE INSERT ON `channel_invitations`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant or workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_invitations_tenant_update`;
--> statement-breakpoint
CREATE TRIGGER `channel_invitations_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_invitations`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant or workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_memberships_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_tenant_insert`
BEFORE INSERT ON `channel_memberships`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
	OR NOT EXISTS (
		SELECT 1 FROM `channel_invitations`
		WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id` AND `invited_email` = NEW.`user_email`
			AND `role` = NEW.`role`
			AND ((NEW.`status` = 'invited' AND `status` = 'pending')
				OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted'))
	)
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_memberships_tenant_update`;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`invitation_id`,`user_email`,`role`,`status` ON `channel_memberships`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
	OR NOT EXISTS (
		SELECT 1 FROM `channel_invitations`
		WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id` AND `invited_email` = NEW.`user_email`
			AND `role` = NEW.`role`
			AND ((NEW.`status` = 'invited' AND `status` = 'pending')
				OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted'))
	)
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_memberships_active_brand_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_active_brand_insert`
BEFORE INSERT ON `channel_memberships`
WHEN NEW.`status` = 'active' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'active membership requires an active channel studio workspace'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_memberships_active_brand_update`;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_active_brand_update`
BEFORE UPDATE OF `status`,`channel_id`,`organization_id` ON `channel_memberships`
WHEN NEW.`status` = 'active' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'active membership requires an active channel studio workspace'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_social_links_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_social_links_tenant_insert`
BEFORE INSERT ON `channel_social_links`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'channel social link tenant or workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_social_links_tenant_update`;
--> statement-breakpoint
CREATE TRIGGER `channel_social_links_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_social_links`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
BEGIN SELECT RAISE(ABORT, 'channel social link tenant or workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_secret_versions_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_secret_versions_tenant_insert`
BEFORE INSERT ON `channel_secret_versions`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
	OR (NEW.`subject_type` = 'distribution_connection' AND NEW.`purpose` <> 'oauth_token_bundle')
	OR (NEW.`subject_type` = 'distribution_destination' AND NEW.`purpose` <> 'rtmp_stream_key')
	OR (NEW.`subject_type` = 'oauth_state' AND NEW.`purpose` <> 'pkce_verifier')
	OR (NEW.`subject_type` = 'live_event' AND NEW.`purpose` <> 'live_ingest_key')
	OR (NEW.`subject_type` = 'distribution_connection' AND NOT EXISTS (SELECT 1 FROM `channel_distribution_connections` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`subject_type` = 'distribution_destination' AND NOT EXISTS (SELECT 1 FROM `channel_distribution_destinations` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`subject_type` = 'oauth_state' AND NOT EXISTS (SELECT 1 FROM `channel_oauth_states` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`subject_type` = 'live_event' AND NOT EXISTS (SELECT 1 FROM `live_events` WHERE `id` = NEW.`subject_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'channel secret tenant, workspace, or subject mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_distribution_connections_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_distribution_connections_tenant_insert`
BEFORE INSERT ON `channel_distribution_connections`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
	OR (NEW.`current_secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`current_secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'distribution_connection' AND `subject_id` = NEW.`id` AND `purpose` = 'oauth_token_bundle' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'distribution connection tenant, workspace, or secret mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_distribution_connections_tenant_update`;
--> statement-breakpoint
CREATE TRIGGER `channel_distribution_connections_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`current_secret_ref` ON `channel_distribution_connections`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
	OR (NEW.`current_secret_ref` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `channel_secret_versions` WHERE `id` = NEW.`current_secret_ref` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id` AND `subject_type` = 'distribution_connection' AND `subject_id` = NEW.`id` AND `purpose` = 'oauth_token_bundle' AND `ciphertext` IS NOT NULL AND `destroyed_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'distribution connection tenant, workspace, or secret mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `media_distribution_plans_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `media_distribution_plans_tenant_insert`
BEFORE INSERT ON `media_distribution_plans`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
	OR (NEW.`distribution_kind` = 'vod_publish' AND NOT EXISTS (SELECT 1 FROM `official_channel_media` WHERE `id` = NEW.`media_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`distribution_kind` = 'live_simulcast' AND NOT EXISTS (SELECT 1 FROM `live_events` WHERE `id` = NEW.`live_event_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'distribution plan tenant, workspace, or source mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `media_distribution_plans_tenant_update`;
--> statement-breakpoint
CREATE TRIGGER `media_distribution_plans_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`media_id`,`live_event_id`,`distribution_kind` ON `media_distribution_plans`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
	OR (NEW.`distribution_kind` = 'vod_publish' AND NOT EXISTS (SELECT 1 FROM `official_channel_media` WHERE `id` = NEW.`media_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
	OR (NEW.`distribution_kind` = 'live_simulcast' AND NOT EXISTS (SELECT 1 FROM `live_events` WHERE `id` = NEW.`live_event_id` AND `organization_id` = NEW.`organization_id` AND `channel_id` = NEW.`channel_id`))
BEGIN SELECT RAISE(ABORT, 'distribution plan tenant, workspace, or source mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_distribution_plans_active_workspace_update`
BEFORE UPDATE OF `status` ON `media_distribution_plans`
WHEN NEW.`status` IN ('pending_review', 'approved', 'awaiting_final_confirmation', 'confirmed', 'scheduled', 'ready_for_dispatch')
	AND NOT EXISTS (
		SELECT 1 FROM `channel_studio_workspaces`
		WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
			AND `status` = 'active'
	)
BEGIN SELECT RAISE(ABORT, 'distribution plan progression requires an active channel studio workspace'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_audit_events_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_audit_events_tenant_insert`
BEFORE INSERT ON `channel_audit_events`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
BEGIN SELECT RAISE(ABORT, 'channel audit event tenant or workspace mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_uploads_channel_studio_scope_insert`
BEFORE INSERT ON `media_uploads`
WHEN NEW.`intake_source` = 'tngo_portal' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'portal upload requires an active channel studio workspace'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `media_uploads_channel_studio_scope_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`intake_source` ON `media_uploads`
WHEN NEW.`intake_source` = 'tngo_portal' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
BEGIN SELECT RAISE(ABORT, 'portal upload tenant or workspace mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `official_channel_media_portal_workspace_insert`
BEFORE INSERT ON `official_channel_media`
WHEN NEW.`source_provider` = 'tngo_portal' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'portal media requires an active channel studio workspace'); END;
