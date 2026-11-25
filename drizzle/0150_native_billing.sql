-- Native booking and billing ledger; no retired provider contracts or seed prices.
CREATE TABLE billing_availability (
 id TEXT PRIMARY KEY, instructor_account_user_id TEXT NOT NULL CHECK(instructor_account_user_id GLOB 'clerk:user_*'),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 CHECK(julianday(starts_at) IS NOT NULL AND julianday(ends_at)>julianday(starts_at))
);
CREATE TRIGGER billing_availability_overlap BEFORE INSERT ON billing_availability
 WHEN EXISTS(SELECT 1 FROM billing_availability WHERE instructor_account_user_id=NEW.instructor_account_user_id AND active=1 AND starts_at<NEW.ends_at AND ends_at>NEW.starts_at)
 BEGIN SELECT RAISE(ABORT,'Availability overlaps'); END;
CREATE TABLE billing_orders (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('booking','advertising')),
 account_user_id TEXT NOT NULL CHECK(account_user_id GLOB 'clerk:user_*'), beneficiary_account_user_id TEXT,
 slot_id TEXT REFERENCES billing_availability(id), title TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 status TEXT NOT NULL DEFAULT 'creating' CHECK(status IN('creating','open','paid','cancelled','refunding','refunded','disputed','failed','expired')),
 stripe_session_id TEXT UNIQUE, stripe_invoice_id TEXT UNIQUE, stripe_payment_intent_id TEXT UNIQUE,
 payment_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((kind='booking' AND slot_id IS NOT NULL) OR (kind='advertising' AND slot_id IS NULL))
);
CREATE UNIQUE INDEX billing_one_slot ON billing_orders(slot_id) WHERE status NOT IN('cancelled','refunded','failed','expired');
CREATE INDEX billing_account ON billing_orders(account_user_id,created_at);
CREATE TABLE billing_payment_events (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES billing_orders(id), event_type TEXT NOT NULL,
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER billing_event_immutable BEFORE UPDATE ON billing_payment_events BEGIN SELECT RAISE(ABORT,'Immutable payment event'); END;
CREATE TABLE billing_connect_accounts (
 account_user_id TEXT PRIMARY KEY CHECK(account_user_id GLOB 'clerk:user_*'), stripe_account_id TEXT NOT NULL UNIQUE CHECK(stripe_account_id GLOB 'acct_*'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE billing_settlements (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES billing_orders(id), account_user_id TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0), currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 status TEXT NOT NULL DEFAULT 'prepared' CHECK(status IN('prepared','transferring','transferred','held','reversed')),
 stripe_transfer_id TEXT UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER billing_slot_terms_immutable BEFORE UPDATE ON billing_availability
 WHEN NEW.id<>OLD.id OR NEW.instructor_account_user_id<>OLD.instructor_account_user_id OR NEW.title<>OLD.title OR NEW.starts_at<>OLD.starts_at OR NEW.ends_at<>OLD.ends_at OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency
 BEGIN SELECT RAISE(ABORT,'Immutable availability terms'); END;
CREATE TRIGGER billing_order_terms_immutable BEFORE UPDATE ON billing_orders
 WHEN NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.account_user_id<>OLD.account_user_id OR NEW.beneficiary_account_user_id IS NOT OLD.beneficiary_account_user_id OR NEW.slot_id IS NOT OLD.slot_id OR NEW.title<>OLD.title OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency OR NEW.mode<>OLD.mode
 BEGIN SELECT RAISE(ABORT,'Immutable order terms'); END;
