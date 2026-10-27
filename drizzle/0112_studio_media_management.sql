ALTER TABLE official_channel_media ADD COLUMN studio_title TEXT CHECK(studio_title IS NULL OR length(studio_title) BETWEEN 1 AND 160);
ALTER TABLE official_channel_media ADD COLUMN studio_label TEXT CHECK(studio_label IS NULL OR length(studio_label)<=160);
ALTER TABLE official_channel_media ADD COLUMN management_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE channels ADD COLUMN featured_media_id TEXT;
ALTER TABLE brand_flares ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE brand_flares ADD COLUMN management_version INTEGER NOT NULL DEFAULT 1;
