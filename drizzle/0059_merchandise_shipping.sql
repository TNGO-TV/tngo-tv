CREATE TABLE merchandise_shipping (
 order_id TEXT PRIMARY KEY NOT NULL REFERENCES merchandise_orders(id),
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 company_id INTEGER NOT NULL DEFAULT 1 CHECK(company_id=1),
 website_id INTEGER NOT NULL DEFAULT 1 CHECK(website_id=1),
 account_user_id TEXT NOT NULL CHECK(account_user_id LIKE 'clerk:user_%'),
 version INTEGER NOT NULL CHECK(version>0),
 state TEXT NOT NULL CHECK(state IN ('awaiting_delivery','rate_pending','rate_ready','confirmation_pending','applied')),
 draft_json TEXT NOT NULL CHECK(json_valid(draft_json)),
 selection_json TEXT CHECK(selection_json IS NULL OR json_valid(selection_json)),
 operation_token TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE TABLE merchandise_shipping_events (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 order_id TEXT NOT NULL REFERENCES merchandise_shipping(order_id),
 account_user_id TEXT NOT NULL,
 shipping_version INTEGER NOT NULL CHECK(shipping_version>0),
 action TEXT NOT NULL,
 receipt_sha256 TEXT NOT NULL CHECK(length(receipt_sha256)=64),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 created_at TEXT NOT NULL,
 UNIQUE(order_id,shipping_version)
);
CREATE TRIGGER merchandise_shipping_insert_scope BEFORE INSERT ON merchandise_shipping
WHEN NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.organization_id=NEW.organization_id AND o.company_id=NEW.company_id AND o.website_id=NEW.website_id AND o.account_user_id=NEW.account_user_id AND o.mode='test' AND o.status IN ('preparing','outcome_unknown','quoted'))
BEGIN SELECT RAISE(ABORT,'Shipping order scope changed'); END;
CREATE TRIGGER merchandise_shipping_update_scope BEFORE UPDATE ON merchandise_shipping
WHEN NEW.order_id!=OLD.order_id OR NEW.organization_id!=OLD.organization_id OR NEW.company_id!=OLD.company_id OR NEW.website_id!=OLD.website_id OR NEW.account_user_id!=OLD.account_user_id OR NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.organization_id=NEW.organization_id AND o.company_id=NEW.company_id AND o.website_id=NEW.website_id AND o.account_user_id=NEW.account_user_id AND o.mode='test' AND o.status IN ('preparing','outcome_unknown','quoted'))
BEGIN SELECT RAISE(ABORT,'Shipping order scope changed'); END;
