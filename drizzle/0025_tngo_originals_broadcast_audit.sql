DROP TRIGGER IF EXISTS `channel_audit_events_tenant_insert`;
--> statement-breakpoint
CREATE TRIGGER `channel_audit_events_tenant_insert`
BEFORE INSERT ON `channel_audit_events`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
AND NOT (
	NEW.`organization_id` = 'org_tngo'
	AND NEW.`channel_id` = 'channel_tngo_originals'
	AND NEW.`actor_role` = 'owner'
	AND NEW.`action` IN (
		'broadcast.profiles_initialized',
		'broadcast.profile_updated',
		'broadcast.destination_created',
		'broadcast.event_created',
		'broadcast.prepare',
		'broadcast.arm',
		'broadcast.start',
		'broadcast.stop',
		'broadcast.reconcile',
		'broadcast.ingest_revealed',
		'broadcast.destination_revoked'
	)
	AND EXISTS (
		SELECT 1 FROM `channels`
		WHERE `id` = 'channel_tngo_originals'
			AND `organization_id` = 'org_tngo'
			AND `slug` = 'tngo-originals'
			AND `channel_type` = 'platform'
	)
	AND EXISTS (
		SELECT 1 FROM `organization_memberships`
		WHERE `organization_id` = 'org_tngo'
			AND `user_email` = NEW.`actor_email`
			AND `status` = 'active'
			AND `role` IN ('owner', 'platform_owner')
	)
)
BEGIN SELECT RAISE(ABORT, 'channel audit event tenant or workspace mismatch'); END;
