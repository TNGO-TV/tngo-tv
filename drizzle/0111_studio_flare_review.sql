CREATE TABLE studio_flare_reviews (
 flare_id TEXT PRIMARY KEY NOT NULL REFERENCES brand_flares(id) ON DELETE CASCADE,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 channel_id TEXT NOT NULL REFERENCES channels(id),
 status TEXT NOT NULL CHECK(status IN ('pending','approved','changes_requested')),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=2000),
 version INTEGER NOT NULL DEFAULT 1,
 reviewed_by TEXT,
 reviewed_at TEXT
);
CREATE INDEX studio_flare_reviews_queue ON studio_flare_reviews(organization_id,status);
