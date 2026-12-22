-- Social chat on MLS (RFC 9420) with quantum-safe keys. Additive only.
-- Holds public keys and membership. Messages, encrypted or not, never enter D1.
CREATE TABLE IF NOT EXISTS chat_devices (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=64),
  profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '' CHECK(length(label)<=40),
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS chat_devices_profile ON chat_devices(profile_id,revoked_at);
CREATE TABLE IF NOT EXISTS chat_key_packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL REFERENCES chat_devices(id) ON DELETE CASCADE,
  last_resort INTEGER NOT NULL CHECK(last_resort IN (0,1)),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_key_packages_device ON chat_key_packages(device_id,last_resort,id);
CREATE UNIQUE INDEX IF NOT EXISTS chat_key_packages_last ON chat_key_packages(device_id) WHERE last_resort=1;
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY NOT NULL,
  -- Empty for public event rooms, which belong to nobody.
  owner_profile_id TEXT REFERENCES social_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK(kind IN ('dm','squad','team','public')),
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  -- Goes up when a chat moves to fresh encryption: a new standard, or a repair.
  generation INTEGER NOT NULL DEFAULT 1 CHECK(generation>=1),
  renewed_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK((kind='public')=(owner_profile_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS chats_public_event ON chats(event_id) WHERE kind='public';
CREATE TABLE IF NOT EXISTS chat_members (
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY(chat_id,profile_id)
);
CREATE INDEX IF NOT EXISTS chat_members_profile ON chat_members(profile_id,chat_id);
-- Repeats the access rule at the write itself: mutual follows, no blocks.
CREATE TRIGGER IF NOT EXISTS chat_member_allowed BEFORE INSERT ON chat_members
WHEN NOT EXISTS(SELECT 1 FROM social_profiles p JOIN chats c ON c.id=NEW.chat_id
 WHERE p.id=NEW.profile_id AND p.status='active' AND (
  (c.kind='public' AND EXISTS(SELECT 1 FROM events WHERE id=c.event_id AND published=1))
  OR p.id=c.owner_profile_id
  OR (EXISTS(SELECT 1 FROM social_profiles WHERE id=c.owner_profile_id AND status='active')
   AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=c.owner_profile_id AND following_id=p.id)
   AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=p.id AND following_id=c.owner_profile_id)
   AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id=c.owner_profile_id AND blocked_id=p.id) OR (blocker_id=p.id AND blocked_id=c.owner_profile_id)))))
BEGIN SELECT RAISE(ABORT,'CHAT_MEMBER_ACCESS_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS chat_device_limit BEFORE INSERT ON chat_devices
WHEN (SELECT COUNT(*) FROM chat_devices WHERE profile_id=NEW.profile_id AND revoked_at IS NULL)>=10
BEGIN SELECT RAISE(ABORT,'CHAT_DEVICE_LIMIT'); END;
CREATE TRIGGER IF NOT EXISTS chat_device_fixed BEFORE UPDATE ON chat_devices
WHEN NEW.id<>OLD.id OR NEW.profile_id<>OLD.profile_id OR NEW.public_key<>OLD.public_key
 OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL)
BEGIN SELECT RAISE(ABORT,'CHAT_NEW_DEVICE_REQUIRED'); END;
