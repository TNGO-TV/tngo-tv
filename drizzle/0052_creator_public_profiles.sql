-- Reuse reviewed snapshots for explicitly provisioned Creator workspaces.
-- No identity, approval, media or publication is seeded.
DROP TRIGGER channel_public_profiles_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER channel_public_profiles_tenant_insert BEFORE INSERT ON channel_public_profiles
WHEN NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w
 ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id
 AND c.organization_id='org_tngo' AND c.channel_type IN ('manufacturer','creator') AND w.status='active'
)
BEGIN SELECT RAISE(ABORT,'public profile requires an active same-company Brand or Creator workspace'); END;
