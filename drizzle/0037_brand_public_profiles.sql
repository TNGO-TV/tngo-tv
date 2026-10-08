CREATE TABLE channel_public_profiles (
 channel_id TEXT PRIMARY KEY REFERENCES channels(id) ON DELETE RESTRICT,
 organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
 draft_json TEXT NOT NULL CHECK(json_valid(draft_json)),
 published_json TEXT CHECK(published_json IS NULL OR json_valid(published_json)),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','withdrawn')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
 publication_token TEXT,
 updated_by TEXT NOT NULL,
 published_by TEXT,
 published_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK(status <> 'published' OR (published_json IS NOT NULL AND published_by IS NOT NULL AND published_at IS NOT NULL AND publication_token IS NOT NULL))
);
--> statement-breakpoint
CREATE TRIGGER channel_public_profiles_tenant_insert BEFORE INSERT ON channel_public_profiles
WHEN NOT EXISTS (SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.channel_type='manufacturer' AND w.status='active')
BEGIN SELECT RAISE(ABORT,'public profile requires active manufacturer workspace'); END;
--> statement-breakpoint
CREATE TRIGGER channel_public_profiles_version_update BEFORE UPDATE ON channel_public_profiles
WHEN NEW.channel_id IS NOT OLD.channel_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.created_at IS NOT OLD.created_at OR NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT,'invalid public profile identity or version'); END;
--> statement-breakpoint
CREATE TRIGGER channel_public_profiles_no_delete BEFORE DELETE ON channel_public_profiles
BEGIN SELECT RAISE(ABORT,'public profiles must be withdrawn'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_bytes_immutable BEFORE UPDATE ON media_assets
WHEN EXISTS (SELECT 1 FROM channel_artwork_assets a WHERE a.asset_id=OLD.id)
 AND (NEW.storage_key IS NOT OLD.storage_key OR NEW.sha256 IS NOT OLD.sha256
 OR NEW.organization_id IS NOT OLD.organization_id OR NEW.mime_type IS NOT OLD.mime_type
 OR NEW.byte_size IS NOT OLD.byte_size OR NEW.kind IS NOT OLD.kind
 OR NEW.archive_provider IS NOT OLD.archive_provider)
BEGIN SELECT RAISE(ABORT,'reviewed channel artwork bytes are immutable'); END;
