-- 0255: account deletion queue lease/backoff, distinct erasure receipts,
-- external erasure link tracking, staged instructor uploads, and Trigger
-- subject support in channel_audit_events_no_update.
ALTER TABLE account_deletions ADD COLUMN next_retry_at TEXT;
--> statement-breakpoint
ALTER TABLE account_deletions ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE account_deletions ADD COLUMN lease_until TEXT;
--> statement-breakpoint
ALTER TABLE account_deletions ADD COLUMN last_stage TEXT;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS account_deletions_retry_lease
 ON account_deletions(purged_at, next_retry_at, lease_until, purge_after);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS account_erasure_acknowledgements (
 account_user_id TEXT PRIMARY KEY,
 vault_purged_at TEXT NOT NULL,
 issuer_deleted_at TEXT NOT NULL,
 sessions_revoked_at TEXT NOT NULL,
 acknowledged_at TEXT NOT NULL
);
--> statement-breakpoint
ALTER TABLE account_erasure_acknowledgements ADD COLUMN vault_status TEXT;
--> statement-breakpoint
ALTER TABLE account_erasure_acknowledgements ADD COLUMN issuer_status TEXT;
--> statement-breakpoint
ALTER TABLE account_erasure_acknowledgements ADD COLUMN sessions_status TEXT;
--> statement-breakpoint
ALTER TABLE account_erasure_acknowledgements ADD COLUMN receipt_json TEXT;
--> statement-breakpoint
ALTER TABLE newsletter_preferences
 ADD COLUMN provider_link_status TEXT NOT NULL DEFAULT 'local_only'
 CHECK(provider_link_status IN ('local_only','linked','erased','pending_review'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS account_external_erasure_links (
 table_name TEXT NOT NULL,
 record_id TEXT NOT NULL,
 account_user_id TEXT NOT NULL,
 provider TEXT NOT NULL DEFAULT '',
 external_ref TEXT NOT NULL DEFAULT '',
 link_status TEXT NOT NULL DEFAULT 'local_only'
  CHECK(link_status IN ('local_only','linked','erased','pending_review')),
 erasure_receipt_id TEXT,
 erased_at TEXT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(table_name, record_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS account_external_erasure_links_account
 ON account_external_erasure_links(account_user_id, link_status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS academy_application_uploads (
 id TEXT PRIMARY KEY NOT NULL,
 lead_id TEXT NOT NULL,
 account_user_id TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE,
 file_name TEXT NOT NULL,
 content_type TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'staged' CHECK(status IN ('staged','promoted','abandoned')),
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS academy_application_uploads_gc
 ON academy_application_uploads(status, expires_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS academy_application_uploads_account
 ON academy_application_uploads(account_user_id);
--> statement-breakpoint
DROP TRIGGER IF EXISTS `channel_audit_events_no_update`;
--> statement-breakpoint
CREATE TRIGGER `channel_audit_events_no_update`
BEFORE UPDATE ON `channel_audit_events`
WHEN (
 NEW.`id` IS NOT OLD.`id`
 OR NEW.`organization_id` IS NOT OLD.`organization_id`
 OR NEW.`channel_id` IS NOT OLD.`channel_id`
 OR NEW.`actor_role` IS NOT OLD.`actor_role`
 OR NEW.`action` IS NOT OLD.`action`
 OR NEW.`entity_type` IS NOT OLD.`entity_type`
 OR NEW.`entity_id` IS NOT OLD.`entity_id`
 OR NEW.`request_id` IS NOT OLD.`request_id`
 OR NEW.`payload_json` IS NOT OLD.`payload_json`
 OR NEW.`payload_sha256` IS NOT OLD.`payload_sha256`
 OR NEW.`occurred_at` IS NOT OLD.`occurred_at`
 OR NEW.`created_at` IS NOT OLD.`created_at`
 OR (NEW.`actor_email` IS OLD.`actor_email` AND NEW.`actor_account_user_id` IS OLD.`actor_account_user_id`)
 OR NOT EXISTS (
  SELECT 1 FROM account_deletions d
  WHERE d.clerk_deleted_at IS NOT NULL
   AND d.purged_at IS NULL
   AND julianday(d.purge_after) <= julianday('now')
   AND (d.redaction_user_id GLOB 'clerk:user_deleted_*' OR d.redaction_user_id GLOB 'trigger:user_deleted_*')
   AND d.redaction_email = d.redaction_user_id || '@deleted.invalid'
   AND NEW.`actor_email` IS CASE
    WHEN OLD.`actor_email` = d.account_user_id THEN d.redaction_user_id
    WHEN d.email <> '' AND OLD.`actor_email` = d.email THEN d.redaction_email
    ELSE OLD.`actor_email`
   END
   AND NEW.`actor_account_user_id` IS CASE
    WHEN OLD.`actor_account_user_id` = d.account_user_id THEN d.redaction_user_id
    WHEN d.email <> '' AND OLD.`actor_account_user_id` = d.email THEN d.redaction_email
    ELSE OLD.`actor_account_user_id`
   END
 )
)
BEGIN SELECT RAISE(ABORT, 'channel audit events are immutable'); END;
