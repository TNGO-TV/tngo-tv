-- Fixed-scope Creator recurring commerce. No live payment activation.
CREATE TABLE creator_subscriptions (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT DEFAULT 'org_tngo',
 company_id INTEGER NOT NULL DEFAULT 1,
 website_id INTEGER NOT NULL DEFAULT 1,
 channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 account_user_id TEXT NOT NULL,
 user_email TEXT NOT NULL,
 provider TEXT NOT NULL DEFAULT 'stripe',
 mode TEXT NOT NULL DEFAULT 'test',
 plan_id TEXT NOT NULL DEFAULT 'creator-usd100-monthly-v1',
 price_minor INTEGER NOT NULL DEFAULT 10000,
 currency TEXT NOT NULL DEFAULT 'USD',
 interval TEXT NOT NULL DEFAULT 'month',
 accepted_terms_at TEXT NOT NULL,
 create_idempotency_key TEXT NOT NULL,
 create_request_sha256 TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'creating',
 stripe_checkout_session_id TEXT,
 checkout_url TEXT,
 stripe_subscription_id TEXT,
 stripe_customer_id TEXT,
 latest_invoice_id TEXT,
 current_period_start INTEGER,
 current_period_end INTEGER,
 cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
 last_event_created INTEGER NOT NULL DEFAULT 0,
 version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CONSTRAINT creator_subscription_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1),
 CONSTRAINT creator_subscription_terms CHECK(provider='stripe' AND mode='test' AND plan_id='creator-usd100-monthly-v1' AND price_minor=10000 AND currency='USD' AND interval='month'),
 CONSTRAINT creator_subscription_identity CHECK(account_user_id GLOB 'clerk:user_*' AND length(account_user_id)<=200 AND user_email=lower(trim(user_email)) AND instr(user_email,'@')>1),
 CONSTRAINT creator_subscription_hash CHECK(length(create_request_sha256)=64 AND create_request_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT creator_subscription_status CHECK(status IN ('creating','checkout_open','checkout_expired','incomplete','active','past_due','unpaid','canceled','incomplete_expired','paused')),
 CONSTRAINT creator_subscription_period CHECK((current_period_start IS NULL AND current_period_end IS NULL) OR (typeof(current_period_start)='integer' AND typeof(current_period_end)='integer' AND current_period_start>0 AND current_period_end>current_period_start)),
 CONSTRAINT creator_subscription_revision CHECK(version>=1 AND typeof(version)='integer' AND cancel_at_period_end IN (0,1) AND last_event_created>=0),
 CONSTRAINT creator_subscription_provider_binding CHECK((stripe_subscription_id IS NULL AND stripe_customer_id IS NULL) OR (stripe_subscription_id GLOB 'sub_*' AND stripe_customer_id GLOB 'cus_*' AND stripe_checkout_session_id IS NOT NULL)),
 CONSTRAINT creator_subscription_checkout CHECK(checkout_url IS NULL OR (stripe_checkout_session_id GLOB 'cs_test_*' AND checkout_url LIKE 'https://checkout.stripe.com/%'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX creator_subscription_request_unique ON creator_subscriptions(organization_id,account_user_id,create_idempotency_key);
--> statement-breakpoint
CREATE UNIQUE INDEX creator_subscription_active_account ON creator_subscriptions(organization_id,account_user_id) WHERE status NOT IN ('canceled','incomplete_expired','checkout_expired');
--> statement-breakpoint
CREATE UNIQUE INDEX creator_subscription_stripe_unique ON creator_subscriptions(stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX creator_subscription_session_unique ON creator_subscriptions(stripe_checkout_session_id) WHERE stripe_checkout_session_id IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER creator_subscription_initial_scope BEFORE INSERT ON creator_subscriptions
WHEN NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
 JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.channel_id AND c.organization_id='org_tngo' AND c.channel_type='creator'
 AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
 AND m.account_user_id=NEW.account_user_id AND m.user_email=NEW.user_email AND m.status='active' AND m.role IN ('brand_admin','brand_editor')
) OR NEW.status<>'creating' OR NEW.version<>1
BEGIN SELECT RAISE(ABORT,'Creator subscription requires a verified active Creator contributor'); END;
--> statement-breakpoint
CREATE TRIGGER creator_subscription_immutable_scope BEFORE UPDATE ON creator_subscriptions
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id
 OR NEW.channel_id<>OLD.channel_id OR NEW.account_user_id<>OLD.account_user_id OR NEW.user_email<>OLD.user_email
 OR NEW.provider<>OLD.provider OR NEW.mode<>OLD.mode OR NEW.plan_id<>OLD.plan_id OR NEW.price_minor<>OLD.price_minor
 OR NEW.currency<>OLD.currency OR NEW.interval<>OLD.interval OR NEW.accepted_terms_at<>OLD.accepted_terms_at
 OR NEW.create_idempotency_key<>OLD.create_idempotency_key OR NEW.create_request_sha256<>OLD.create_request_sha256
 OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR NEW.last_event_created<OLD.last_event_created
 OR (OLD.stripe_checkout_session_id IS NOT NULL AND NEW.stripe_checkout_session_id IS NOT OLD.stripe_checkout_session_id)
 OR (OLD.stripe_subscription_id IS NOT NULL AND NEW.stripe_subscription_id IS NOT OLD.stripe_subscription_id)
 OR (OLD.stripe_customer_id IS NOT NULL AND NEW.stripe_customer_id IS NOT OLD.stripe_customer_id)
 OR (OLD.status IN ('canceled','incomplete_expired','checkout_expired') AND NEW.status<>OLD.status)
 OR (OLD.current_period_end IS NOT NULL AND (NEW.current_period_end IS NULL OR NEW.current_period_end<OLD.current_period_end))
 OR (OLD.cancel_at_period_end=1 AND NEW.cancel_at_period_end=0 AND NEW.status<>'canceled')
BEGIN SELECT RAISE(ABORT,'Creator subscription evidence cannot change identity or regress'); END;
--> statement-breakpoint
CREATE TRIGGER creator_subscription_no_delete BEFORE DELETE ON creator_subscriptions
BEGIN SELECT RAISE(ABORT,'Creator subscription evidence is retained'); END;
--> statement-breakpoint
CREATE TABLE creator_subscription_invoices (
 id TEXT PRIMARY KEY NOT NULL,
 subscription_id TEXT NOT NULL REFERENCES creator_subscriptions(id) ON DELETE RESTRICT,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo',
 company_id INTEGER NOT NULL DEFAULT 1,
 website_id INTEGER NOT NULL DEFAULT 1,
 mode TEXT NOT NULL DEFAULT 'test',
 currency TEXT NOT NULL DEFAULT 'USD',
 total_minor INTEGER NOT NULL DEFAULT 10000,
 paid_minor INTEGER NOT NULL DEFAULT 0,
 refunded_minor INTEGER NOT NULL DEFAULT 0,
 disputed INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL,
 period_start INTEGER NOT NULL,
 period_end INTEGER NOT NULL,
 stripe_payment_intent_id TEXT,
 stripe_charge_id TEXT,
 source_sha256 TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CONSTRAINT creator_invoice_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'),
 CONSTRAINT creator_invoice_money CHECK(currency='USD' AND total_minor=10000 AND paid_minor IN (0,10000) AND typeof(refunded_minor)='integer' AND refunded_minor BETWEEN 0 AND paid_minor AND disputed IN (0,1)),
 CONSTRAINT creator_invoice_status CHECK(status IN ('draft','open','paid','void','uncollectible') AND (status<>'paid' OR (paid_minor=10000 AND stripe_payment_intent_id IS NOT NULL AND stripe_charge_id IS NOT NULL))),
 CONSTRAINT creator_invoice_period CHECK(typeof(period_start)='integer' AND typeof(period_end)='integer' AND period_start>0 AND period_end>period_start),
 CONSTRAINT creator_invoice_hash CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT creator_invoice_version CHECK(typeof(version)='integer' AND version>=1)
);
--> statement-breakpoint
CREATE INDEX creator_invoice_subscription_idx ON creator_subscription_invoices(subscription_id,period_end);
--> statement-breakpoint
CREATE UNIQUE INDEX creator_invoice_payment_unique ON creator_subscription_invoices(stripe_payment_intent_id) WHERE stripe_payment_intent_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX creator_invoice_charge_unique ON creator_subscription_invoices(stripe_charge_id) WHERE stripe_charge_id IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER creator_invoice_immutable_scope BEFORE UPDATE ON creator_subscription_invoices
WHEN NEW.id<>OLD.id OR NEW.subscription_id<>OLD.subscription_id OR NEW.organization_id<>OLD.organization_id
 OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id OR NEW.mode<>OLD.mode OR NEW.currency<>OLD.currency
 OR NEW.total_minor<>OLD.total_minor OR NEW.period_start<>OLD.period_start OR NEW.period_end<>OLD.period_end
 OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR NEW.paid_minor<OLD.paid_minor
 OR NEW.refunded_minor<OLD.refunded_minor OR NEW.disputed<OLD.disputed
 OR (OLD.status='paid' AND NEW.status<>'paid')
 OR (OLD.stripe_payment_intent_id IS NOT NULL AND NEW.stripe_payment_intent_id IS NOT OLD.stripe_payment_intent_id)
 OR (OLD.stripe_charge_id IS NOT NULL AND NEW.stripe_charge_id IS NOT OLD.stripe_charge_id)
BEGIN SELECT RAISE(ABORT,'Creator invoice evidence cannot change identity or regress'); END;
--> statement-breakpoint
CREATE TRIGGER creator_invoice_no_delete BEFORE DELETE ON creator_subscription_invoices
BEGIN SELECT RAISE(ABORT,'Creator invoice evidence is retained'); END;
--> statement-breakpoint
CREATE TABLE creator_subscription_events (
 event_id TEXT PRIMARY KEY NOT NULL,
 subscription_id TEXT NOT NULL REFERENCES creator_subscriptions(id) ON DELETE RESTRICT,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 event_type TEXT NOT NULL,
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^a-f0-9]*'),
 observed_sha256 TEXT NOT NULL CHECK(length(observed_sha256)=64 AND observed_sha256 NOT GLOB '*[^a-f0-9]*'),
 outcome TEXT NOT NULL CHECK(outcome IN ('applied','observed')),
 provider_created INTEGER NOT NULL CHECK(provider_created>=0),
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX creator_subscription_events_idx ON creator_subscription_events(subscription_id,created_at);
--> statement-breakpoint
CREATE TRIGGER creator_events_no_update BEFORE UPDATE ON creator_subscription_events
BEGIN SELECT RAISE(ABORT,'Creator events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER creator_events_no_delete BEFORE DELETE ON creator_subscription_events
BEGIN SELECT RAISE(ABORT,'Creator events are retained'); END;
--> statement-breakpoint
CREATE TABLE creator_subscription_commands (
 id TEXT PRIMARY KEY NOT NULL,
 subscription_id TEXT NOT NULL UNIQUE REFERENCES creator_subscriptions(id) ON DELETE RESTRICT,
 account_user_id TEXT NOT NULL,
 action TEXT NOT NULL DEFAULT 'cancel_at_period_end' CHECK(action='cancel_at_period_end'),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed')),
 created_at TEXT NOT NULL,
 confirmed_at TEXT
);
--> statement-breakpoint
CREATE TRIGGER creator_command_scope BEFORE INSERT ON creator_subscription_commands
WHEN NOT EXISTS(SELECT 1 FROM creator_subscriptions s WHERE s.id=NEW.subscription_id AND s.account_user_id=NEW.account_user_id AND s.organization_id='org_tngo')
BEGIN SELECT RAISE(ABORT,'Creator cancellation requires the owning subject'); END;
--> statement-breakpoint
CREATE TRIGGER creator_command_immutable BEFORE UPDATE ON creator_subscription_commands
WHEN NEW.id<>OLD.id OR NEW.subscription_id<>OLD.subscription_id OR NEW.account_user_id<>OLD.account_user_id
 OR NEW.action<>OLD.action OR NEW.created_at<>OLD.created_at OR OLD.status='confirmed' OR NEW.status<>'confirmed' OR NEW.confirmed_at IS NULL
BEGIN SELECT RAISE(ABORT,'Creator cancellation evidence cannot change identity or regress'); END;
--> statement-breakpoint
CREATE TRIGGER creator_command_no_delete BEFORE DELETE ON creator_subscription_commands
BEGIN SELECT RAISE(ABORT,'Creator cancellation evidence is retained'); END;
