-- Live Shopping shows: what is announced, which store products a show sells, its chat and its
-- recording. The camera feed stays in broadcast_events; prices and stock stay in shop_products.
-- Additive only.
CREATE TABLE IF NOT EXISTS live_shows (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 4 AND 80),
  host TEXT NOT NULL CHECK(length(host) BETWEEN 2 AND 60),
  brand TEXT NOT NULL CHECK(length(brand) BETWEEN 2 AND 60),
  starts_at TEXT NOT NULL,
  image_key TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')),
  event_id TEXT UNIQUE REFERENCES broadcast_events(id) ON DELETE RESTRICT,
  current_product_id TEXT REFERENCES shop_products(id) ON DELETE SET NULL,
  -- What Mux last said about the camera feed.
  playback_id TEXT,
  stream_active INTEGER NOT NULL DEFAULT 0 CHECK(stream_active IN (0,1)),
  stream_checked_at TEXT,
  recording_playback_id TEXT,
  recording_duration_ms INTEGER CHECK(recording_duration_ms IS NULL OR recording_duration_ms>0),
  recording_published INTEGER NOT NULL DEFAULT 0 CHECK(recording_published IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(status='draft' OR image_key IS NOT NULL),
  CHECK(recording_published=0 OR recording_playback_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS live_shows_schedule ON live_shows(status,starts_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS live_show_products (
  show_id TEXT NOT NULL REFERENCES live_shows(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK(position>=0),
  PRIMARY KEY(show_id,product_id)
);
--> statement-breakpoint
-- A message without a profile is the host's, written from Studio.
CREATE TABLE IF NOT EXISTS live_show_messages (
  id TEXT PRIMARY KEY NOT NULL,
  show_id TEXT NOT NULL REFERENCES live_shows(id) ON DELETE CASCADE,
  profile_id TEXT REFERENCES social_profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK(length(body)<=280),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','removed')),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS live_show_messages_recent ON live_show_messages(show_id,created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS live_show_messages_profile ON live_show_messages(profile_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS live_show_message_reports (
  message_id TEXT NOT NULL REFERENCES live_show_messages(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(message_id,profile_id)
);
