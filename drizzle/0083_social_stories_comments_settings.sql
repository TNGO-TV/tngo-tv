ALTER TABLE social_profiles ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(settings_json));
CREATE TABLE social_stories (
 id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 object_key TEXT NOT NULL UNIQUE, mux_asset_id TEXT UNIQUE, playback_id TEXT,
 caption TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','followers')),
 status TEXT NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','draft','published','removed','error')),
 duration REAL CHECK(duration IS NULL OR (duration>0 AND duration<=60)),
 created_at TEXT NOT NULL, published_at TEXT, expires_at TEXT, error_code TEXT
);
CREATE INDEX social_story_feed ON social_stories(status,expires_at,created_at DESC);
CREATE TABLE social_story_views (
 story_id TEXT NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, PRIMARY KEY(story_id,profile_id)
);
CREATE TABLE social_story_reactions (
 story_id TEXT NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('hit','miss','flip','bunker')), created_at TEXT NOT NULL,
 PRIMARY KEY(story_id,profile_id,kind)
);
CREATE TABLE social_comments (
 id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 flare_id TEXT REFERENCES social_flares(id) ON DELETE CASCADE,
 story_id TEXT REFERENCES social_stories(id) ON DELETE CASCADE,
 parent_id TEXT REFERENCES social_comments(id) ON DELETE SET NULL, body TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','deleted','removed')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CHECK((flare_id IS NULL)<>(story_id IS NULL))
);
CREATE INDEX social_comment_flare ON social_comments(flare_id,created_at,id);
CREATE INDEX social_comment_story ON social_comments(story_id,created_at,id);
CREATE INDEX social_comment_parent ON social_comments(parent_id);
CREATE TABLE social_comment_reactions (
 comment_id TEXT NOT NULL REFERENCES social_comments(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('hit','miss')), created_at TEXT NOT NULL,
 PRIMARY KEY(comment_id,profile_id)
);

ALTER TABLE social_notifications ADD COLUMN target_type TEXT NOT NULL DEFAULT 'flare' CHECK(target_type IN ('flare','story','profile'));
