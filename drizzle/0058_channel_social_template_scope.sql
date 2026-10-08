-- Restore social submissions for the supported Creator and Business templates.
-- Existing manufacturer and exact TNGo Originals behavior is preserved.
-- New kinds require the exact active TNGo workspace; no rows or grants are created.
DROP TRIGGER IF EXISTS channel_social_links_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER channel_social_links_tenant_insert BEFORE INSERT ON channel_social_links
WHEN NOT EXISTS (
 SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id
 AND (c.channel_type='manufacturer'
  OR (c.id='channel_tngo_originals' AND c.slug='tngo-originals' AND c.channel_type='platform')
  OR (c.organization_id='org_tngo' AND c.channel_type IN ('creator','business')
   AND EXISTS (SELECT 1 FROM channel_studio_workspaces w
    WHERE w.channel_id=c.id AND w.organization_id=c.organization_id
     AND w.status='active' AND w.template_key='standard_channel_v1')))
)
BEGIN SELECT RAISE(ABORT,'channel social link workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS channel_social_links_tenant_update;
--> statement-breakpoint
CREATE TRIGGER channel_social_links_tenant_update BEFORE UPDATE ON channel_social_links
WHEN NEW.organization_id IS NOT OLD.organization_id OR NEW.channel_id IS NOT OLD.channel_id
 OR NOT EXISTS (
 SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id
 AND (c.channel_type='manufacturer'
  OR (c.id='channel_tngo_originals' AND c.slug='tngo-originals' AND c.channel_type='platform')
  OR (c.organization_id='org_tngo' AND c.channel_type IN ('creator','business')
   AND EXISTS (SELECT 1 FROM channel_studio_workspaces w
    WHERE w.channel_id=c.id AND w.organization_id=c.organization_id
     AND w.status='active' AND w.template_key='standard_channel_v1')))
)
BEGIN SELECT RAISE(ABORT,'channel social link workspace mismatch'); END;
