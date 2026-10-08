-- Native Odoo booking observations and unpriced measured data. No remote reservation or charge.
CREATE TABLE instructor_booking_records (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT,
 company_id INTEGER NOT NULL DEFAULT 1, website_id INTEGER NOT NULL DEFAULT 1,
 native_event_id INTEGER NOT NULL, native_type_id INTEGER NOT NULL, native_partner_id INTEGER NOT NULL,
 customer_account_user_id TEXT NOT NULL, instructor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 mapping_revision INTEGER NOT NULL, schedule_based_on TEXT NOT NULL, assignment_id INTEGER NOT NULL,
 status TEXT NOT NULL, was_confirmed INTEGER NOT NULL DEFAULT 0, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
 source_updated_at TEXT NOT NULL, source_sha256 TEXT NOT NULL, observed_at TEXT NOT NULL,
 payment_status TEXT NOT NULL, source_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 CONSTRAINT instructor_booking_native_event_unique UNIQUE(native_event_id),
 CONSTRAINT instructor_booking_confirmation CHECK(was_confirmed IN (0,1)),
 CONSTRAINT instructor_booking_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1),
 CONSTRAINT instructor_booking_ids CHECK(native_event_id>0 AND native_type_id>0 AND native_partner_id>0 AND assignment_id>0 AND mapping_revision>0),
 CONSTRAINT instructor_booking_customer CHECK(customer_account_user_id GLOB 'clerk:user_*' AND length(customer_account_user_id)<=200),
 CONSTRAINT instructor_booking_status CHECK(status IN ('request','booked','attended','no_show','cancelled')),
 CONSTRAINT instructor_booking_assignment CHECK(schedule_based_on IN ('users','resources')),
 CONSTRAINT instructor_booking_period CHECK(starts_at<ends_at AND julianday(starts_at) IS NOT NULL AND julianday(ends_at) IS NOT NULL),
 CONSTRAINT instructor_booking_source CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(source_json) AND version>0),
 CONSTRAINT instructor_booking_payment CHECK(payment_status IN ('not_required','unverified'))
);
--> statement-breakpoint
CREATE INDEX instructor_booking_customer_index ON instructor_booking_records(customer_account_user_id,starts_at);
--> statement-breakpoint
CREATE INDEX instructor_booking_channel_index ON instructor_booking_records(instructor_channel_id,starts_at);
--> statement-breakpoint
CREATE TRIGGER instructor_booking_initial_scope BEFORE INSERT ON instructor_booking_records
WHEN NEW.version<>1 OR NOT EXISTS(
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.instructor_channel_id AND c.organization_id='org_tngo' AND c.channel_type='instructor'
 AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
)
BEGIN SELECT RAISE(ABORT,'Native booking requires a verified instructor workspace'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_immutable_scope BEFORE UPDATE ON instructor_booking_records
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id
 OR NEW.native_event_id<>OLD.native_event_id OR NEW.native_type_id<>OLD.native_type_id OR NEW.native_partner_id<>OLD.native_partner_id
 OR NEW.customer_account_user_id<>OLD.customer_account_user_id OR NEW.instructor_channel_id<>OLD.instructor_channel_id
 OR NEW.schedule_based_on<>OLD.schedule_based_on OR NEW.assignment_id<>OLD.assignment_id OR NEW.mapping_revision<>OLD.mapping_revision
 OR NEW.starts_at<>OLD.starts_at OR NEW.ends_at<>OLD.ends_at OR NEW.version<>OLD.version+1 OR NEW.source_updated_at<OLD.source_updated_at
 OR NEW.was_confirmed<OLD.was_confirmed
 OR (OLD.status='cancelled' AND NEW.status<>'cancelled')
BEGIN SELECT RAISE(ABORT,'Native booking evidence cannot change ownership, period or regress'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_no_delete BEFORE DELETE ON instructor_booking_records
BEGIN SELECT RAISE(ABORT,'Native booking evidence is retained'); END;
--> statement-breakpoint
CREATE TABLE instructor_booking_cancellations (
 booking_id TEXT PRIMARY KEY NOT NULL REFERENCES instructor_booking_records(id) ON DELETE RESTRICT,
 account_user_id TEXT NOT NULL, requested_at TEXT NOT NULL, request_sha256 TEXT NOT NULL,
 CONSTRAINT instructor_booking_cancel_hash CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*')
);
--> statement-breakpoint
CREATE TRIGGER instructor_booking_cancellation_scope BEFORE INSERT ON instructor_booking_cancellations
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id
 AND b.customer_account_user_id=NEW.account_user_id AND b.status IN ('request','booked'))
BEGIN SELECT RAISE(ABORT,'Cancellation belongs to the booking customer'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_cancel_no_update BEFORE UPDATE ON instructor_booking_cancellations
BEGIN SELECT RAISE(ABORT,'Cancellation requests are retained'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_cancel_no_delete BEFORE DELETE ON instructor_booking_cancellations
BEGIN SELECT RAISE(ABORT,'Cancellation requests are retained'); END;
--> statement-breakpoint
CREATE TABLE instructor_booking_usage (
 id TEXT PRIMARY KEY NOT NULL,
 booking_id TEXT NOT NULL REFERENCES instructor_booking_records(id) ON DELETE RESTRICT,
 provider TEXT NOT NULL, measurement_id TEXT NOT NULL, source_version INTEGER NOT NULL,
 quantity_bytes INTEGER NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL,
 observed_at TEXT NOT NULL, source_sha256 TEXT NOT NULL,
 tariff_id TEXT, amount_minor INTEGER, pricing_status TEXT NOT NULL DEFAULT 'unpriced',
 CONSTRAINT instructor_booking_usage_identity UNIQUE(provider,measurement_id,source_version),
 CONSTRAINT instructor_booking_usage_provider CHECK(provider IN ('cloudflare_stream','cloudflare_r2','mux')),
 CONSTRAINT instructor_booking_usage_quantity CHECK(typeof(quantity_bytes)='integer' AND quantity_bytes>=0 AND quantity_bytes<=9007199254740991 AND source_version>0 AND typeof(source_version)='integer'),
 CONSTRAINT instructor_booking_usage_period CHECK(period_start<period_end AND julianday(period_start) IS NOT NULL AND julianday(period_end) IS NOT NULL AND period_end<=observed_at),
 CONSTRAINT instructor_booking_usage_source CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT instructor_booking_usage_unpriced CHECK(tariff_id IS NULL AND amount_minor IS NULL AND pricing_status='unpriced')
);
--> statement-breakpoint
CREATE TRIGGER instructor_booking_usage_scope BEFORE INSERT ON instructor_booking_usage
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id
 AND b.was_confirmed=1 AND b.status IN ('booked','attended','no_show','cancelled') AND NEW.period_start>=b.starts_at AND NEW.period_end<=b.ends_at)
 OR EXISTS(SELECT 1 FROM instructor_booking_usage u WHERE u.provider=NEW.provider AND u.measurement_id=NEW.measurement_id
 AND (u.booking_id<>NEW.booking_id OR u.period_start<>NEW.period_start OR u.period_end<>NEW.period_end OR u.source_version>=NEW.source_version))
BEGIN SELECT RAISE(ABORT,'Usage must retain its booking, measurement period and increasing revision'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_usage_no_update BEFORE UPDATE ON instructor_booking_usage
BEGIN SELECT RAISE(ABORT,'Booking usage corrections use a new source revision'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_usage_no_delete BEFORE DELETE ON instructor_booking_usage
BEGIN SELECT RAISE(ABORT,'Booking usage evidence is retained'); END;
