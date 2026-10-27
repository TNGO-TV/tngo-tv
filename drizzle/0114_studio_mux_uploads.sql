CREATE TABLE studio_mux_uploads (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 channel_id TEXT NOT NULL REFERENCES channels(id),
 media_id TEXT NOT NULL UNIQUE REFERENCES official_channel_media(id),
 asset_id TEXT NOT NULL UNIQUE REFERENCES media_assets(id),
 upload_id TEXT NOT NULL UNIQUE REFERENCES media_uploads(id),
 original_id TEXT NOT NULL REFERENCES media_original_receipts(original_id),
 actor TEXT NOT NULL,
 format TEXT NOT NULL CHECK(format IN ('film','story')),
 request_key TEXT NOT NULL,
 request_sha256 TEXT NOT NULL,
 provider_asset_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('reserved','processing','ready','failed','uncertain')),
 error_code TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(organization_id,channel_id,actor,request_key),
 UNIQUE(organization_id,channel_id,original_id)
);
CREATE INDEX studio_mux_uploads_processing ON studio_mux_uploads(organization_id,channel_id,status);
