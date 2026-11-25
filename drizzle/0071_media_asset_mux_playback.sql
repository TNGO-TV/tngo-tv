-- Mux delivery for a retained TNGO media asset. The original stays in R2;
-- Mux holds the encoded renditions. Playback is always signed.
CREATE TABLE media_asset_mux_playback (
 asset_id TEXT PRIMARY KEY NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 mux_asset_id TEXT NOT NULL UNIQUE CHECK(length(mux_asset_id) BETWEEN 10 AND 80),
 playback_id TEXT NOT NULL UNIQUE CHECK(length(playback_id) BETWEEN 10 AND 80),
 playback_policy TEXT NOT NULL DEFAULT 'signed' CHECK(playback_policy='signed'),
 status TEXT NOT NULL CHECK(status IN ('preparing','ready','errored')),
 duration_ms INTEGER,
 aspect_ratio TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
