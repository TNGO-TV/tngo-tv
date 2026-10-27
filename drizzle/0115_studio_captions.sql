CREATE TABLE studio_media_captions (
 media_id TEXT PRIMARY KEY NOT NULL REFERENCES official_channel_media(id),
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 channel_id TEXT NOT NULL REFERENCES channels(id),
 asset_id TEXT NOT NULL REFERENCES media_assets(id),
 status TEXT NOT NULL CHECK(status IN ('reserved','processing','ready','uncertain','failed')),
 source TEXT NOT NULL CHECK(source IN ('upload','mux')),
 vtt TEXT NOT NULL DEFAULT '' CHECK(length(vtt)<=49152),
 provider_track_id TEXT,
 generation_key TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 generation_count INTEGER NOT NULL DEFAULT 0 CHECK(generation_count BETWEEN 0 AND 5),
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX studio_media_captions_channel ON studio_media_captions(organization_id,channel_id,status);
