-- Private membership preference. No publication or rights records are created.
CREATE TABLE brand_channel_follows (
  organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  account_user_id TEXT NOT NULL CHECK(account_user_id GLOB 'clerk:user_*'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, channel_id, account_user_id)
);
CREATE INDEX brand_channel_follows_account ON brand_channel_follows(account_user_id, organization_id);
