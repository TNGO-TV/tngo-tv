CREATE TABLE academy_banners (
 slot TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL REFERENCES organizations(id),
 asset_id TEXT NOT NULL REFERENCES media_assets(id),
 headline TEXT NOT NULL,
 alt_text TEXT NOT NULL,
 destination TEXT NOT NULL DEFAULT '',
 rights_owner TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
INSERT OR IGNORE INTO channels (id,organization_id,slug,name,description,channel_type,verification_status,publishing_status)
SELECT 'channel_academy_' || replace(subject.slug,'-','_'),o.id,subject.slug,subject.name,'TNGO Academy ' || subject.name || '.','platform','verified','active'
FROM (
 SELECT 'range-days' AS slug,'Range Days' AS name UNION ALL
 SELECT 'precision-rifle','Precision Rifle' UNION ALL
 SELECT 'reloading','Reloading' UNION ALL
 SELECT 'tactical-training','Tactical Training'
) subject JOIN organizations o ON o.id='org_tngo';
