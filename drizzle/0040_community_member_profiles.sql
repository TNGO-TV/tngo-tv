-- Private, self-managed member preferences. No public profile or verification claim.
CREATE TABLE community_member_profiles (
  account_user_id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(account_user_id)) > 0),
  display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 2 AND 50),
  bio TEXT NOT NULL DEFAULT '' CHECK(length(bio) <= 300),
  interests_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(interests_json) AND json_type(interests_json)='array' AND json_array_length(interests_json)<=5),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
