-- Business workspaces reuse existing scoped membership and publication controls.
-- No identity, membership, public snapshot or media is created by this migration.
DROP TRIGGER channel_studio_workspaces_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER channel_studio_workspaces_tenant_insert BEFORE INSERT ON channel_studio_workspaces
WHEN NOT EXISTS (SELECT 1 FROM channels WHERE id=NEW.channel_id AND organization_id=NEW.organization_id
 AND channel_type IN ('manufacturer','creator','range','instructor','business'))
BEGIN SELECT RAISE(ABORT,'channel studio workspace tenant mismatch'); END;
--> statement-breakpoint
DROP TRIGGER channel_studio_workspaces_tenant_update;
--> statement-breakpoint
CREATE TRIGGER channel_studio_workspaces_tenant_update BEFORE UPDATE OF organization_id,channel_id ON channel_studio_workspaces
WHEN NOT EXISTS (SELECT 1 FROM channels WHERE id=NEW.channel_id AND organization_id=NEW.organization_id
 AND channel_type IN ('manufacturer','creator','range','instructor','business'))
BEGIN SELECT RAISE(ABORT,'channel studio workspace tenant mismatch'); END;
--> statement-breakpoint
DROP TRIGGER channel_public_profiles_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER channel_public_profiles_tenant_insert BEFORE INSERT ON channel_public_profiles
WHEN NOT EXISTS (SELECT 1 FROM channels c JOIN channel_studio_workspaces w
 ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.organization_id='org_tngo'
 AND c.channel_type IN ('manufacturer','creator','business') AND w.status='active')
BEGIN SELECT RAISE(ABORT,'public profile requires an active same-company Brand, Creator or Business workspace'); END;
