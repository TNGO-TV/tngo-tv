PRAGMA foreign_keys = ON;
CREATE TABLE social_profiles (
 id TEXT PRIMARY KEY, account_user_id TEXT NOT NULL UNIQUE,
 type TEXT NOT NULL DEFAULT 'viewer' CHECK(type IN ('viewer','creator','brand','instructor')),
 name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', channel_id TEXT,
 verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0,1)),
 privacy TEXT NOT NULL DEFAULT 'public' CHECK(privacy IN ('public','followers','private')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','banned','deleted')),
 interests_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(interests_json)),
 onboarded INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE social_follows (
 follower_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 following_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, PRIMARY KEY(follower_id,following_id), CHECK(follower_id<>following_id)
);
CREATE INDEX social_followed ON social_follows(following_id,follower_id);
CREATE TABLE social_blocks (
 blocker_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 blocked_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, PRIMARY KEY(blocker_id,blocked_id), CHECK(blocker_id<>blocked_id)
);
CREATE TABLE social_flares (
 id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 caption TEXT NOT NULL DEFAULT '', tags_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tags_json)),
 status TEXT NOT NULL CHECK(status IN ('draft','published','removed')),
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','followers')),
 version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX social_feed ON social_flares(status,created_at DESC,id DESC);
CREATE TABLE social_images (
 id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 flare_id TEXT REFERENCES social_flares(id) ON DELETE CASCADE,
 object_key TEXT NOT NULL UNIQUE, alt TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
 width INTEGER NOT NULL CHECK(width>0), height INTEGER NOT NULL CHECK(height>0 AND width*5=height*4),
 created_at TEXT NOT NULL, UNIQUE(flare_id,position)
);
CREATE TRIGGER social_image_limit BEFORE INSERT ON social_images WHEN NEW.flare_id IS NOT NULL
 AND (SELECT COUNT(*) FROM social_images WHERE flare_id=NEW.flare_id)>=10
 BEGIN SELECT RAISE(ABORT,'maximum ten images'); END;
CREATE TRIGGER social_image_limit_update BEFORE UPDATE OF flare_id ON social_images WHEN NEW.flare_id IS NOT NULL
 AND NEW.flare_id IS NOT OLD.flare_id AND (SELECT COUNT(*) FROM social_images WHERE flare_id=NEW.flare_id)>=10
 BEGIN SELECT RAISE(ABORT,'maximum ten images'); END;
CREATE TABLE social_reactions (
 flare_id TEXT NOT NULL REFERENCES social_flares(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('hit','miss')), created_at TEXT NOT NULL, PRIMARY KEY(flare_id,profile_id)
);
CREATE TABLE social_flips (
 flare_id TEXT NOT NULL REFERENCES social_flares(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, PRIMARY KEY(flare_id,profile_id)
);
CREATE TABLE social_bunker (
 flare_id TEXT NOT NULL REFERENCES social_flares(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, PRIMARY KEY(flare_id,profile_id)
);
CREATE TABLE social_reports (
 id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 target_type TEXT NOT NULL CHECK(target_type IN ('flare','story','comment','profile')),
 target_id TEXT NOT NULL, target_profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','removed','banned')),
 resolved_by TEXT, created_at TEXT NOT NULL, resolved_at TEXT
);
CREATE INDEX social_moderation ON social_reports(status,created_at);
CREATE TABLE social_notifications (
 id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('follow','hit','miss','flip','comment','reply')),
 target_id TEXT NOT NULL, read_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX social_notification_inbox ON social_notifications(profile_id,created_at DESC);
CREATE TABLE social_rate_limits (
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 action TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL,
 PRIMARY KEY(profile_id,action)
);
