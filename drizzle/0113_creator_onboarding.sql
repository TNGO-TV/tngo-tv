CREATE TABLE creator_onboarding_applications (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 account_user_id TEXT NOT NULL UNIQUE,
 email TEXT NOT NULL,
 display_name TEXT NOT NULL,
 handle TEXT NOT NULL UNIQUE,
 country TEXT NOT NULL DEFAULT '',
 channel_name TEXT NOT NULL,
 about TEXT NOT NULL CHECK(length(about)<=600),
 website TEXT NOT NULL DEFAULT '',
 payout_envelope_json TEXT,
 status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','changes_requested')),
 request_key TEXT NOT NULL UNIQUE,
 payload_sha256 TEXT NOT NULL,
 consent_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);
