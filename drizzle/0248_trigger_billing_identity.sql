-- 0248: subject-bound erasure receipts and Trigger billing identities.
CREATE TABLE IF NOT EXISTS account_erasure_acknowledgements (
 account_user_id TEXT PRIMARY KEY,
 vault_purged_at TEXT NOT NULL,
 issuer_deleted_at TEXT NOT NULL,
 sessions_revoked_at TEXT NOT NULL,
 acknowledged_at TEXT NOT NULL
);
--> statement-breakpoint
--> statement-breakpoint
-- Preserve every financial row, index, relation and existing immutable-term guard.
--> statement-breakpoint
-- Repeating this migration preserves rows and restores the same schema. Apply atomically.
--> statement-breakpoint
PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE _0248_billing_availability AS SELECT * FROM billing_availability;
--> statement-breakpoint
CREATE TABLE _0248_billing_orders AS SELECT * FROM billing_orders;
--> statement-breakpoint
CREATE TABLE _0248_billing_payment_events AS SELECT * FROM billing_payment_events;
--> statement-breakpoint
CREATE TABLE _0248_billing_connect_accounts AS SELECT * FROM billing_connect_accounts;
--> statement-breakpoint
CREATE TABLE _0248_billing_settlements AS SELECT * FROM billing_settlements;
--> statement-breakpoint
DROP TABLE billing_settlements;
--> statement-breakpoint
DROP TABLE billing_connect_accounts;
--> statement-breakpoint
DROP TABLE billing_payment_events;
--> statement-breakpoint
DROP TABLE billing_orders;
--> statement-breakpoint
DROP TABLE billing_availability;
--> statement-breakpoint
CREATE TABLE billing_availability (
 id TEXT PRIMARY KEY, instructor_account_user_id TEXT NOT NULL CHECK((instructor_account_user_id GLOB 'clerk:user_*' OR (instructor_account_user_id GLOB 'trigger:*' AND length(instructor_account_user_id) BETWEEN 9 AND 188 AND substr(instructor_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 CHECK(julianday(starts_at) IS NOT NULL AND julianday(ends_at)>julianday(starts_at))
);
--> statement-breakpoint
CREATE TABLE billing_orders (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('booking','advertising')),
 account_user_id TEXT NOT NULL CHECK((account_user_id GLOB 'clerk:user_*' OR (account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))), beneficiary_account_user_id TEXT,
 slot_id TEXT REFERENCES billing_availability(id), title TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 status TEXT NOT NULL DEFAULT 'creating' CHECK(status IN('creating','open','paid','cancelled','refunding','refunded','disputed','failed','expired')),
 stripe_session_id TEXT UNIQUE, stripe_invoice_id TEXT UNIQUE, stripe_payment_intent_id TEXT UNIQUE,
 payment_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((kind='booking' AND slot_id IS NOT NULL) OR (kind='advertising' AND slot_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE billing_payment_events (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES billing_orders(id), event_type TEXT NOT NULL,
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE billing_connect_accounts (
 account_user_id TEXT PRIMARY KEY CHECK((account_user_id GLOB 'clerk:user_*' OR (account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))), stripe_account_id TEXT NOT NULL UNIQUE CHECK(stripe_account_id GLOB 'acct_*'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE billing_settlements (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES billing_orders(id), account_user_id TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0), currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 status TEXT NOT NULL DEFAULT 'prepared' CHECK(status IN('prepared','transferring','transferred','held','reversed')),
 stripe_transfer_id TEXT UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
INSERT INTO billing_availability SELECT * FROM _0248_billing_availability;
--> statement-breakpoint
INSERT INTO billing_orders SELECT * FROM _0248_billing_orders;
--> statement-breakpoint
INSERT INTO billing_payment_events SELECT * FROM _0248_billing_payment_events;
--> statement-breakpoint
INSERT INTO billing_connect_accounts SELECT * FROM _0248_billing_connect_accounts;
--> statement-breakpoint
INSERT INTO billing_settlements SELECT * FROM _0248_billing_settlements;
--> statement-breakpoint
CREATE INDEX billing_account ON billing_orders(account_user_id,created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX billing_one_slot ON billing_orders(slot_id) WHERE status NOT IN('cancelled','refunded','failed','expired');
--> statement-breakpoint
CREATE INDEX billing_orders_account_cursor_order ON billing_orders(account_user_id,created_at DESC,id);
--> statement-breakpoint
CREATE INDEX billing_orders_cursor_order ON billing_orders(created_at DESC,id);
--> statement-breakpoint
CREATE TRIGGER billing_availability_overlap BEFORE INSERT ON billing_availability
 WHEN EXISTS(SELECT 1 FROM billing_availability WHERE instructor_account_user_id=NEW.instructor_account_user_id AND active=1 AND starts_at<NEW.ends_at AND ends_at>NEW.starts_at)
 BEGIN SELECT RAISE(ABORT,'Availability overlaps'); END;
--> statement-breakpoint
CREATE TRIGGER billing_event_immutable BEFORE UPDATE ON billing_payment_events BEGIN SELECT RAISE(ABORT,'Immutable payment event'); END;
--> statement-breakpoint
CREATE TRIGGER billing_order_terms_immutable BEFORE UPDATE ON billing_orders
 WHEN (NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.account_user_id<>OLD.account_user_id OR NEW.beneficiary_account_user_id IS NOT OLD.beneficiary_account_user_id OR NEW.slot_id IS NOT OLD.slot_id OR NEW.title<>OLD.title OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency OR NEW.mode<>OLD.mode) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`beneficiary_account_user_id` IS NOT OLD.`beneficiary_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`kind` IS OLD.`kind`
 AND NEW.`slot_id` IS OLD.`slot_id`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`amount_minor` IS OLD.`amount_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`stripe_session_id` IS OLD.`stripe_session_id`
 AND NEW.`stripe_invoice_id` IS OLD.`stripe_invoice_id`
 AND NEW.`stripe_payment_intent_id` IS OLD.`stripe_payment_intent_id`
 AND NEW.`payment_url` IS OLD.`payment_url`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`beneficiary_account_user_id` IS CASE WHEN OLD.`beneficiary_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`beneficiary_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`beneficiary_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Immutable order terms'); END;
--> statement-breakpoint
CREATE TRIGGER billing_slot_terms_immutable BEFORE UPDATE ON billing_availability
 WHEN (NEW.id<>OLD.id OR NEW.instructor_account_user_id<>OLD.instructor_account_user_id OR NEW.title<>OLD.title OR NEW.starts_at<>OLD.starts_at OR NEW.ends_at<>OLD.ends_at OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`instructor_account_user_id` IS NOT OLD.`instructor_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`starts_at` IS OLD.`starts_at`
 AND NEW.`ends_at` IS OLD.`ends_at`
 AND NEW.`amount_minor` IS OLD.`amount_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`active` IS OLD.`active`
 AND NEW.`instructor_account_user_id` IS CASE WHEN OLD.`instructor_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`instructor_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`instructor_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Immutable availability terms'); END;
--> statement-breakpoint
DROP TABLE _0248_billing_settlements;
--> statement-breakpoint
DROP TABLE _0248_billing_connect_accounts;
--> statement-breakpoint
DROP TABLE _0248_billing_payment_events;
--> statement-breakpoint
DROP TABLE _0248_billing_orders;
--> statement-breakpoint
DROP TABLE _0248_billing_availability;
--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;

--> statement-breakpoint
-- Recipient bindings are reviewed by an authenticated owner. No legacy email
-- backfill: unbound invitations remain unusable until explicitly reviewed.
DROP INDEX IF EXISTS channel_invitations_pending_email_unique;
--> statement-breakpoint
CREATE UNIQUE INDEX channel_invitations_pending_email_unique ON channel_invitations(channel_id,invited_email) WHERE status='pending' AND invited_email<>'';
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS invitation_recipient_binding_immutable BEFORE UPDATE ON account_identity_bindings
WHEN OLD.table_name IN ('invitations','channel_invitations','invitation_delivery_queue')
BEGIN SELECT RAISE(ABORT,'INVITATION_BINDING_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS invitation_verified_recipient BEFORE UPDATE OF status ON invitations
WHEN NEW.status='accepted' AND OLD.status='invited'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='invitations' AND b.record_id=NEW.id AND b.account_user_id=NEW.accepted_user_id AND b.evidence_reference<>'')
 THEN RAISE(ABORT,'INVITATION_RECIPIENT_REQUIRED') END;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS channel_verified_recipient BEFORE UPDATE OF status ON channel_invitations
WHEN NEW.status='accepted' AND OLD.status='pending'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='channel_invitations' AND b.record_id=NEW.id AND b.evidence_reference<>'')
 THEN RAISE(ABORT,'INVITATION_RECIPIENT_REQUIRED') END;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS membership_verified_recipient BEFORE INSERT ON channel_memberships
WHEN NEW.user_email=''
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='channel_invitations' AND b.record_id=NEW.invitation_id AND b.account_user_id=NEW.account_user_id AND b.evidence_reference<>'')
 THEN RAISE(ABORT,'INVITATION_RECIPIENT_REQUIRED') END;
END;

--> statement-breakpoint
DROP TRIGGER IF EXISTS channel_memberships_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_tenant_insert`
BEFORE INSERT ON `channel_memberships`
WHEN NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)
	OR NOT EXISTS (
		SELECT 1 FROM `channel_invitations`
		WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id` AND (`invited_email` = NEW.`user_email` OR (NEW.`user_email`='' AND EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='channel_invitations' AND b.record_id=NEW.`invitation_id` AND b.account_user_id=NEW.`account_user_id` AND b.evidence_reference<>'')))
			AND `role` = NEW.`role`
			AND ((NEW.`status` = 'invited' AND `status` = 'pending')
				OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted'))
	)
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;

--> statement-breakpoint
DROP TRIGGER IF EXISTS channel_memberships_tenant_update;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`invitation_id`,`user_email`,`role`,`status` ON `channel_memberships`
WHEN ((NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
	OR NOT EXISTS (
		SELECT 1 FROM `channel_invitations`
		WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id` AND (`invited_email` = NEW.`user_email` OR (NEW.`user_email`='' AND EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='channel_invitations' AND b.record_id=NEW.`invitation_id` AND b.account_user_id=NEW.`account_user_id` AND b.evidence_reference<>'')))
			AND `role` = NEW.`role`
			AND ((NEW.`status` = 'invited' AND `status` = 'pending')
				OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted'))
	)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;

--> statement-breakpoint
DROP TRIGGER IF EXISTS invitation_brand_accept;
--> statement-breakpoint
CREATE TRIGGER invitation_brand_accept AFTER UPDATE OF status ON invitations
WHEN NEW.status='accepted' AND OLD.status='invited' AND NEW.role='brand'
BEGIN
 SELECT CASE WHEN NOT EXISTS (
   SELECT 1 FROM channel_invitations ci JOIN channel_studio_workspaces w
   ON w.channel_id=ci.channel_id AND w.organization_id=ci.organization_id AND w.status='active'
   WHERE ci.id=NEW.channel_invitation_id AND ci.organization_id='org_tngo'
   AND ci.invited_email=NEW.email AND ci.token_sha256=NEW.token_hash
   AND ci.status='pending' AND ci.expires_at>NEW.accepted_at
 ) THEN RAISE(ABORT,'CHANNEL_INVITATION_UNAVAILABLE') END;
 UPDATE channel_invitations SET status='accepted', accepted_by=NEW.email,
 accepted_at=NEW.accepted_at, updated_at=NEW.accepted_at, version=version+1
 WHERE id=NEW.channel_invitation_id;
 INSERT INTO channel_memberships
 (id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at,version,created_at,updated_at)
 SELECT 'invitation_member_'||NEW.id, organization_id,channel_id,'',NEW.accepted_user_id,role,'active',id,invited_by,created_at,NEW.email,NEW.accepted_at,1,NEW.accepted_at,NEW.accepted_at
 FROM channel_invitations WHERE id=NEW.channel_invitation_id;
END;
--> statement-breakpoint
-- Preserve existing private follows while admitting verified opaque Trigger subjects.
-- The old CHECK silently discarded Trigger writes made with INSERT OR IGNORE.
CREATE TABLE trigger_follow_rows_0248 AS SELECT * FROM brand_channel_follows;
--> statement-breakpoint
DROP TABLE brand_channel_follows;
--> statement-breakpoint
CREATE TABLE brand_channel_follows (
  organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  account_user_id TEXT NOT NULL CHECK(account_user_id GLOB 'clerk:user_*' OR
    (account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188
     AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, channel_id, account_user_id)
);
--> statement-breakpoint
INSERT INTO brand_channel_follows SELECT * FROM trigger_follow_rows_0248;
--> statement-breakpoint
DROP TABLE trigger_follow_rows_0248;
--> statement-breakpoint
CREATE INDEX brand_channel_follows_account ON brand_channel_follows(account_user_id, organization_id);
