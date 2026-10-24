-- Publication is explicit; this migration seeds no public content.
CREATE TABLE home_media (
 slot TEXT PRIMARY KEY NOT NULL,
 mux_playback_id TEXT,
 image TEXT,
 width INTEGER NOT NULL CHECK(width > 0),
 height INTEGER NOT NULL CHECK(height > 0),
 title TEXT NOT NULL DEFAULT '',
 alt TEXT NOT NULL DEFAULT '',
 href TEXT NOT NULL DEFAULT '',
 published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
 CHECK(mux_playback_id IS NOT NULL OR image IS NOT NULL)
);
CREATE TABLE events (
 id TEXT PRIMARY KEY NOT NULL,
 date TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
 discipline TEXT NOT NULL DEFAULT '',
 location TEXT NOT NULL DEFAULT '',
 image TEXT NOT NULL DEFAULT '',
 image_width INTEGER,
 image_height INTEGER,
 link TEXT NOT NULL DEFAULT '',
 published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL
);
CREATE INDEX events_public_date ON events(published,date,id);
ALTER TABLE news_articles ADD COLUMN section TEXT NOT NULL DEFAULT 'feature';
ALTER TABLE news_articles ADD COLUMN sub_category TEXT NOT NULL DEFAULT '';
ALTER TABLE news_articles ADD COLUMN review_film_id TEXT;
ALTER TABLE news_articles ADD COLUMN brand_slug TEXT;
UPDATE news_articles SET section=CASE series WHEN 'sport' THEN 'sport' WHEN 'brand-spotlight' THEN 'brand-spotlight' WHEN 'industry-watch' THEN 'industry-watch' ELSE 'feature' END;
CREATE INDEX news_articles_section_date ON news_articles(section,edition_date DESC,published_at DESC);
ALTER TABLE news_articles ADD COLUMN story_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE news_articles ADD COLUMN flare_ids_json TEXT NOT NULL DEFAULT '[]';
