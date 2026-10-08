CREATE TABLE merchandise_payment_operations (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 company_id INTEGER NOT NULL DEFAULT 1 CHECK(company_id=1),
 website_id INTEGER NOT NULL DEFAULT 1 CHECK(website_id=1),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 order_id TEXT NOT NULL REFERENCES merchandise_orders(id),
 account_user_id TEXT NOT NULL CHECK(account_user_id LIKE 'clerk:user_%'),
 source_order_version INTEGER NOT NULL CHECK(source_order_version>0),
 source_json TEXT NOT NULL CHECK(json_valid(source_json) AND length(source_json)<=65536),
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64),
 preparation_json TEXT NOT NULL CHECK(json_valid(preparation_json) AND length(preparation_json)<=24000),
 preparation_sha256 TEXT NOT NULL CHECK(length(preparation_sha256)=64 AND json_extract(preparation_json,'$.requestSha256')=preparation_sha256),
 binding_json TEXT NOT NULL CHECK(json_valid(binding_json) AND length(binding_json)<=4096),
 binding_sha256 TEXT NOT NULL CHECK(length(binding_sha256)=64),
 version INTEGER NOT NULL CHECK(version>0),
 phase TEXT NOT NULL CHECK(phase IN ('accepted','native_prepared','claimed','processed')),
 native_transaction_id INTEGER CHECK(native_transaction_id IS NULL OR native_transaction_id>0),
 payment_intent_id TEXT CHECK(payment_intent_id IS NULL OR (payment_intent_id LIKE 'pi_%' AND length(payment_intent_id)<=183)),
 lease_token TEXT,
 lease_until INTEGER,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(organization_id,order_id),
 CHECK((phase='accepted' AND native_transaction_id IS NULL AND payment_intent_id IS NULL)
  OR (phase IN ('native_prepared','claimed') AND native_transaction_id IS NOT NULL AND payment_intent_id IS NULL)
  OR (phase='processed' AND native_transaction_id IS NOT NULL AND payment_intent_id IS NOT NULL)),
 CHECK((lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0))
);
CREATE INDEX merchandise_payment_operations_account ON merchandise_payment_operations(organization_id,account_user_id,created_at);
CREATE TRIGGER merchandise_payment_operations_immutable BEFORE UPDATE ON merchandise_payment_operations
WHEN NEW.id!=OLD.id OR NEW.organization_id!=OLD.organization_id OR NEW.company_id!=OLD.company_id OR NEW.website_id!=OLD.website_id
 OR NEW.mode!=OLD.mode OR NEW.order_id!=OLD.order_id OR NEW.account_user_id!=OLD.account_user_id
 OR NEW.source_order_version!=OLD.source_order_version OR NEW.source_json!=OLD.source_json OR NEW.source_sha256!=OLD.source_sha256
 OR NEW.preparation_json!=OLD.preparation_json OR NEW.preparation_sha256!=OLD.preparation_sha256 OR NEW.binding_json!=OLD.binding_json OR NEW.binding_sha256!=OLD.binding_sha256
 OR NEW.created_at!=OLD.created_at OR NEW.version!=OLD.version+1
 OR (OLD.native_transaction_id IS NOT NULL AND NEW.native_transaction_id IS NOT OLD.native_transaction_id)
 OR (OLD.payment_intent_id IS NOT NULL AND NEW.payment_intent_id IS NOT OLD.payment_intent_id)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='accepted' AND NEW.phase='native_prepared' OR OLD.phase='native_prepared' AND NEW.phase='claimed' OR OLD.phase='claimed' AND NEW.phase='processed')
BEGIN SELECT RAISE(ABORT,'Merchandise payment identity or progression changed'); END;
CREATE TRIGGER merchandise_payment_operations_no_delete BEFORE DELETE ON merchandise_payment_operations
BEGIN SELECT RAISE(ABORT,'Merchandise payment operations are retained'); END;
