-- Unused, additive schema for a future separately reviewed payment adapter.
-- Existing test-only tables/triggers and runtime STRIPE_LIVE_KEY_FORBIDDEN stay intact.
CREATE TABLE payment_contexts_v2 (
 mode TEXT NOT NULL CHECK(mode IN ('test','live')),
 merchant_account_id TEXT NOT NULL CHECK(merchant_account_id GLOB 'acct_*'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(mode,merchant_account_id)
);
CREATE TABLE payment_customers_v2 (
 mode TEXT NOT NULL, merchant_account_id TEXT NOT NULL,
 account_user_id TEXT NOT NULL, provider_customer_id TEXT NOT NULL CHECK(provider_customer_id GLOB 'cus_*'),
 PRIMARY KEY(mode,merchant_account_id,account_user_id),
 UNIQUE(mode,merchant_account_id,provider_customer_id),
 FOREIGN KEY(mode,merchant_account_id) REFERENCES payment_contexts_v2(mode,merchant_account_id)
);
CREATE TABLE payment_orders_v2 (
 mode TEXT NOT NULL, merchant_account_id TEXT NOT NULL, id TEXT NOT NULL,
 account_user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('membership','academy','shop','booking','advertising','creator_subscription')),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
 request_key TEXT NOT NULL, request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(mode,merchant_account_id,id),
 UNIQUE(mode,merchant_account_id,account_user_id,request_key),
 FOREIGN KEY(mode,merchant_account_id,account_user_id) REFERENCES payment_customers_v2(mode,merchant_account_id,account_user_id)
);
CREATE TABLE payment_events_v2 (
 mode TEXT NOT NULL, merchant_account_id TEXT NOT NULL, event_id TEXT NOT NULL,
 order_id TEXT NOT NULL, event_type TEXT NOT NULL,
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
 received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(mode,merchant_account_id,event_id),
 FOREIGN KEY(mode,merchant_account_id,order_id) REFERENCES payment_orders_v2(mode,merchant_account_id,id)
);
CREATE TABLE payment_postings_v2 (
 mode TEXT NOT NULL, merchant_account_id TEXT NOT NULL, id TEXT NOT NULL,
 order_id TEXT NOT NULL, event_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('payment','refund','dispute','transfer','transfer_reversal')),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
 provider_object_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(mode,merchant_account_id,id),
 UNIQUE(mode,merchant_account_id,kind,provider_object_id),
 FOREIGN KEY(mode,merchant_account_id,order_id) REFERENCES payment_orders_v2(mode,merchant_account_id,id),
 FOREIGN KEY(mode,merchant_account_id,event_id) REFERENCES payment_events_v2(mode,merchant_account_id,event_id)
);
CREATE INDEX payment_orders_v2_account ON payment_orders_v2(mode,merchant_account_id,account_user_id,created_at,id);
CREATE TRIGGER payment_postings_v2_evidence BEFORE INSERT ON payment_postings_v2
WHEN NOT EXISTS (SELECT 1 FROM payment_events_v2 e JOIN payment_orders_v2 o ON o.mode=e.mode AND o.merchant_account_id=e.merchant_account_id AND o.id=e.order_id WHERE e.mode=NEW.mode AND e.merchant_account_id=NEW.merchant_account_id AND e.event_id=NEW.event_id AND e.order_id=NEW.order_id AND o.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT,'Payment evidence scope mismatch'); END;
CREATE TRIGGER payment_orders_v2_no_update BEFORE UPDATE ON payment_orders_v2 BEGIN SELECT RAISE(ABORT,'Immutable payment terms'); END;
CREATE TRIGGER payment_orders_v2_no_delete BEFORE DELETE ON payment_orders_v2 BEGIN SELECT RAISE(ABORT,'Immutable payment terms'); END;
CREATE TRIGGER payment_events_v2_no_update BEFORE UPDATE ON payment_events_v2 BEGIN SELECT RAISE(ABORT,'Immutable payment event'); END;
CREATE TRIGGER payment_events_v2_no_delete BEFORE DELETE ON payment_events_v2 BEGIN SELECT RAISE(ABORT,'Immutable payment event'); END;
CREATE TRIGGER payment_postings_v2_no_update BEFORE UPDATE ON payment_postings_v2 BEGIN SELECT RAISE(ABORT,'Immutable payment posting'); END;
CREATE TRIGGER payment_postings_v2_no_delete BEFORE DELETE ON payment_postings_v2 BEGIN SELECT RAISE(ABORT,'Immutable payment posting'); END;
