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
