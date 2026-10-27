-- Explicit owner trust is separate from brand identity verification.
ALTER TABLE channels ADD COLUMN trusted_publisher INTEGER NOT NULL DEFAULT 0 CHECK(trusted_publisher IN (0,1));
CREATE TABLE studio_media_reviews (
 media_id TEXT PRIMARY KEY NOT NULL REFERENCES official_channel_media(id) ON DELETE CASCADE,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 channel_id TEXT NOT NULL REFERENCES channels(id),
 asset_id TEXT NOT NULL REFERENCES media_assets(id),
 upload_version INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('approved','changes_requested')),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=2000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 reviewed_by TEXT NOT NULL,
 reviewed_at TEXT NOT NULL
);
CREATE INDEX studio_media_reviews_channel ON studio_media_reviews(organization_id,channel_id,status);
CREATE TABLE studio_media_mail (
 id TEXT PRIMARY KEY NOT NULL,
 media_id TEXT NOT NULL REFERENCES official_channel_media(id),
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 event TEXT NOT NULL CHECK(event IN ('published','needs_changes')),
 recipient_email TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent')),
 created_at TEXT NOT NULL,
 sent_at TEXT
);
