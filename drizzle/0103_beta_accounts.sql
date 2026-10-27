CREATE TABLE account_preferences (
 account_user_id TEXT PRIMARY KEY NOT NULL,
 privacy TEXT NOT NULL DEFAULT 'public' CHECK(privacy IN ('public','private')),
 notifications_json TEXT NOT NULL DEFAULT '{"email":true,"follow":true,"reply":true,"upload":true,"course":true}' CHECK(json_valid(notifications_json)),
 updated_at TEXT NOT NULL
);
CREATE TABLE account_deletions (
 account_user_id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL,
 requested_at TEXT NOT NULL,
 purge_after TEXT NOT NULL,
 clerk_deleted_at TEXT,
 purged_at TEXT,
 failure TEXT
);
CREATE INDEX account_deletions_due ON account_deletions(purged_at,purge_after);
