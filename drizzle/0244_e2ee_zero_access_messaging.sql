-- Additive metadata only. Never put plaintext messages, ciphertext, chain keys,
-- private keys, delivery receipts or relay payloads in D1 (including JSON).
CREATE TABLE IF NOT EXISTS e2ee_devices (
  device_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  identity_pub_key TEXT NOT NULL CHECK(length(identity_pub_key)=64),
  signing_pub_key TEXT NOT NULL CHECK(length(signing_pub_key)=64),
  signed_prekey TEXT NOT NULL CHECK(length(signed_prekey)=64),
  prekey_signature TEXT NOT NULL CHECK(length(prekey_signature)=128),
  prekey_expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS e2ee_devices_user ON e2ee_devices(user_id,revoked_at);
CREATE TABLE IF NOT EXISTS e2ee_groups (
  id TEXT PRIMARY KEY NOT NULL,
  owner_profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK(kind IN ('dm','squad','team','public')),
  mode TEXT NOT NULL DEFAULT 'encrypted' CHECK(mode='encrypted'),
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  epoch INTEGER NOT NULL DEFAULT 1 CHECK(epoch >= 1),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS e2ee_group_members (
  group_id TEXT NOT NULL REFERENCES e2ee_groups(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY(group_id,profile_id)
);
CREATE INDEX IF NOT EXISTS e2ee_group_members_profile ON e2ee_group_members(profile_id,group_id);
CREATE TRIGGER IF NOT EXISTS e2ee_member_authorized BEFORE INSERT ON e2ee_group_members
WHEN NOT EXISTS(SELECT 1 FROM social_profiles p JOIN e2ee_groups g ON g.id=NEW.group_id
 JOIN social_profiles o ON o.id=g.owner_profile_id WHERE p.id=NEW.profile_id AND p.status='active' AND o.status='active'
 AND (p.id=o.id OR (g.kind='public' AND EXISTS(SELECT 1 FROM events WHERE id=g.event_id AND published=1)) OR (EXISTS(SELECT 1 FROM social_follows WHERE follower_id=o.id AND following_id=p.id)
 AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=p.id AND following_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id=o.id AND blocked_id=p.id) OR (blocker_id=p.id AND blocked_id=o.id)))))
BEGIN SELECT RAISE(ABORT,'E2EE_MEMBER_ACCESS_REQUIRED'); END;
-- Membership and device changes invalidate EVERY member's prior sender key.
-- Clients must distribute fresh keys to the current verified device set before
-- sending at the new epoch. No user action may turn encrypted groups into legacy.
CREATE TRIGGER IF NOT EXISTS e2ee_member_added AFTER INSERT ON e2ee_group_members
BEGIN UPDATE e2ee_groups SET epoch=epoch+1 WHERE id=NEW.group_id; END;
CREATE TRIGGER IF NOT EXISTS e2ee_member_removed AFTER DELETE ON e2ee_group_members
BEGIN UPDATE e2ee_groups SET epoch=epoch+1 WHERE id=OLD.group_id; END;
CREATE TRIGGER IF NOT EXISTS e2ee_device_added AFTER INSERT ON e2ee_devices
BEGIN UPDATE e2ee_groups SET epoch=epoch+1 WHERE id IN (SELECT group_id FROM e2ee_group_members WHERE profile_id=NEW.profile_id); END;
CREATE TRIGGER IF NOT EXISTS e2ee_device_changed AFTER UPDATE ON e2ee_devices
BEGIN UPDATE e2ee_groups SET epoch=epoch+1 WHERE id IN (SELECT group_id FROM e2ee_group_members WHERE profile_id IN (OLD.profile_id,NEW.profile_id)); END;
CREATE TRIGGER IF NOT EXISTS e2ee_device_deleted AFTER DELETE ON e2ee_devices
BEGIN UPDATE e2ee_groups SET epoch=epoch+1 WHERE id IN (SELECT group_id FROM e2ee_group_members WHERE profile_id=OLD.profile_id); END;
CREATE TRIGGER IF NOT EXISTS e2ee_profile_status AFTER UPDATE OF status ON social_profiles
WHEN NEW.status<>OLD.status
BEGIN UPDATE e2ee_groups SET epoch=epoch+1 WHERE id IN (SELECT group_id FROM e2ee_group_members WHERE profile_id=NEW.id); END;
CREATE UNIQUE INDEX IF NOT EXISTS e2ee_public_event ON e2ee_groups(event_id) WHERE kind='public';
CREATE TRIGGER IF NOT EXISTS e2ee_device_owner_insert BEFORE INSERT ON e2ee_devices
WHEN NOT EXISTS(SELECT 1 FROM social_profiles WHERE id=NEW.profile_id AND account_user_id=NEW.user_id AND status='active')
 OR (SELECT COUNT(*) FROM e2ee_devices WHERE user_id=NEW.user_id AND revoked_at IS NULL)>=10
BEGIN SELECT RAISE(ABORT,'E2EE_DEVICE_OWNER_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS e2ee_device_immutable_identity BEFORE UPDATE ON e2ee_devices
WHEN NEW.device_id<>OLD.device_id OR NEW.user_id<>OLD.user_id OR NEW.profile_id<>OLD.profile_id OR NEW.identity_pub_key<>OLD.identity_pub_key OR NEW.signing_pub_key<>OLD.signing_pub_key
BEGIN SELECT RAISE(ABORT,'E2EE_NEW_DEVICE_REQUIRED'); END;
