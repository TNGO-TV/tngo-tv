-- Private verification records: no document images, public identity or membership grants.
CREATE TABLE community_verifications (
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
CREATE INDEX community_verifications_status ON community_verifications(status,requested_at,account_user_id);
CREATE TABLE community_verification_audit (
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
-- Triggered audit insertion shares the mutation transaction, including request retries.
CREATE TRIGGER community_verification_created AFTER INSERT ON community_verifications BEGIN
  INSERT INTO community_verification_audit(account_user_id,version,previous_status,status,actor_account_id,occurred_at,method,evidence_reference,expires_at)
  VALUES(NEW.account_user_id,NEW.version,NULL,NEW.status,COALESCE(NEW.reviewer_account_id,NEW.account_user_id),COALESCE(NEW.reviewed_at,NEW.requested_at),NEW.method,NEW.evidence_reference,NEW.expires_at);
END;
CREATE TRIGGER community_verification_version BEFORE UPDATE ON community_verifications BEGIN
  SELECT CASE WHEN NEW.account_user_id<>OLD.account_user_id OR NEW.version<>OLD.version+1 THEN RAISE(ABORT,'verification version conflict') END;
END;
CREATE TRIGGER community_verification_updated AFTER UPDATE ON community_verifications BEGIN
  INSERT INTO community_verification_audit(account_user_id,version,previous_status,status,actor_account_id,occurred_at,method,evidence_reference,expires_at)
  VALUES(NEW.account_user_id,NEW.version,OLD.status,NEW.status,COALESCE(NEW.reviewer_account_id,NEW.account_user_id),COALESCE(NEW.reviewed_at,NEW.requested_at),NEW.method,NEW.evidence_reference,NEW.expires_at);
END;

CREATE TRIGGER community_verification_audit_no_update BEFORE UPDATE ON community_verification_audit BEGIN
  SELECT RAISE(ABORT,'verification audit is immutable');
END;
CREATE TRIGGER community_verification_audit_no_delete BEFORE DELETE ON community_verification_audit BEGIN
  SELECT RAISE(ABORT,'verification audit is immutable');
END;
