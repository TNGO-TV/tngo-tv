-- Retained owner-reviewed test refund intents; no native or provider activation.
CREATE TABLE merchandise_refund_operations (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo',
 company_id INTEGER NOT NULL DEFAULT 1,
 website_id INTEGER NOT NULL DEFAULT 1,
 mode TEXT NOT NULL DEFAULT 'test',
 order_id TEXT NOT NULL REFERENCES merchandise_orders(id),
 account_user_id TEXT NOT NULL,
 source_order_version INTEGER NOT NULL,
 review_json TEXT NOT NULL,
 review_sha256 TEXT NOT NULL,
 source_json TEXT NOT NULL,
 source_sha256 TEXT NOT NULL,
 binding_json TEXT NOT NULL,
 binding_sha256 TEXT NOT NULL,
 request_json TEXT NOT NULL,
 request_sha256 TEXT NOT NULL,
 evidence_json TEXT NOT NULL,
 evidence_sha256 TEXT NOT NULL,
 reviewed_by_email TEXT NOT NULL,
 reviewed_by_account_user_id TEXT NOT NULL,
 updated_by_email TEXT NOT NULL,
 updated_by_account_user_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 phase TEXT NOT NULL,
 native_refund_transaction_id INTEGER,
 provider_refund_id TEXT,
 provider_status TEXT,
 observation_json TEXT,
 credit_request_json TEXT,
 credit_request_sha256 TEXT,
 credit_note_id INTEGER,
 lease_token TEXT,
 lease_until INTEGER,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(organization_id,native_refund_transaction_id),
 UNIQUE(organization_id,provider_refund_id),
 CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'),
 CHECK(id LIKE 'merch_refund_%' AND length(id)=77),
 CHECK(account_user_id LIKE 'clerk:user_%' AND length(account_user_id)<=191),
 CHECK(source_order_version>0 AND version>0),
 CHECK(json_valid(review_json) AND length(review_json)<=4096),
 CHECK(json_valid(source_json) AND length(source_json)<=262144),
 CHECK(json_valid(binding_json) AND length(binding_json)<=4096),
 CHECK(json_valid(request_json) AND length(request_json)<=24000 AND json_extract(request_json,'$.requestSha256')=request_sha256),
 CHECK(json_valid(evidence_json) AND length(evidence_json)<=16384),
 CHECK(reviewed_by_account_user_id LIKE 'clerk:user_%' AND updated_by_account_user_id LIKE 'clerk:user_%'),
 CHECK(length(reviewed_by_email) BETWEEN 3 AND 254 AND length(updated_by_email) BETWEEN 3 AND 254),
 CHECK(phase IN ('reviewed','native_claimed','provider_observed','accounting_verified')),
 CHECK(native_refund_transaction_id IS NULL OR native_refund_transaction_id>0),
 CHECK(provider_refund_id IS NULL OR (provider_refund_id LIKE 're_%' AND length(provider_refund_id)<=183)),
 CHECK(provider_status IS NULL OR provider_status IN ('pending','requires_action','succeeded','failed','canceled')),
 CHECK(observation_json IS NULL OR (json_valid(observation_json) AND length(observation_json)<=4096)),
 CHECK((phase='reviewed' AND native_refund_transaction_id IS NULL AND provider_refund_id IS NULL AND provider_status IS NULL AND observation_json IS NULL) OR (phase='native_claimed' AND native_refund_transaction_id IS NOT NULL AND provider_refund_id IS NULL AND provider_status IS NULL AND observation_json IS NULL) OR (phase IN ('provider_observed','accounting_verified') AND native_refund_transaction_id IS NOT NULL AND provider_refund_id IS NOT NULL AND provider_status IS NOT NULL AND observation_json IS NOT NULL)),
 CHECK((credit_request_json IS NULL AND credit_request_sha256 IS NULL) OR (credit_request_json IS NOT NULL AND credit_request_sha256 IS NOT NULL AND json_valid(credit_request_json) AND length(credit_request_json)<=24000 AND length(credit_request_sha256)=64 AND credit_request_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK(credit_note_id IS NULL OR (credit_note_id>0 AND credit_request_json IS NOT NULL)),
 CHECK(phase<>'accounting_verified' OR (credit_request_json IS NOT NULL AND credit_note_id IS NOT NULL)),
 CHECK((lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0)),
 CHECK(julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at),
 CHECK(length(review_sha256)=64 AND review_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(binding_sha256)=64 AND binding_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^a-f0-9]*')
);
CREATE UNIQUE INDEX merchandise_refund_operations_unresolved ON merchandise_refund_operations(organization_id,order_id) WHERE phase!='accounting_verified';
CREATE INDEX merchandise_refund_operations_account ON merchandise_refund_operations(organization_id,account_user_id,created_at);
CREATE TRIGGER merchandise_refund_operations_initial BEFORE INSERT ON merchandise_refund_operations
WHEN NEW.version<>1 OR NEW.phase<>'reviewed' OR NEW.lease_token IS NOT NULL OR NEW.credit_request_json IS NOT NULL OR NEW.credit_note_id IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.account_user_id=NEW.account_user_id
 AND o.organization_id=NEW.organization_id AND o.company_id=1 AND o.website_id=1 AND o.mode='test'
 AND o.version=NEW.source_order_version AND o.status IN ('paid','partially_refunded'))
BEGIN SELECT RAISE(ABORT,'Refund requires one scoped reviewed paid source'); END;
CREATE TRIGGER merchandise_refund_operations_immutable BEFORE UPDATE ON merchandise_refund_operations
WHEN NEW.id IS NOT OLD.id
 OR NEW.organization_id IS NOT OLD.organization_id
 OR NEW.company_id IS NOT OLD.company_id
 OR NEW.website_id IS NOT OLD.website_id
 OR NEW.mode IS NOT OLD.mode
 OR NEW.order_id IS NOT OLD.order_id
 OR NEW.account_user_id IS NOT OLD.account_user_id
 OR NEW.source_order_version IS NOT OLD.source_order_version
 OR NEW.review_json IS NOT OLD.review_json
 OR NEW.review_sha256 IS NOT OLD.review_sha256
 OR NEW.source_json IS NOT OLD.source_json
 OR NEW.source_sha256 IS NOT OLD.source_sha256
 OR NEW.binding_json IS NOT OLD.binding_json
 OR NEW.binding_sha256 IS NOT OLD.binding_sha256
 OR NEW.request_json IS NOT OLD.request_json
 OR NEW.request_sha256 IS NOT OLD.request_sha256
 OR NEW.evidence_json IS NOT OLD.evidence_json
 OR NEW.evidence_sha256 IS NOT OLD.evidence_sha256
 OR NEW.reviewed_by_email IS NOT OLD.reviewed_by_email
 OR NEW.reviewed_by_account_user_id IS NOT OLD.reviewed_by_account_user_id
 OR NEW.created_at IS NOT OLD.created_at
 OR NEW.version<>OLD.version+1
 OR (OLD.native_refund_transaction_id IS NOT NULL AND NEW.native_refund_transaction_id IS NOT OLD.native_refund_transaction_id)
 OR (OLD.provider_refund_id IS NOT NULL AND NEW.provider_refund_id IS NOT OLD.provider_refund_id)
 OR (OLD.credit_request_json IS NOT NULL AND (NEW.credit_request_json IS NOT OLD.credit_request_json OR NEW.credit_request_sha256 IS NOT OLD.credit_request_sha256))
 OR (OLD.credit_note_id IS NOT NULL AND NEW.credit_note_id IS NOT OLD.credit_note_id)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='reviewed' AND NEW.phase='native_claimed' OR OLD.phase='native_claimed' AND NEW.phase='provider_observed' OR OLD.phase='provider_observed' AND NEW.phase='accounting_verified')
 OR (NEW.phase='accounting_verified' AND OLD.phase<>'accounting_verified' AND NEW.provider_status<>'succeeded')
BEGIN SELECT RAISE(ABORT,'Refund intent identity or progression changed'); END;
CREATE TRIGGER merchandise_refund_operations_no_delete BEFORE DELETE ON merchandise_refund_operations
BEGIN SELECT RAISE(ABORT,'Refund intents and uncertain outcomes are retained'); END;
