CREATE TABLE merchandise_carts (
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 account_user_id TEXT NOT NULL CHECK(account_user_id LIKE 'clerk:user_%'),
 version INTEGER NOT NULL CHECK(version>0),
 lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(organization_id,account_user_id)
);
CREATE TABLE merchandise_orders (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 company_id INTEGER NOT NULL DEFAULT 1 CHECK(company_id=1),
 website_id INTEGER NOT NULL DEFAULT 1 CHECK(website_id=1),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 account_user_id TEXT NOT NULL CHECK(account_user_id LIKE 'clerk:user_%'),
 idempotency_key TEXT NOT NULL,
 request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64),
 cart_version INTEGER NOT NULL CHECK(cart_version>0),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 status TEXT NOT NULL CHECK(status IN ('preparing','outcome_unknown','quoted','checkout_pending','payment_pending','paid','partially_refunded','refunded')),
 basket_json TEXT NOT NULL CHECK(json_valid(basket_json)),
 native_json TEXT CHECK(native_json IS NULL OR json_valid(native_json)),
 checkout_json TEXT CHECK(checkout_json IS NULL OR json_valid(checkout_json)),
 settlement_json TEXT CHECK(settlement_json IS NULL OR json_valid(settlement_json)),
 operation_token TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(organization_id,account_user_id,idempotency_key),
 UNIQUE(organization_id,account_user_id,cart_version)
);
CREATE INDEX merchandise_orders_account ON merchandise_orders(organization_id,account_user_id,created_at DESC);
CREATE TABLE merchandise_order_events (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 order_id TEXT NOT NULL REFERENCES merchandise_orders(id),
 account_user_id TEXT NOT NULL,
 action TEXT NOT NULL,
 order_version INTEGER NOT NULL CHECK(order_version>0),
 receipt_sha256 TEXT NOT NULL CHECK(length(receipt_sha256)=64),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 created_at TEXT NOT NULL,
 UNIQUE(order_id,order_version)
);
