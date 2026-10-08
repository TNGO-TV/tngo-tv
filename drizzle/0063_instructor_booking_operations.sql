-- Durable scoped native booking operations. No native reservation, payment or notification is activated.
CREATE TABLE instructor_booking_operations (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT,
 company_id INTEGER NOT NULL DEFAULT 1, website_id INTEGER NOT NULL DEFAULT 1,
 account_user_id TEXT NOT NULL, instructor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 request_key TEXT NOT NULL, operation_kind TEXT NOT NULL, booking_id TEXT REFERENCES instructor_booking_records(id) ON DELETE RESTRICT,
 request_sha256 TEXT NOT NULL, request_json TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'prepared', claim_token TEXT,
 outcome_json TEXT, error_code TEXT, version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CONSTRAINT instructor_booking_operation_identity UNIQUE(account_user_id,request_key),
 CONSTRAINT instructor_booking_operation_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1),
 CONSTRAINT instructor_booking_operation_subject CHECK(account_user_id GLOB 'clerk:user_*' AND length(account_user_id)<=200),
 CONSTRAINT instructor_booking_operation_key CHECK(length(request_key) BETWEEN 16 AND 100),
 CONSTRAINT instructor_booking_operation_kind CHECK(operation_kind IN ('reserve','cancel') AND (operation_kind<>'cancel' OR booking_id IS NOT NULL)),
 CONSTRAINT instructor_booking_operation_hash CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(request_json)),
 CONSTRAINT instructor_booking_operation_state CHECK(status IN ('prepared','executing','outcome_unknown','confirmed','rejected')),
 CONSTRAINT instructor_booking_operation_claim CHECK((status='prepared' AND claim_token IS NULL) OR (status<>'prepared' AND claim_token IS NOT NULL AND length(claim_token)=36)),
 CONSTRAINT instructor_booking_operation_outcome CHECK((status='confirmed' AND outcome_json IS NOT NULL AND json_valid(outcome_json)) OR (status<>'confirmed' AND outcome_json IS NULL)),
 CONSTRAINT instructor_booking_operation_error CHECK(error_code IS NULL OR length(error_code) BETWEEN 3 AND 100),
 CONSTRAINT instructor_booking_operation_version CHECK(typeof(version)='integer' AND version>0),
 CONSTRAINT instructor_booking_operation_dates CHECK(julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at)
);
--> statement-breakpoint
CREATE INDEX instructor_booking_operation_account ON instructor_booking_operations(account_user_id,created_at);
--> statement-breakpoint
CREATE TRIGGER instructor_booking_operation_initial BEFORE INSERT ON instructor_booking_operations
WHEN NEW.version<>1 OR NEW.status<>'prepared' OR (NEW.operation_kind='reserve' AND NOT EXISTS(
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.instructor_channel_id AND c.organization_id='org_tngo' AND c.channel_type='instructor'
 AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
)) OR (NEW.operation_kind='cancel' AND NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id
 AND b.customer_account_user_id=NEW.account_user_id AND b.instructor_channel_id=NEW.instructor_channel_id AND b.status IN ('request','booked','cancelled')))
BEGIN SELECT RAISE(ABORT,'Booking operation requires current scoped instructor and customer'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_operation_immutable BEFORE UPDATE ON instructor_booking_operations
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id
 OR NEW.account_user_id<>OLD.account_user_id OR NEW.instructor_channel_id<>OLD.instructor_channel_id OR NEW.request_key<>OLD.request_key
 OR NEW.operation_kind<>OLD.operation_kind OR NEW.booking_id IS NOT OLD.booking_id OR NEW.request_sha256<>OLD.request_sha256
 OR NEW.request_json<>OLD.request_json OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 OR NEW.updated_at<OLD.updated_at OR OLD.status IN ('confirmed','rejected')
 OR (OLD.claim_token IS NOT NULL AND NEW.claim_token IS NOT OLD.claim_token)
 OR NOT ((OLD.status='prepared' AND NEW.status='executing') OR (OLD.status IN ('executing','outcome_unknown') AND NEW.status IN ('outcome_unknown','confirmed','rejected')))
BEGIN SELECT RAISE(ABORT,'Booking operation identity and terminal receipts are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_operation_no_delete BEFORE DELETE ON instructor_booking_operations
BEGIN SELECT RAISE(ABORT,'Booking operations are retained'); END;
