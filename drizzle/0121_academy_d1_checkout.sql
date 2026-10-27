CREATE TABLE academy_d1_checkouts (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), account_user_id TEXT NOT NULL,
 request_key TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 stripe_session_id TEXT UNIQUE, stripe_intent_id TEXT UNIQUE,
 status TEXT NOT NULL DEFAULT 'creating' CHECK(status IN ('creating','open','paid','refunded','disputed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, paid_at TEXT,
 UNIQUE(account_user_id,course_id,request_key)
);
CREATE INDEX academy_d1_checkout_account ON academy_d1_checkouts(account_user_id,created_at);
CREATE TABLE academy_d1_payment_events (
 id TEXT PRIMARY KEY, payload_sha256 TEXT NOT NULL, checkout_id TEXT NOT NULL REFERENCES academy_d1_checkouts(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
