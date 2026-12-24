-- Where a member asked for alerts on their phone. Additive only.
-- The token is an address at the phone maker's delivery service. It leaves with the account.
CREATE TABLE IF NOT EXISTS alert_phones (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=64),
  profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK(platform IN ('ios','android')),
  token TEXT NOT NULL CHECK(length(token) BETWEEN 32 AND 4096),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS alert_phones_profile ON alert_phones(profile_id,updated_at);
