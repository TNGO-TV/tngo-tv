-- Format is a presentation choice. Eligibility comes only from provider-confirmed metadata.
ALTER TABLE official_channel_video_details ADD COLUMN video_format TEXT NOT NULL DEFAULT 'standard' CHECK(video_format IN ('standard','short_form'));
--> statement-breakpoint
CREATE TABLE media_asset_video_metadata (
  asset_id TEXT PRIMARY KEY NOT NULL REFERENCES media_assets(id),
  organization_id TEXT NOT NULL,
  provider_asset_id TEXT NOT NULL,
  width INTEGER NOT NULL CHECK(width > 0),
  height INTEGER NOT NULL CHECK(height > 0),
  duration_ms INTEGER NOT NULL CHECK(duration_ms > 0),
  verified_at TEXT NOT NULL
);
