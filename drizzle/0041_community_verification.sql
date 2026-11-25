-- Private verification records: no document images, public identity or membership grants.
CREATE TABLE IF NOT EXISTS community_verifications (
  account_user_id TEXT PRIMARY KEY NOT NULL REFERENCES community_member_profiles(account_user_id),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','revoked')),
  version INTEGER NOT NULL CHECK(version >= 1),
  requested_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewer_account_id TEXT,
  method TEXT,
  evidence_reference TEXT,
  expires_at TEXT,
  CHECK(reviewer_account_id IS NULL OR reviewer_account_id <> account_user_id),
  CHECK(status <> 'approved' OR (reviewed_at IS NOT NULL AND reviewer_account_id IS NOT NULL AND method='assisted_identity_review' AND evidence_reference IS NOT NULL AND expires_at IS NOT NULL)),
  CHECK(status <> 'pending' OR (reviewed_at IS NULL AND reviewer_account_id IS NULL AND method IS NULL AND evidence_reference IS NULL AND expires_at IS NULL))
);
CREATE INDEX IF NOT EXISTS community_verifications_status ON community_verifications(status,requested_at,account_user_id);
CREATE TABLE IF NOT EXISTS community_verification_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_user_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  previous_status TEXT,
  status TEXT NOT NULL,
  actor_account_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  method TEXT,
  evidence_reference TEXT,
  expires_at TEXT,
  UNIQUE(account_user_id,version)
);
-- Idempotent cleanup also supports retry after a partially applied earlier revision.
DROP TRIGGER IF EXISTS community_verification_created;
DROP TRIGGER IF EXISTS community_verification_version;
DROP TRIGGER IF EXISTS community_verification_updated;
DROP TRIGGER IF EXISTS community_verification_audit_no_update;
DROP TRIGGER IF EXISTS community_verification_audit_no_delete;
-- The service appends audit and mutation together using an atomic D1 batch.
