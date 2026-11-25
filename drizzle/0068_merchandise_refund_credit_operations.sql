-- Separate credit review journal preserves existing refund receipt row shapes.
CREATE TABLE merchandise_refund_credit_operations (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo',
 company_id INTEGER NOT NULL DEFAULT 1,
 website_id INTEGER NOT NULL DEFAULT 1,
 mode TEXT NOT NULL DEFAULT 'test',
 refund_operation_id TEXT NOT NULL REFERENCES merchandise_refund_operations(id),
 order_id TEXT NOT NULL REFERENCES merchandise_orders(id),
 account_user_id TEXT NOT NULL,
 source_refund_version INTEGER NOT NULL,
 request_review_json TEXT NOT NULL,
 request_review_sha256 TEXT NOT NULL,
 source_json TEXT NOT NULL,
 source_sha256 TEXT NOT NULL,
 request_json TEXT NOT NULL,
 request_sha256 TEXT NOT NULL,
 requested_by_email TEXT NOT NULL,
 requested_by_account_user_id TEXT NOT NULL,
 updated_by_email TEXT NOT NULL,
 updated_by_account_user_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 phase TEXT NOT NULL,
 native_credit_id INTEGER,
 snapshot_json TEXT,
 snapshot_sha256 TEXT,
 approval_json TEXT,
 approval_sha256 TEXT,
 approved_by_email TEXT,
 approved_by_account_user_id TEXT,
 applied_result_json TEXT,
 applied_result_sha256 TEXT,
 lease_token TEXT,
 lease_until INTEGER,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(refund_operation_id),
 UNIQUE(organization_id,native_credit_id),
 CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'),
 CHECK(id LIKE 'merch_credit_%' AND length(id)=77),
 CHECK(account_user_id LIKE 'clerk:user_%' AND length(account_user_id)<=191),
 CHECK(source_refund_version>0 AND version>0),
 CHECK(json_valid(request_review_json) AND length(request_review_json)<=4096),
 CHECK(json_valid(source_json) AND length(source_json)<=262144),
 CHECK(json_valid(request_json) AND length(request_json)<=24000 AND json_extract(request_json,'$.requestSha256')=request_sha256),
 CHECK(requested_by_account_user_id LIKE 'clerk:user_%' AND updated_by_account_user_id LIKE 'clerk:user_%'),
 CHECK(length(requested_by_email) BETWEEN 3 AND 254 AND length(updated_by_email) BETWEEN 3 AND 254),
 CHECK(phase IN ('request_retained','draft_claimed','review_approved','applied')),
 CHECK(native_credit_id IS NULL OR native_credit_id>0),
 CHECK((phase='request_retained' AND native_credit_id IS NULL AND snapshot_json IS NULL AND approval_json IS NULL AND applied_result_json IS NULL) OR (phase='draft_claimed' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NULL AND applied_result_json IS NULL) OR (phase='review_approved' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NOT NULL AND applied_result_json IS NULL) OR (phase='applied' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NOT NULL AND applied_result_json IS NOT NULL)),
 CHECK((approval_json IS NULL AND approved_by_email IS NULL AND approved_by_account_user_id IS NULL) OR (approval_json IS NOT NULL AND approved_by_email IS NOT NULL AND length(approved_by_email) BETWEEN 3 AND 254 AND approved_by_account_user_id IS NOT NULL AND approved_by_account_user_id LIKE 'clerk:user_%')),
 CHECK((lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0)),
 CHECK(julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at),
 CHECK((snapshot_json IS NULL AND snapshot_sha256 IS NULL) OR (snapshot_json IS NOT NULL AND snapshot_sha256 IS NOT NULL AND json_valid(snapshot_json) AND length(snapshot_json)<=24000 AND length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK((approval_json IS NULL AND approval_sha256 IS NULL) OR (approval_json IS NOT NULL AND approval_sha256 IS NOT NULL AND json_valid(approval_json) AND length(approval_json)<=4096 AND length(approval_sha256)=64 AND approval_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK((applied_result_json IS NULL AND applied_result_sha256 IS NULL) OR (applied_result_json IS NOT NULL AND applied_result_sha256 IS NOT NULL AND json_valid(applied_result_json) AND length(applied_result_json)<=4096 AND length(applied_result_sha256)=64 AND applied_result_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK(length(request_review_sha256)=64 AND request_review_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*')
);
CREATE INDEX merchandise_refund_credit_operations_account ON merchandise_refund_credit_operations(organization_id,account_user_id,created_at);
CREATE TRIGGER merchandise_refund_credit_operations_initial BEFORE INSERT ON merchandise_refund_credit_operations
WHEN NEW.version<>1 OR NEW.phase<>'request_retained' OR NEW.lease_token IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM merchandise_refund_operations f JOIN merchandise_orders o ON o.id=f.order_id
 WHERE f.id=NEW.refund_operation_id AND f.organization_id=NEW.organization_id AND f.company_id=1 AND f.website_id=1 AND f.mode='test'
 AND f.order_id=NEW.order_id AND f.account_user_id=NEW.account_user_id AND f.version=NEW.source_refund_version
 AND f.phase='provider_observed' AND f.provider_status='succeeded' AND f.lease_token IS NULL
 AND o.organization_id=f.organization_id AND o.account_user_id=f.account_user_id AND o.company_id=1 AND o.website_id=1 AND o.mode='test'
 AND o.version=f.source_order_version AND o.status IN ('paid','partially_refunded')
 AND json_extract(NEW.request_json,'$.refund.requestSha256') IS f.request_sha256
 AND json_extract(NEW.request_json,'$.expected.refundTransactionId') IS f.native_refund_transaction_id
 AND json_extract(NEW.request_json,'$.expected.refundId') IS f.provider_refund_id)
BEGIN SELECT RAISE(ABORT,'Credit requires exact succeeded refund and retained paid source'); END;
CREATE TRIGGER merchandise_refund_credit_operations_immutable BEFORE UPDATE ON merchandise_refund_credit_operations
WHEN NEW.id IS NOT OLD.id
 OR NEW.organization_id IS NOT OLD.organization_id
 OR NEW.company_id IS NOT OLD.company_id
 OR NEW.website_id IS NOT OLD.website_id
 OR NEW.mode IS NOT OLD.mode
 OR NEW.refund_operation_id IS NOT OLD.refund_operation_id
 OR NEW.order_id IS NOT OLD.order_id
 OR NEW.account_user_id IS NOT OLD.account_user_id
 OR NEW.source_refund_version IS NOT OLD.source_refund_version
 OR NEW.request_review_json IS NOT OLD.request_review_json
 OR NEW.request_review_sha256 IS NOT OLD.request_review_sha256
 OR NEW.source_json IS NOT OLD.source_json
 OR NEW.source_sha256 IS NOT OLD.source_sha256
 OR NEW.request_json IS NOT OLD.request_json
 OR NEW.request_sha256 IS NOT OLD.request_sha256
 OR NEW.requested_by_email IS NOT OLD.requested_by_email
 OR NEW.requested_by_account_user_id IS NOT OLD.requested_by_account_user_id
 OR NEW.created_at IS NOT OLD.created_at
 OR NEW.version<>OLD.version+1 OR NEW.updated_at<OLD.updated_at
 OR (OLD.native_credit_id IS NOT NULL AND NEW.native_credit_id IS NOT OLD.native_credit_id)
 OR (OLD.snapshot_json IS NOT NULL AND NEW.snapshot_json IS NOT OLD.snapshot_json)
 OR (OLD.snapshot_sha256 IS NOT NULL AND NEW.snapshot_sha256 IS NOT OLD.snapshot_sha256)
 OR (OLD.approval_json IS NOT NULL AND NEW.approval_json IS NOT OLD.approval_json)
 OR (OLD.approval_sha256 IS NOT NULL AND NEW.approval_sha256 IS NOT OLD.approval_sha256)
 OR (OLD.approved_by_email IS NOT NULL AND NEW.approved_by_email IS NOT OLD.approved_by_email)
 OR (OLD.approved_by_account_user_id IS NOT NULL AND NEW.approved_by_account_user_id IS NOT OLD.approved_by_account_user_id)
 OR (OLD.applied_result_json IS NOT NULL AND NEW.applied_result_json IS NOT OLD.applied_result_json)
 OR (OLD.applied_result_sha256 IS NOT NULL AND NEW.applied_result_sha256 IS NOT OLD.applied_result_sha256)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='request_retained' AND NEW.phase='draft_claimed' OR OLD.phase='draft_claimed' AND NEW.phase='review_approved' OR OLD.phase='review_approved' AND NEW.phase='applied')
BEGIN SELECT RAISE(ABORT,'Credit request, review or native identity changed'); END;
CREATE TRIGGER merchandise_refund_credit_operations_no_delete BEFORE DELETE ON merchandise_refund_credit_operations
BEGIN SELECT RAISE(ABORT,'Credit requests and approvals are retained'); END;
