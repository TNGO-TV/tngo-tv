-- Exact native booking payment linkage. Existing booking/usage evidence and unpriced tariffs are preserved.
CREATE TABLE instructor_booking_payment_contracts (
 id TEXT PRIMARY KEY NOT NULL,
 booking_id TEXT NOT NULL UNIQUE REFERENCES instructor_booking_records(id) ON DELETE RESTRICT,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT,
 company_id INTEGER NOT NULL DEFAULT 1, website_id INTEGER NOT NULL DEFAULT 1, mode TEXT NOT NULL DEFAULT 'test',
 customer_account_user_id TEXT NOT NULL,
 instructor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 native_event_id INTEGER NOT NULL UNIQUE, native_booking_id INTEGER NOT NULL UNIQUE,
 native_order_id INTEGER NOT NULL UNIQUE, native_order_line_id INTEGER NOT NULL UNIQUE, native_invoice_id INTEGER NOT NULL UNIQUE,
 mapping_json TEXT NOT NULL, mapping_sha256 TEXT NOT NULL, gross_minor INTEGER NOT NULL, currency TEXT NOT NULL,
 created_at TEXT NOT NULL,
 CONSTRAINT booking_payment_contract_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'),
 CONSTRAINT booking_payment_contract_ids CHECK(native_event_id>0 AND native_booking_id>0 AND native_order_id>0 AND native_order_line_id>0 AND native_invoice_id>0),
 CONSTRAINT booking_payment_contract_money CHECK(typeof(gross_minor)='integer' AND gross_minor>0 AND gross_minor<=9007199254740991 AND length(currency)=3 AND currency=upper(currency)),
 CONSTRAINT booking_payment_contract_hash CHECK(length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(mapping_json))
);
--> statement-breakpoint
CREATE TRIGGER booking_payment_contract_guard BEFORE INSERT ON instructor_booking_payment_contracts
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id AND b.organization_id=NEW.organization_id
 AND b.company_id=NEW.company_id AND b.website_id=NEW.website_id AND b.customer_account_user_id=NEW.customer_account_user_id
 AND b.instructor_channel_id=NEW.instructor_channel_id AND b.native_event_id=NEW.native_event_id AND b.payment_status='unverified')
BEGIN SELECT RAISE(ABORT,'Payment identity must match the verified native booking'); END;
--> statement-breakpoint
CREATE TRIGGER booking_payment_contract_no_update BEFORE UPDATE ON instructor_booking_payment_contracts
BEGIN SELECT RAISE(ABORT,'Booking payment identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER booking_payment_contract_no_delete BEFORE DELETE ON instructor_booking_payment_contracts
BEGIN SELECT RAISE(ABORT,'Booking payment evidence is retained'); END;
--> statement-breakpoint
CREATE TABLE instructor_booking_payment_observations (
 id TEXT PRIMARY KEY NOT NULL, contract_id TEXT NOT NULL REFERENCES instructor_booking_payment_contracts(id) ON DELETE RESTRICT,
 sequence INTEGER NOT NULL, booking_version INTEGER NOT NULL, booking_source_sha256 TEXT NOT NULL,
 native_source_sha256 TEXT NOT NULL, source_updated_at TEXT NOT NULL, observed_at TEXT NOT NULL,
 gross_minor INTEGER NOT NULL, paid_minor INTEGER NOT NULL, refunded_minor INTEGER NOT NULL, disputed INTEGER NOT NULL,
 payment_state TEXT NOT NULL, observation_json TEXT NOT NULL, allocation_json TEXT NOT NULL,
 CONSTRAINT booking_payment_sequence_unique UNIQUE(contract_id,sequence),
 CONSTRAINT booking_payment_observation_hash CHECK(length(booking_source_sha256)=64 AND booking_source_sha256 NOT GLOB '*[^a-f0-9]*'
  AND length(native_source_sha256)=64 AND native_source_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT booking_payment_observation_money CHECK(typeof(gross_minor)='integer' AND gross_minor>0 AND gross_minor<=9007199254740991 AND paid_minor IN (0,gross_minor) AND refunded_minor BETWEEN 0 AND paid_minor AND disputed IN (0,1)),
 CONSTRAINT booking_payment_observation_state CHECK(payment_state IN ('pending','paid','partially_refunded','refunded','disputed') AND sequence>0 AND booking_version>0),
 CONSTRAINT booking_payment_observation_json CHECK(json_valid(observation_json) AND json_valid(allocation_json))
);
--> statement-breakpoint
CREATE TRIGGER booking_payment_observation_guard BEFORE INSERT ON instructor_booking_payment_observations
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_payment_contracts c JOIN instructor_booking_records b ON b.id=c.booking_id
 WHERE c.id=NEW.contract_id AND c.gross_minor=NEW.gross_minor AND b.version=NEW.booking_version AND b.source_sha256=NEW.booking_source_sha256)
 OR NEW.sequence<>(SELECT coalesce(max(sequence),0)+1 FROM instructor_booking_payment_observations WHERE contract_id=NEW.contract_id)
 OR EXISTS(SELECT 1 FROM instructor_booking_payment_observations WHERE contract_id=NEW.contract_id AND
  (paid_minor>NEW.paid_minor OR refunded_minor>NEW.refunded_minor OR source_updated_at>NEW.source_updated_at))
BEGIN SELECT RAISE(ABORT,'Payment observation must retain current booking identity and nonregressing money'); END;
--> statement-breakpoint
CREATE TRIGGER booking_payment_observation_no_update BEFORE UPDATE ON instructor_booking_payment_observations
BEGIN SELECT RAISE(ABORT,'Booking payment observations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER booking_payment_observation_no_delete BEFORE DELETE ON instructor_booking_payment_observations
BEGIN SELECT RAISE(ABORT,'Booking payment observations are retained'); END;
