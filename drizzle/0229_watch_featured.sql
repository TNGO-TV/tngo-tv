-- Studio-curated Featured film for /watch (D1).
CREATE TABLE IF NOT EXISTS watch_featured (
  organization_id TEXT PRIMARY KEY DEFAULT 'org_tngo' CHECK(organization_id = 'org_tngo'),
  media_id TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT
);
