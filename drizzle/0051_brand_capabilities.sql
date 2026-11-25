-- Server-owned presentation capacity. No billing or publication activation.
CREATE TABLE brand_capabilities (
  channel_id TEXT PRIMARY KEY NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT CHECK(organization_id='org_tngo'),
  plan TEXT NOT NULL CHECK(plan IN ('standard','premium')),
  version INTEGER NOT NULL CHECK(typeof(version)='integer' AND version>0),
  updated_by TEXT NOT NULL CHECK(length(trim(updated_by))>0),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 8 AND 400),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER brand_capabilities_scope_insert BEFORE INSERT ON brand_capabilities
WHEN NEW.version<>1 OR NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN organization_memberships m ON m.organization_id=c.organization_id AND m.user_email=NEW.updated_by
 WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.channel_type='manufacturer'
 AND w.status='active' AND m.status='active' AND m.role IN ('owner','platform_owner')
)
BEGIN SELECT RAISE(ABORT,'Brand capacity requires an active same-company owner and manufacturer workspace'); END;
--> statement-breakpoint
CREATE TRIGGER brand_capabilities_scope_update BEFORE UPDATE ON brand_capabilities
WHEN NEW.channel_id<>OLD.channel_id OR NEW.organization_id<>OLD.organization_id
 OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN organization_memberships m ON m.organization_id=c.organization_id AND m.user_email=NEW.updated_by
 WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.channel_type='manufacturer'
 AND w.status='active' AND m.status='active' AND m.role IN ('owner','platform_owner')
)
BEGIN SELECT RAISE(ABORT,'Brand capacity update requires unchanged scope, next version and active owner'); END;
--> statement-breakpoint
CREATE TRIGGER brand_capabilities_no_delete BEFORE DELETE ON brand_capabilities
BEGIN SELECT RAISE(ABORT,'Change Brand capacity through its versioned owner workflow'); END;
