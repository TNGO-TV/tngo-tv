-- TNGO News: articles imported from the TNGO Newsroom (Notion) after editorial approval.
-- Rows exist only for approved articles; the slug is the public address and the
-- import key, so re-importing an article updates it and never duplicates it.
CREATE TABLE news_articles (
 slug TEXT PRIMARY KEY NOT NULL CHECK(length(slug) BETWEEN 3 AND 100),
 series TEXT NOT NULL CHECK(length(series) BETWEEN 2 AND 60),
 source_row_id TEXT NOT NULL UNIQUE,
 headline TEXT NOT NULL CHECK(length(headline) BETWEEN 1 AND 200),
 blurb TEXT NOT NULL DEFAULT '',
 lead_story TEXT NOT NULL DEFAULT '',
 edition_date TEXT NOT NULL CHECK(edition_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 hero_image_url TEXT CHECK(hero_image_url IS NULL OR hero_image_url LIKE 'https://%'),
 image_alt TEXT NOT NULL DEFAULT '',
 image_credit TEXT NOT NULL DEFAULT '',
 body_json TEXT NOT NULL DEFAULT '[]',
 source_edited_at TEXT,
 published_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX news_articles_series_date ON news_articles(series, edition_date DESC, published_at DESC);
CREATE INDEX news_articles_date ON news_articles(edition_date DESC, published_at DESC);

-- One row per Notion source: when the import last ran, so on-demand syncs are spaced out.
CREATE TABLE news_sync_state (
 source TEXT PRIMARY KEY NOT NULL,
 last_attempt_at TEXT,
 last_success_at TEXT,
 last_error TEXT,
 last_imported INTEGER NOT NULL DEFAULT 0
);
