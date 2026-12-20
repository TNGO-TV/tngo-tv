-- Prerequisite for the separate 0245 contact scrub. No contact values are erased.
-- Existing unbound rows require explicit, verified subject-to-record mapping;
-- a matching email is never evidence of ownership.
ALTER TABLE organization_memberships ADD COLUMN account_user_id TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX organization_memberships_org_account_unique ON organization_memberships(organization_id,account_user_id) WHERE account_user_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE devices ADD COLUMN account_user_id TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX devices_account_identifier_unique ON devices(account_user_id,device_identifier) WHERE account_user_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE playback_progress ADD COLUMN account_user_id TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX playback_progress_account_episode_unique ON playback_progress(account_user_id,episode_id) WHERE account_user_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE playback_progress_events ADD COLUMN account_user_id TEXT;
--> statement-breakpoint
ALTER TABLE playback_sessions ADD COLUMN account_user_id TEXT;
--> statement-breakpoint
ALTER TABLE newsletter_preferences ADD COLUMN account_user_id TEXT;
--> statement-breakpoint
-- A durable consent receipt binds a subject to a preference. Only unambiguous
-- one-subject/one-preference evidence is eligible; never join on contact fields.
UPDATE newsletter_preferences AS p SET account_user_id=(
 SELECT min(r.account_user_id) FROM newsletter_preference_receipts r
 WHERE r.preference_id=p.id AND r.organization_id=p.organization_id
 GROUP BY r.preference_id HAVING count(DISTINCT r.account_user_id)=1
 AND NOT EXISTS(SELECT 1 FROM newsletter_preference_receipts other
   WHERE other.account_user_id=r.account_user_id AND other.organization_id=r.organization_id
   AND other.preference_id<>p.id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX newsletter_preferences_org_account_unique ON newsletter_preferences(organization_id,account_user_id) WHERE account_user_id IS NOT NULL;
--> statement-breakpoint
-- Empty legacy contact columns remain empty for new account-keyed writes.
-- Retain uniqueness of all existing nonempty contact values without using them
-- to associate an account or authorize access.
DROP INDEX devices_user_identifier_unique;
CREATE UNIQUE INDEX devices_user_identifier_unique ON devices(user_email,device_identifier) WHERE user_email<>'';
DROP INDEX playback_progress_user_episode_unique;
CREATE UNIQUE INDEX playback_progress_user_episode_unique ON playback_progress(user_email,episode_id) WHERE user_email<>'';
DROP INDEX newsletter_preferences_org_email_unique;
CREATE UNIQUE INDEX newsletter_preferences_org_email_unique ON newsletter_preferences(organization_id,email) WHERE email<>'';

--> statement-breakpoint
DROP INDEX organization_memberships_org_user_unique;
CREATE UNIQUE INDEX organization_memberships_org_user_unique ON organization_memberships(organization_id,user_email) WHERE user_email<>'';
--> statement-breakpoint
CREATE TABLE account_identity_bindings (
 table_name TEXT NOT NULL,
 record_id TEXT NOT NULL,
 account_user_id TEXT NOT NULL,
 evidence_reference TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(table_name,record_id)
);

--> statement-breakpoint
-- Separate verified actor IDs preserve historical attribution without authorizing by email.
ALTER TABLE academy_instructor_profiles ADD COLUMN actor_account_user_id TEXT;
--> statement-breakpoint
ALTER TABLE channel_social_links ADD COLUMN actor_account_user_id TEXT;
--> statement-breakpoint
ALTER TABLE channel_audit_events ADD COLUMN actor_account_user_id TEXT;
--> statement-breakpoint
ALTER TABLE brand_capabilities ADD COLUMN actor_account_user_id TEXT;
--> statement-breakpoint
DROP TRIGGER `academy_instructor_profiles_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER `academy_instructor_profiles_scope_insert`
BEFORE INSERT ON `academy_instructor_profiles`
WHEN NOT EXISTS (
	SELECT 1
	FROM `channels` channel
	JOIN `channel_studio_workspaces` workspace
		ON workspace.`channel_id` = channel.`id`
		AND workspace.`organization_id` = channel.`organization_id`
		AND workspace.`status` = 'active'
	WHERE channel.`id` = NEW.`channel_id`
		AND channel.`organization_id` = NEW.`organization_id`
		AND channel.`channel_type` = 'instructor'
)
OR (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.account_user_id = NEW.actor_account_user_id
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND NOT EXISTS (
		SELECT 1 FROM `channel_memberships` member
		WHERE member.`organization_id` = NEW.`organization_id`
			AND member.`channel_id` = NEW.`channel_id`
			AND member.account_user_id = NEW.actor_account_user_id
			AND member.`status` = 'active'
			AND member.`role` IN ('brand_admin', 'brand_editor')
	)
)
OR NEW.`verification_status` <> 'pending'
OR NEW.`status` <> 'draft'
BEGIN SELECT RAISE(ABORT, 'instructor profile requires an active instructor workspace and authorized draft creator'); END;
--> statement-breakpoint
DROP TRIGGER `academy_instructor_profiles_actor_update`;
--> statement-breakpoint
CREATE TRIGGER `academy_instructor_profiles_actor_update`
BEFORE UPDATE ON `academy_instructor_profiles`
WHEN (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.account_user_id = NEW.actor_account_user_id
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND NOT EXISTS (
		SELECT 1 FROM `channel_memberships` member
		WHERE member.`organization_id` = NEW.`organization_id`
			AND member.`channel_id` = NEW.`channel_id`
			AND member.account_user_id = NEW.actor_account_user_id
			AND member.`status` = 'active'
			AND member.`role` IN ('brand_admin', 'brand_editor')
	)
)
OR (
	(NEW.`verification_status` IS NOT OLD.`verification_status`
		OR NEW.`status` IS NOT OLD.`status`)
	AND NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.account_user_id = NEW.actor_account_user_id
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
)
BEGIN SELECT RAISE(ABORT, 'instructor verification and lifecycle decisions require an active platform owner'); END;
--> statement-breakpoint
DROP TRIGGER `channel_social_links_platform_owner_public_insert`;
--> statement-breakpoint
CREATE TRIGGER channel_social_links_platform_owner_public_insert BEFORE INSERT ON channel_social_links
WHEN NEW.channel_id='channel_tngo_originals' AND NEW.visibility='public' AND NOT EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=NEW.organization_id AND m.account_user_id = NEW.actor_account_user_id AND m.status='active' AND m.role IN ('owner','platform_owner'))
BEGIN SELECT RAISE(ABORT,'platform social publication requires active owner'); END;
--> statement-breakpoint
DROP TRIGGER `channel_social_links_platform_owner_public_update`;
--> statement-breakpoint
CREATE TRIGGER channel_social_links_platform_owner_public_update BEFORE UPDATE OF visibility,profile_url ON channel_social_links
WHEN NEW.channel_id='channel_tngo_originals' AND NEW.visibility='public' AND NOT EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=NEW.organization_id AND m.account_user_id = NEW.actor_account_user_id AND m.status='active' AND m.role IN ('owner','platform_owner'))
BEGIN SELECT RAISE(ABORT,'platform social publication requires active owner'); END;
--> statement-breakpoint
DROP TRIGGER `channel_audit_events_tenant_insert`;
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
			AND account_user_id = NEW.actor_account_user_id
			AND `status` = 'active'
			AND `role` IN ('owner', 'platform_owner')
	)
)
BEGIN SELECT RAISE(ABORT, 'channel audit event tenant or workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER `brand_capabilities_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER brand_capabilities_scope_insert BEFORE INSERT ON brand_capabilities
WHEN NEW.version<>1 OR NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN organization_memberships m ON m.organization_id=c.organization_id AND m.account_user_id = NEW.actor_account_user_id
 WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.channel_type='manufacturer'
 AND w.status='active' AND m.status='active' AND m.role IN ('owner','platform_owner')
)
BEGIN SELECT RAISE(ABORT,'Brand capacity requires an active same-company owner and manufacturer workspace'); END;
--> statement-breakpoint
DROP TRIGGER `brand_capabilities_scope_update`;
--> statement-breakpoint
CREATE TRIGGER brand_capabilities_scope_update BEFORE UPDATE ON brand_capabilities
WHEN NEW.channel_id<>OLD.channel_id OR NEW.organization_id<>OLD.organization_id
 OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN organization_memberships m ON m.organization_id=c.organization_id AND m.account_user_id = NEW.actor_account_user_id
 WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.channel_type='manufacturer'
 AND w.status='active' AND m.status='active' AND m.role IN ('owner','platform_owner')
)
BEGIN SELECT RAISE(ABORT,'Brand capacity update requires unchanged scope, next version and active owner'); END;
--> statement-breakpoint

--> statement-breakpoint
DROP TRIGGER creator_subscription_initial_scope;
--> statement-breakpoint
CREATE TRIGGER creator_subscription_initial_scope BEFORE INSERT ON creator_subscriptions
WHEN NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
 JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.channel_id AND c.organization_id='org_tngo' AND c.channel_type='creator'
 AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
 AND m.account_user_id=NEW.account_user_id AND m.status='active' AND m.role IN ('brand_admin','brand_editor')
) OR NEW.status<>'creating' OR NEW.version<>1
BEGIN SELECT RAISE(ABORT,'Creator subscription requires a verified active Creator contributor'); END;
