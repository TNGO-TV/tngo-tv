SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [creator_subscriptions]) THEN '{}' ELSE 'nonempty creator_subscriptions' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [instructor_booking_records]) THEN '{}' ELSE 'nonempty instructor_booking_records' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [merchandise_carts]) THEN '{}' ELSE 'nonempty merchandise_carts' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [merchandise_orders]) THEN '{}' ELSE 'nonempty merchandise_orders' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [merchandise_shipping]) THEN '{}' ELSE 'nonempty merchandise_shipping' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [advertising_accounting_contracts]) THEN '{}' ELSE 'nonempty advertising_accounting_contracts' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [instructor_booking_operations]) THEN '{}' ELSE 'nonempty instructor_booking_operations' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [instructor_booking_mappings]) THEN '{}' ELSE 'nonempty instructor_booking_mappings' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [merchandise_payment_operations]) THEN '{}' ELSE 'nonempty merchandise_payment_operations' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [merchandise_refund_operations]) THEN '{}' ELSE 'nonempty merchandise_refund_operations' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [merchandise_refund_credit_operations]) THEN '{}' ELSE 'nonempty merchandise_refund_credit_operations' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [sponsor_billing_orders]) THEN '{}' ELSE 'nonempty sponsor_billing_orders' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [billing_availability]) THEN '{}' ELSE 'nonempty billing_availability' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [billing_orders]) THEN '{}' ELSE 'nonempty billing_orders' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [billing_connect_accounts]) THEN '{}' ELSE 'nonempty billing_connect_accounts' END);
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM [brand_channel_follows]) THEN '{}' ELSE 'nonempty brand_channel_follows' END);
--> statement-breakpoint
DROP TRIGGER [creator_subscription_no_delete];
--> statement-breakpoint
DROP TRIGGER [creator_command_scope];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_initial_scope];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_immutable_scope];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_no_delete];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_cancellation_scope];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_usage_scope];
--> statement-breakpoint
DROP TRIGGER [merchandise_shipping_insert_scope];
--> statement-breakpoint
DROP TRIGGER [advertising_contract_no_update];
--> statement-breakpoint
DROP TRIGGER [advertising_contract_no_delete];
--> statement-breakpoint
DROP TRIGGER [advertising_observation_guard];
--> statement-breakpoint
DROP TRIGGER [booking_payment_contract_guard];
--> statement-breakpoint
DROP TRIGGER [booking_payment_observation_guard];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_operation_initial];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_operation_immutable];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_operation_no_delete];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_mapping_initial];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_mapping_immutable];
--> statement-breakpoint
DROP TRIGGER [instructor_booking_mapping_no_delete];
--> statement-breakpoint
DROP TRIGGER [merchandise_payment_operations_no_delete];
--> statement-breakpoint
DROP TRIGGER [merchandise_refund_operations_initial];
--> statement-breakpoint
DROP TRIGGER [merchandise_refund_operations_no_delete];
--> statement-breakpoint
DROP TRIGGER [merchandise_refund_credit_operations_initial];
--> statement-breakpoint
DROP TRIGGER [merchandise_refund_credit_operations_no_delete];
--> statement-breakpoint
DROP TRIGGER [channel_public_profiles_version_update];
--> statement-breakpoint
DROP TRIGGER [channel_studio_workspaces_transition_guard];
--> statement-breakpoint
DROP TRIGGER [channel_studio_workspaces_tenant_update];
--> statement-breakpoint
DROP TRIGGER [channel_artwork_assets_tenant_update];
--> statement-breakpoint
DROP TRIGGER [channel_artwork_approved_versions_no_update];
--> statement-breakpoint
DROP TRIGGER [channel_artwork_revocations_no_update];
--> statement-breakpoint
DROP TRIGGER [channel_relationship_disclosures_no_update];
--> statement-breakpoint
DROP TRIGGER [creator_submissions_identity_immutable];
--> statement-breakpoint
DROP TRIGGER [creator_submission_revisions_no_update];
--> statement-breakpoint
DROP TRIGGER [creator_submission_events_no_update];
--> statement-breakpoint
DROP TRIGGER [creator_media_publications_identity_update];
--> statement-breakpoint
DROP TRIGGER [creator_subscription_immutable_scope];
--> statement-breakpoint
DROP TRIGGER [creator_command_immutable];
--> statement-breakpoint
DROP TRIGGER [merchandise_shipping_update_scope];
--> statement-breakpoint
DROP TRIGGER [merchandise_payment_operations_immutable];
--> statement-breakpoint
DROP TRIGGER [merchandise_refund_operations_immutable];
--> statement-breakpoint
DROP TRIGGER [merchandise_refund_credit_operations_immutable];
--> statement-breakpoint
DROP TRIGGER [creator_subscription_initial_scope];
--> statement-breakpoint
DROP TRIGGER [channel_invitations_transition_guard];
--> statement-breakpoint
DROP TRIGGER [channel_invitations_tenant_update];
--> statement-breakpoint
DROP TRIGGER [invitation_channel_accept_guard];
--> statement-breakpoint
DROP TRIGGER [channel_memberships_transition_guard];
--> statement-breakpoint
DROP TRIGGER [channel_memberships_active_brand_update];
--> statement-breakpoint
DROP TRIGGER [billing_availability_overlap];
--> statement-breakpoint
DROP TRIGGER [billing_order_terms_immutable];
--> statement-breakpoint
DROP TRIGGER [billing_slot_terms_immutable];
--> statement-breakpoint
DROP TRIGGER [channel_memberships_tenant_update];
--> statement-breakpoint
DROP TRIGGER [channel_audit_events_no_update];
--> statement-breakpoint
DROP TABLE [brand_channel_follows];
--> statement-breakpoint
DROP TABLE [billing_connect_accounts];
--> statement-breakpoint
DROP TABLE [billing_orders];
--> statement-breakpoint
DROP TABLE [billing_availability];
--> statement-breakpoint
DROP TABLE [sponsor_billing_orders];
--> statement-breakpoint
DROP TABLE [merchandise_refund_credit_operations];
--> statement-breakpoint
DROP TABLE [merchandise_refund_operations];
--> statement-breakpoint
DROP TABLE [merchandise_payment_operations];
--> statement-breakpoint
DROP TABLE [instructor_booking_mappings];
--> statement-breakpoint
DROP TABLE [instructor_booking_operations];
--> statement-breakpoint
DROP TABLE [advertising_accounting_contracts];
--> statement-breakpoint
DROP TABLE [merchandise_shipping];
--> statement-breakpoint
DROP TABLE [merchandise_orders];
--> statement-breakpoint
DROP TABLE [merchandise_carts];
--> statement-breakpoint
DROP TABLE [instructor_booking_records];
--> statement-breakpoint
DROP TABLE [creator_subscriptions];
--> statement-breakpoint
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
 CONSTRAINT creator_subscription_identity CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(account_user_id)<=200 AND user_email=lower(trim(user_email)) AND instr(user_email,'@')>1),
 CONSTRAINT creator_subscription_hash CHECK(length(create_request_sha256)=64 AND create_request_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT creator_subscription_status CHECK(status IN ('creating','checkout_open','checkout_expired','incomplete','active','past_due','unpaid','canceled','incomplete_expired','paused')),
 CONSTRAINT creator_subscription_period CHECK((current_period_start IS NULL AND current_period_end IS NULL) OR (typeof(current_period_start)='integer' AND typeof(current_period_end)='integer' AND current_period_start>0 AND current_period_end>current_period_start)),
 CONSTRAINT creator_subscription_revision CHECK(version>=1 AND typeof(version)='integer' AND cancel_at_period_end IN (0,1) AND last_event_created>=0),
 CONSTRAINT creator_subscription_provider_binding CHECK((stripe_subscription_id IS NULL AND stripe_customer_id IS NULL) OR (stripe_subscription_id GLOB 'sub_*' AND stripe_customer_id GLOB 'cus_*' AND stripe_checkout_session_id IS NOT NULL)),
 CONSTRAINT creator_subscription_checkout CHECK(checkout_url IS NULL OR (stripe_checkout_session_id GLOB 'cs_test_*' AND checkout_url LIKE 'https://checkout.stripe.com/%'))
);
--> statement-breakpoint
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
 CONSTRAINT instructor_booking_customer CHECK((customer_account_user_id GLOB 'trigger:*' AND length(customer_account_user_id) BETWEEN 9 AND 188 AND substr(customer_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(customer_account_user_id)<=200),
 CONSTRAINT instructor_booking_status CHECK(status IN ('request','booked','attended','no_show','cancelled')),
 CONSTRAINT instructor_booking_assignment CHECK(schedule_based_on IN ('users','resources')),
 CONSTRAINT instructor_booking_period CHECK(starts_at<ends_at AND julianday(starts_at) IS NOT NULL AND julianday(ends_at) IS NOT NULL),
 CONSTRAINT instructor_booking_source CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(source_json) AND version>0),
 CONSTRAINT instructor_booking_payment CHECK(payment_status IN ('not_required','unverified'))
);
--> statement-breakpoint
CREATE TABLE merchandise_carts (
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 account_user_id TEXT NOT NULL CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
 version INTEGER NOT NULL CHECK(version>0),
 lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(organization_id,account_user_id)
);
--> statement-breakpoint
CREATE TABLE merchandise_orders (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 company_id INTEGER NOT NULL DEFAULT 1 CHECK(company_id=1),
 website_id INTEGER NOT NULL DEFAULT 1 CHECK(website_id=1),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 account_user_id TEXT NOT NULL CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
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
--> statement-breakpoint
CREATE TABLE merchandise_shipping (
 order_id TEXT PRIMARY KEY NOT NULL REFERENCES merchandise_orders(id),
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 company_id INTEGER NOT NULL DEFAULT 1 CHECK(company_id=1),
 website_id INTEGER NOT NULL DEFAULT 1 CHECK(website_id=1),
 account_user_id TEXT NOT NULL CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
 version INTEGER NOT NULL CHECK(version>0),
 state TEXT NOT NULL CHECK(state IN ('awaiting_delivery','rate_pending','rate_ready','confirmation_pending','applied')),
 draft_json TEXT NOT NULL CHECK(json_valid(draft_json)),
 selection_json TEXT CHECK(selection_json IS NULL OR json_valid(selection_json)),
 operation_token TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE advertising_accounting_contracts (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT,
 company_id INTEGER NOT NULL DEFAULT 1, website_id INTEGER NOT NULL DEFAULT 1, mode TEXT NOT NULL DEFAULT 'test',
 message_id TEXT NOT NULL REFERENCES partner_messages(id) ON DELETE RESTRICT,
 message_version INTEGER NOT NULL, content_sha256 TEXT NOT NULL, content_json TEXT NOT NULL,
 sponsor_account_user_id TEXT NOT NULL, sponsor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 native_order_id INTEGER NOT NULL UNIQUE, reference TEXT NOT NULL UNIQUE,
 mapping_json TEXT NOT NULL, mapping_sha256 TEXT NOT NULL,
 gross_minor INTEGER NOT NULL, currency TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
 CONSTRAINT advertising_contract_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'),
 CONSTRAINT advertising_contract_revision CHECK(message_version>0 AND native_order_id>0),
 CONSTRAINT advertising_contract_account CHECK((sponsor_account_user_id GLOB 'trigger:*' AND length(sponsor_account_user_id) BETWEEN 9 AND 188 AND substr(sponsor_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(sponsor_account_user_id)<=200),
 CONSTRAINT advertising_contract_money CHECK(gross_minor>0 AND gross_minor<=9007199254740991 AND length(currency)=3 AND currency=upper(currency)),
 CONSTRAINT advertising_contract_hash CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*' AND length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT advertising_contract_json CHECK(json_valid(content_json) AND json_valid(mapping_json))
);
--> statement-breakpoint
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
 CONSTRAINT instructor_booking_operation_subject CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(account_user_id)<=200),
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
CREATE TABLE instructor_booking_mappings (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT,
 company_id INTEGER NOT NULL DEFAULT 1, website_id INTEGER NOT NULL DEFAULT 1, mode TEXT NOT NULL DEFAULT 'test',
 account_user_id TEXT NOT NULL, account_email TEXT NOT NULL,
 instructor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 native_partner_id INTEGER NOT NULL,
 mapping_revision INTEGER NOT NULL, mapping_json TEXT NOT NULL, mapping_sha256 TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 native_evidence_json TEXT, native_evidence_sha256 TEXT, verified_at TEXT,
 version INTEGER NOT NULL DEFAULT 1,
 reviewed_by TEXT NOT NULL, review_reason TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CONSTRAINT instructor_booking_mapping_pair UNIQUE(account_user_id,instructor_channel_id),
 CONSTRAINT instructor_booking_mapping_scope CHECK(organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'),
 CONSTRAINT instructor_booking_mapping_account CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(account_user_id)<=200
  AND account_email=lower(trim(account_email)) AND instr(account_email,'@')>1),
 CONSTRAINT instructor_booking_mapping_revision CHECK(typeof(mapping_revision)='integer' AND mapping_revision>0 AND typeof(version)='integer' AND version>0),
 CONSTRAINT instructor_booking_mapping_payload CHECK(json_valid(mapping_json) AND length(mapping_json)<=4096
  AND COALESCE(json_extract(mapping_json,'$.customerAccountUserId')=account_user_id
  AND json_extract(mapping_json,'$.instructorChannelId')=instructor_channel_id
  AND json_extract(mapping_json,'$.customerPartnerId')=native_partner_id
  AND json_extract(mapping_json,'$.mappingRevision')=mapping_revision
  AND json_extract(mapping_json,'$.organizationId')='org_tngo'
  AND json_extract(mapping_json,'$.companyId')=1 AND json_extract(mapping_json,'$.websiteId')=1,0)
  AND typeof(native_partner_id)='integer' AND native_partner_id>0),
 CONSTRAINT instructor_booking_mapping_digest CHECK(length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT instructor_booking_mapping_state CHECK(status IN ('pending','verified','revoked')),
 CONSTRAINT instructor_booking_mapping_evidence CHECK(
  (status='verified' AND native_evidence_json IS NOT NULL AND json_valid(native_evidence_json) AND length(native_evidence_json)<=32768
   AND native_evidence_sha256 IS NOT NULL AND length(native_evidence_sha256)=64 AND native_evidence_sha256 NOT GLOB '*[^a-f0-9]*'
   AND verified_at IS NOT NULL AND julianday(verified_at) IS NOT NULL
   AND COALESCE(json_extract(native_evidence_json,'$.mappingSha256')=mapping_sha256 AND json_extract(native_evidence_json,'$.observedAt')=verified_at,0))
  OR (status<>'verified' AND native_evidence_json IS NULL AND native_evidence_sha256 IS NULL AND verified_at IS NULL)),
 CONSTRAINT instructor_booking_mapping_review CHECK(length(reviewed_by)>3 AND length(review_reason) BETWEEN 8 AND 400),
 CONSTRAINT instructor_booking_mapping_dates CHECK(julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at)
);
--> statement-breakpoint
CREATE TABLE merchandise_payment_operations (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
 company_id INTEGER NOT NULL DEFAULT 1 CHECK(company_id=1),
 website_id INTEGER NOT NULL DEFAULT 1 CHECK(website_id=1),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 order_id TEXT NOT NULL REFERENCES merchandise_orders(id),
 account_user_id TEXT NOT NULL CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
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
--> statement-breakpoint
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
 CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(account_user_id)<=191),
 CHECK(source_order_version>0 AND version>0),
 CHECK(json_valid(review_json) AND length(review_json)<=4096),
 CHECK(json_valid(source_json) AND length(source_json)<=262144),
 CHECK(json_valid(binding_json) AND length(binding_json)<=4096),
 CHECK(json_valid(request_json) AND length(request_json)<=24000 AND json_extract(request_json,'$.requestSha256')=request_sha256),
 CHECK(json_valid(evidence_json) AND length(evidence_json)<=16384),
 CHECK((reviewed_by_account_user_id GLOB 'trigger:*' AND length(reviewed_by_account_user_id) BETWEEN 9 AND 188 AND substr(reviewed_by_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND (updated_by_account_user_id GLOB 'trigger:*' AND length(updated_by_account_user_id) BETWEEN 9 AND 188 AND substr(updated_by_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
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
--> statement-breakpoint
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
 CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(account_user_id)<=191),
 CHECK(source_refund_version>0 AND version>0),
 CHECK(json_valid(request_review_json) AND length(request_review_json)<=4096),
 CHECK(json_valid(source_json) AND length(source_json)<=262144),
 CHECK(json_valid(request_json) AND length(request_json)<=24000 AND json_extract(request_json,'$.requestSha256')=request_sha256),
 CHECK((requested_by_account_user_id GLOB 'trigger:*' AND length(requested_by_account_user_id) BETWEEN 9 AND 188 AND substr(requested_by_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND (updated_by_account_user_id GLOB 'trigger:*' AND length(updated_by_account_user_id) BETWEEN 9 AND 188 AND substr(updated_by_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
 CHECK(length(requested_by_email) BETWEEN 3 AND 254 AND length(updated_by_email) BETWEEN 3 AND 254),
 CHECK(phase IN ('request_retained','draft_claimed','review_approved','applied')),
 CHECK(native_credit_id IS NULL OR native_credit_id>0),
 CHECK((phase='request_retained' AND native_credit_id IS NULL AND snapshot_json IS NULL AND approval_json IS NULL AND applied_result_json IS NULL) OR (phase='draft_claimed' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NULL AND applied_result_json IS NULL) OR (phase='review_approved' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NOT NULL AND applied_result_json IS NULL) OR (phase='applied' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NOT NULL AND applied_result_json IS NOT NULL)),
 CHECK((approval_json IS NULL AND approved_by_email IS NULL AND approved_by_account_user_id IS NULL) OR (approval_json IS NOT NULL AND approved_by_email IS NOT NULL AND length(approved_by_email) BETWEEN 3 AND 254 AND approved_by_account_user_id IS NOT NULL AND (approved_by_account_user_id GLOB 'trigger:*' AND length(approved_by_account_user_id) BETWEEN 9 AND 188 AND substr(approved_by_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))),
 CHECK((lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0)),
 CHECK(julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at),
 CHECK((snapshot_json IS NULL AND snapshot_sha256 IS NULL) OR (snapshot_json IS NOT NULL AND snapshot_sha256 IS NOT NULL AND json_valid(snapshot_json) AND length(snapshot_json)<=24000 AND length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK((approval_json IS NULL AND approval_sha256 IS NULL) OR (approval_json IS NOT NULL AND approval_sha256 IS NOT NULL AND json_valid(approval_json) AND length(approval_json)<=4096 AND length(approval_sha256)=64 AND approval_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK((applied_result_json IS NULL AND applied_result_sha256 IS NULL) OR (applied_result_json IS NOT NULL AND applied_result_sha256 IS NOT NULL AND json_valid(applied_result_json) AND length(applied_result_json)<=4096 AND length(applied_result_sha256)=64 AND applied_result_sha256 NOT GLOB '*[^a-f0-9]*')),
 CHECK(length(request_review_sha256)=64 AND request_review_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'),
 CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*')
);
--> statement-breakpoint
CREATE TABLE sponsor_billing_orders (
 id TEXT PRIMARY KEY NOT NULL CHECK(id GLOB 'sponsor_bill_*' AND length(id)=77),
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT CHECK(organization_id='org_tngo'),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 message_id TEXT NOT NULL REFERENCES partner_messages(id) ON DELETE RESTRICT,
 message_version INTEGER NOT NULL CHECK(message_version>0),
 content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*'),
 headline TEXT NOT NULL CHECK(length(headline) BETWEEN 1 AND 255),
 sponsor_account_user_id TEXT NOT NULL CHECK((sponsor_account_user_id GLOB 'trigger:*' AND length(sponsor_account_user_id) BETWEEN 9 AND 188 AND substr(sponsor_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*') AND length(sponsor_account_user_id)<=200),
 sponsor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0 AND amount_minor<=100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 reference TEXT NOT NULL UNIQUE,
 odoo_order_id INTEGER CHECK(odoo_order_id IS NULL OR odoo_order_id>0),
 total_minor INTEGER CHECK(total_minor IS NULL OR total_minor>0),
 status TEXT NOT NULL CHECK(status IN ('creating','quoted','payment_pending','paid','partially_refunded','refunded','disputed')),
 checkout_json TEXT CHECK(checkout_json IS NULL OR json_valid(checkout_json)),
 settlement_json TEXT CHECK(settlement_json IS NULL OR json_valid(settlement_json)),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE billing_availability (
 id TEXT PRIMARY KEY, instructor_account_user_id TEXT NOT NULL CHECK(((instructor_account_user_id GLOB 'trigger:*' AND length(instructor_account_user_id) BETWEEN 9 AND 188 AND substr(instructor_account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 CHECK(julianday(starts_at) IS NOT NULL AND julianday(ends_at)>julianday(starts_at))
);
--> statement-breakpoint
CREATE TABLE billing_orders (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('booking','advertising')),
 account_user_id TEXT NOT NULL CHECK(((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))), beneficiary_account_user_id TEXT,
 slot_id TEXT REFERENCES billing_availability(id), title TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 status TEXT NOT NULL DEFAULT 'creating' CHECK(status IN('creating','open','paid','cancelled','refunding','refunded','disputed','failed','expired')),
 stripe_session_id TEXT UNIQUE, stripe_invoice_id TEXT UNIQUE, stripe_payment_intent_id TEXT UNIQUE,
 payment_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((kind='booking' AND slot_id IS NOT NULL) OR (kind='advertising' AND slot_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE billing_connect_accounts (
 account_user_id TEXT PRIMARY KEY CHECK(((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188 AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*'))), stripe_account_id TEXT NOT NULL UNIQUE CHECK(stripe_account_id GLOB 'acct_*'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE brand_channel_follows (
  organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id='org_tngo'),
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  account_user_id TEXT NOT NULL CHECK((account_user_id GLOB 'trigger:*' AND length(account_user_id) BETWEEN 9 AND 188
     AND substr(account_user_id,9) NOT GLOB '*[^A-Za-z0-9._:-]*')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, channel_id, account_user_id)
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
CREATE INDEX instructor_booking_customer_index ON instructor_booking_records(customer_account_user_id,starts_at);
--> statement-breakpoint
CREATE INDEX instructor_booking_channel_index ON instructor_booking_records(instructor_channel_id,starts_at);
--> statement-breakpoint
CREATE INDEX merchandise_orders_account ON merchandise_orders(organization_id,account_user_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX advertising_contract_account_index ON advertising_accounting_contracts(sponsor_account_user_id,created_at,id);
--> statement-breakpoint
CREATE UNIQUE INDEX advertising_contract_review_unique ON advertising_accounting_contracts(message_id,message_version);
--> statement-breakpoint
CREATE INDEX instructor_booking_operation_account ON instructor_booking_operations(account_user_id,created_at);
--> statement-breakpoint
CREATE INDEX instructor_booking_mapping_channel ON instructor_booking_mappings(instructor_channel_id,status,updated_at);
--> statement-breakpoint
CREATE INDEX merchandise_payment_operations_account ON merchandise_payment_operations(organization_id,account_user_id,created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX merchandise_refund_operations_unresolved ON merchandise_refund_operations(organization_id,order_id) WHERE phase!='accounting_verified';
--> statement-breakpoint
CREATE INDEX merchandise_refund_operations_account ON merchandise_refund_operations(organization_id,account_user_id,created_at);
--> statement-breakpoint
CREATE INDEX merchandise_refund_credit_operations_account ON merchandise_refund_credit_operations(organization_id,account_user_id,created_at);
--> statement-breakpoint
CREATE INDEX sponsor_billing_orders_sponsor ON sponsor_billing_orders(sponsor_account_user_id, created_at);
--> statement-breakpoint
CREATE INDEX billing_account ON billing_orders(account_user_id,created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX billing_one_slot ON billing_orders(slot_id) WHERE status NOT IN('cancelled','refunded','failed','expired');
--> statement-breakpoint
CREATE INDEX billing_orders_account_cursor_order ON billing_orders(account_user_id,created_at DESC,id);
--> statement-breakpoint
CREATE INDEX billing_orders_cursor_order ON billing_orders(created_at DESC,id);
--> statement-breakpoint
CREATE INDEX brand_channel_follows_account ON brand_channel_follows(account_user_id, organization_id);
--> statement-breakpoint
CREATE TRIGGER creator_subscription_no_delete BEFORE DELETE ON creator_subscriptions
BEGIN SELECT RAISE(ABORT,'Creator subscription evidence is retained'); END;
--> statement-breakpoint
CREATE TRIGGER creator_command_scope BEFORE INSERT ON creator_subscription_commands
WHEN NOT EXISTS(SELECT 1 FROM creator_subscriptions s WHERE s.id=NEW.subscription_id AND s.account_user_id=NEW.account_user_id AND s.organization_id='org_tngo')
BEGIN SELECT RAISE(ABORT,'Creator cancellation requires the owning subject'); END;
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
CREATE TRIGGER instructor_booking_cancellation_scope BEFORE INSERT ON instructor_booking_cancellations
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id
 AND b.customer_account_user_id=NEW.account_user_id AND b.status IN ('request','booked'))
BEGIN SELECT RAISE(ABORT,'Cancellation belongs to the booking customer'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_usage_scope BEFORE INSERT ON instructor_booking_usage
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id
 AND b.was_confirmed=1 AND b.status IN ('booked','attended','no_show','cancelled') AND NEW.period_start>=b.starts_at AND NEW.period_end<=b.ends_at)
 OR EXISTS(SELECT 1 FROM instructor_booking_usage u WHERE u.provider=NEW.provider AND u.measurement_id=NEW.measurement_id
 AND (u.booking_id<>NEW.booking_id OR u.period_start<>NEW.period_start OR u.period_end<>NEW.period_end OR u.source_version>=NEW.source_version))
BEGIN SELECT RAISE(ABORT,'Usage must retain its booking, measurement period and increasing revision'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_shipping_insert_scope BEFORE INSERT ON merchandise_shipping
WHEN NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.organization_id=NEW.organization_id AND o.company_id=NEW.company_id AND o.website_id=NEW.website_id AND o.account_user_id=NEW.account_user_id AND o.mode='test' AND o.status IN ('preparing','outcome_unknown','quoted'))
BEGIN SELECT RAISE(ABORT,'Shipping order scope changed'); END;
--> statement-breakpoint
CREATE TRIGGER advertising_contract_no_update BEFORE UPDATE ON advertising_accounting_contracts
BEGIN SELECT RAISE(ABORT,'Advertising contract identity and reviewed source are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER advertising_contract_no_delete BEFORE DELETE ON advertising_accounting_contracts
BEGIN SELECT RAISE(ABORT,'Advertising accounting evidence is retained'); END;
--> statement-breakpoint
CREATE TRIGGER advertising_observation_guard BEFORE INSERT ON advertising_accounting_observations
WHEN NOT EXISTS(SELECT 1 FROM advertising_accounting_contracts c WHERE c.id=NEW.contract_id AND c.gross_minor=NEW.gross_minor AND c.mapping_sha256=NEW.mapping_sha256)
 OR NEW.sequence<>(SELECT coalesce(max(sequence),0)+1 FROM advertising_accounting_observations WHERE contract_id=NEW.contract_id)
 OR EXISTS(SELECT 1 FROM advertising_accounting_observations WHERE contract_id=NEW.contract_id AND (refunded_minor>NEW.refunded_minor OR paid_minor>NEW.paid_minor OR source_updated_at>NEW.source_updated_at))
BEGIN SELECT RAISE(ABORT,'Advertising observation cannot change scope or regress financial evidence'); END;
--> statement-breakpoint
CREATE TRIGGER booking_payment_contract_guard BEFORE INSERT ON instructor_booking_payment_contracts
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_records b WHERE b.id=NEW.booking_id AND b.organization_id=NEW.organization_id
 AND b.company_id=NEW.company_id AND b.website_id=NEW.website_id AND b.customer_account_user_id=NEW.customer_account_user_id
 AND b.instructor_channel_id=NEW.instructor_channel_id AND b.native_event_id=NEW.native_event_id AND b.payment_status='unverified')
BEGIN SELECT RAISE(ABORT,'Payment identity must match the verified native booking'); END;
--> statement-breakpoint
CREATE TRIGGER booking_payment_observation_guard BEFORE INSERT ON instructor_booking_payment_observations
WHEN NOT EXISTS(SELECT 1 FROM instructor_booking_payment_contracts c JOIN instructor_booking_records b ON b.id=c.booking_id
 WHERE c.id=NEW.contract_id AND c.gross_minor=NEW.gross_minor AND b.version=NEW.booking_version AND b.source_sha256=NEW.booking_source_sha256)
 OR NEW.sequence<>(SELECT coalesce(max(sequence),0)+1 FROM instructor_booking_payment_observations WHERE contract_id=NEW.contract_id)
 OR EXISTS(SELECT 1 FROM instructor_booking_payment_observations WHERE contract_id=NEW.contract_id AND
  (paid_minor>NEW.paid_minor OR refunded_minor>NEW.refunded_minor OR source_updated_at>NEW.source_updated_at))
BEGIN SELECT RAISE(ABORT,'Payment observation must retain current booking identity and nonregressing money'); END;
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
--> statement-breakpoint
CREATE TRIGGER instructor_booking_mapping_initial BEFORE INSERT ON instructor_booking_mappings
WHEN NEW.version<>1 OR NEW.mapping_revision<>1 OR NEW.status<>'pending'
 OR NOT EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
  JOIN academy_instructor_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id
  WHERE c.id=NEW.instructor_channel_id AND c.organization_id='org_tngo' AND c.channel_type='instructor'
   AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active' AND w.template_key='standard_channel_v1'
   AND p.verification_status='verified' AND p.status='active')
 OR EXISTS(SELECT 1 FROM instructor_booking_mappings m WHERE m.native_partner_id=NEW.native_partner_id AND m.account_user_id<>NEW.account_user_id)
BEGIN SELECT RAISE(ABORT,'Booking mapping requires reviewed Instructor and exclusive account identity'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_mapping_immutable BEFORE UPDATE ON instructor_booking_mappings
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id OR NEW.mode<>OLD.mode
 OR NEW.account_user_id<>OLD.account_user_id OR NEW.instructor_channel_id<>OLD.instructor_channel_id OR NEW.created_at<>OLD.created_at
 OR NEW.version<>OLD.version+1 OR NEW.updated_at<OLD.updated_at
 OR NOT (
  (NEW.status IN ('pending','revoked') AND NEW.mapping_revision=OLD.mapping_revision+1)
  OR (NEW.status='verified' AND OLD.status IN ('pending','verified') AND NEW.mapping_revision=OLD.mapping_revision
   AND NEW.mapping_json=OLD.mapping_json AND NEW.mapping_sha256=OLD.mapping_sha256
   AND NEW.account_email=OLD.account_email AND NEW.reviewed_by=OLD.reviewed_by AND NEW.review_reason=OLD.review_reason)
 )
 OR EXISTS(SELECT 1 FROM instructor_booking_mappings m WHERE m.native_partner_id=NEW.native_partner_id AND m.account_user_id<>NEW.account_user_id)
BEGIN SELECT RAISE(ABORT,'Booking mapping identity, revision and review are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER instructor_booking_mapping_no_delete BEFORE DELETE ON instructor_booking_mappings
BEGIN SELECT RAISE(ABORT,'Booking mapping history is retained'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_payment_operations_no_delete BEFORE DELETE ON merchandise_payment_operations
BEGIN SELECT RAISE(ABORT,'Merchandise payment operations are retained'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_refund_operations_initial BEFORE INSERT ON merchandise_refund_operations
WHEN NEW.version<>1 OR NEW.phase<>'reviewed' OR NEW.lease_token IS NOT NULL OR NEW.credit_request_json IS NOT NULL OR NEW.credit_note_id IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.account_user_id=NEW.account_user_id
 AND o.organization_id=NEW.organization_id AND o.company_id=1 AND o.website_id=1 AND o.mode='test'
 AND o.version=NEW.source_order_version AND o.status IN ('paid','partially_refunded'))
BEGIN SELECT RAISE(ABORT,'Refund requires one scoped reviewed paid source'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_refund_operations_no_delete BEFORE DELETE ON merchandise_refund_operations
BEGIN SELECT RAISE(ABORT,'Refund intents and uncertain outcomes are retained'); END;
--> statement-breakpoint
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
--> statement-breakpoint
CREATE TRIGGER merchandise_refund_credit_operations_no_delete BEFORE DELETE ON merchandise_refund_credit_operations
BEGIN SELECT RAISE(ABORT,'Credit requests and approvals are retained'); END;
--> statement-breakpoint
CREATE TRIGGER channel_public_profiles_version_update BEFORE UPDATE ON channel_public_profiles
WHEN (NEW.channel_id IS NOT OLD.channel_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.created_at IS NOT OLD.created_at OR NEW.version <> OLD.version + 1) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`updated_by` IS NOT OLD.`updated_by` OR NEW.`published_by` IS NOT OLD.`published_by`)
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`draft_json` IS OLD.`draft_json`
 AND NEW.`published_json` IS OLD.`published_json`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`publication_token` IS OLD.`publication_token`
 AND NEW.`published_at` IS OLD.`published_at`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END
 AND NEW.`published_by` IS CASE WHEN OLD.`published_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`published_by`=d.email THEN d.redaction_email ELSE OLD.`published_by` END))
BEGIN SELECT RAISE(ABORT,'invalid public profile identity or version'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_studio_workspaces_transition_guard`
BEFORE UPDATE ON `channel_studio_workspaces`
WHEN (NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`template_key` IS NOT OLD.`template_key`
	OR NEW.`template_version` < OLD.`template_version`
	OR NEW.`version` <> OLD.`version` + 1
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'provisioning' AND NEW.`status` IN ('active', 'suspended', 'retired'))
		OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'retired'))
		OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'retired'))
	))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`template_key` IS OLD.`template_key`
 AND NEW.`template_version` IS OLD.`template_version`
 AND NEW.`terms_version` IS OLD.`terms_version`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT, 'invalid channel studio workspace mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER channel_studio_workspaces_tenant_update BEFORE UPDATE OF organization_id,channel_id ON channel_studio_workspaces
WHEN (NOT EXISTS (SELECT 1 FROM channels WHERE id=NEW.channel_id AND organization_id=NEW.organization_id
 AND channel_type IN ('manufacturer','creator','range','instructor','business'))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`template_key` IS OLD.`template_key`
 AND NEW.`template_version` IS OLD.`template_version`
 AND NEW.`terms_version` IS OLD.`terms_version`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT,'channel studio workspace tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_artwork_assets_tenant_update`
BEFORE UPDATE ON `channel_artwork_assets`
WHEN (NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`slot` IS NOT OLD.`slot`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR NOT EXISTS (
		SELECT 1
		FROM `channels` channel
		JOIN `channel_studio_workspaces` workspace
			ON workspace.`channel_id` = channel.`id`
			AND workspace.`organization_id` = channel.`organization_id`
			AND workspace.`status` = 'active'
		JOIN `media_assets` asset
			ON asset.`id` = NEW.`asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
			AND asset.`kind` = 'channel_artwork'
			AND asset.`status` = 'ready'
			AND asset.`archive_provider` = 'r2_owned'
			AND asset.`storage_key` IS NOT NULL
		WHERE channel.`id` = NEW.`channel_id`
			AND channel.`organization_id` = NEW.`organization_id`
	)
	OR (
		NEW.`asset_id` IS NOT OLD.`asset_id`
		AND (
			NEW.`status` <> 'pending_review'
			OR NEW.`reviewed_by` IS NOT NULL
			OR NEW.`reviewed_at` IS NOT NULL
		)
	)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`submitted_by` IS NOT OLD.`submitted_by` OR NEW.`reviewed_by` IS NOT OLD.`reviewed_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`slot` IS OLD.`slot`
 AND NEW.`asset_id` IS OLD.`asset_id`
 AND NEW.`width` IS OLD.`width`
 AND NEW.`height` IS OLD.`height`
 AND NEW.`alt_text` IS OLD.`alt_text`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`reviewed_at` IS OLD.`reviewed_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`submitted_by` IS CASE WHEN OLD.`submitted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`submitted_by`=d.email THEN d.redaction_email ELSE OLD.`submitted_by` END
 AND NEW.`reviewed_by` IS CASE WHEN OLD.`reviewed_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by` END))
BEGIN SELECT RAISE(ABORT, 'invalid channel artwork mutation'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_approved_versions_no_update
BEFORE UPDATE ON channel_artwork_approved_versions
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`reviewed_by` IS NOT OLD.`reviewed_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`slot` IS OLD.`slot`
 AND NEW.`asset_id` IS OLD.`asset_id`
 AND NEW.`alt_text` IS OLD.`alt_text`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`reviewed_at` IS OLD.`reviewed_at`
 AND NEW.`reviewed_by` IS CASE WHEN OLD.`reviewed_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by` END))
BEGIN SELECT RAISE(ABORT,'approved artwork revisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER channel_artwork_revocations_no_update
BEFORE UPDATE ON channel_artwork_revocations
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`artwork_id` IS OLD.`artwork_id`
 AND NEW.`artwork_version` IS OLD.`artwork_version`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT,'artwork revocations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_relationship_disclosures_no_update`
BEFORE UPDATE ON `channel_relationship_disclosures`
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`recorded_by` IS NOT OLD.`recorded_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`disclosure_kind` IS OLD.`disclosure_kind`
 AND NEW.`disclosure_text` IS OLD.`disclosure_text`
 AND NEW.`legal_entity_name` IS OLD.`legal_entity_name`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`effective_from` IS OLD.`effective_from`
 AND NEW.`effective_to` IS OLD.`effective_to`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`recorded_by` IS CASE WHEN OLD.`recorded_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`recorded_by`=d.email THEN d.redaction_email ELSE OLD.`recorded_by` END))
BEGIN
	SELECT RAISE(ABORT, 'channel_relationship_disclosures are versioned records');
END;
--> statement-breakpoint
CREATE TRIGGER creator_submissions_identity_immutable BEFORE UPDATE OF id,organization_id,channel_id,media_id,created_by,created_at ON creator_submissions
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`media_id` IS OLD.`media_id`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`draft_revision` IS OLD.`draft_revision`
 AND NEW.`submitted_revision` IS OLD.`submitted_revision`
 AND NEW.`submitted_media_fingerprint` IS OLD.`submitted_media_fingerprint`
 AND NEW.`submitted_at` IS OLD.`submitted_at`
 AND NEW.`reviewed_at` IS OLD.`reviewed_at`
 AND NEW.`review_note` IS OLD.`review_note`
 AND NEW.`mutation_id` IS OLD.`mutation_id`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT,'creator submission identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submission_revisions_no_update BEFORE UPDATE ON creator_submission_revisions
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by`)
 AND NEW.`submission_id` IS OLD.`submission_id`
 AND NEW.`revision` IS OLD.`revision`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`synopsis` IS OLD.`synopsis`
 AND NEW.`revision_notes` IS OLD.`revision_notes`
 AND NEW.`caption_status` IS OLD.`caption_status`
 AND NEW.`caption_text` IS OLD.`caption_text`
 AND NEW.`caption_reason` IS OLD.`caption_reason`
 AND NEW.`content_sha256` IS OLD.`content_sha256`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`sponsor_reads` IS OLD.`sponsor_reads`
 AND NEW.`sponsor_reads_declared` IS OLD.`sponsor_reads_declared`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END))
BEGIN SELECT RAISE(ABORT,'creator submission revisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submission_events_no_update BEFORE UPDATE ON creator_submission_events
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`actor_email` IS NOT OLD.`actor_email`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`submission_id` IS OLD.`submission_id`
 AND NEW.`revision` IS OLD.`revision`
 AND NEW.`action` IS OLD.`action`
 AND NEW.`review_note` IS OLD.`review_note`
 AND NEW.`media_fingerprint` IS OLD.`media_fingerprint`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`actor_email` IS CASE WHEN OLD.`actor_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`actor_email`=d.email THEN d.redaction_email ELSE OLD.`actor_email` END))
BEGIN SELECT RAISE(ABORT,'creator submission events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_media_publications_identity_update BEFORE UPDATE ON creator_media_publications
WHEN (NEW.media_id IS NOT OLD.media_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.channel_id IS NOT OLD.channel_id
 OR NEW.submission_id IS NOT OLD.submission_id OR NEW.version<>OLD.version+1
 OR NOT EXISTS(SELECT 1 FROM creator_submission_revisions r WHERE r.submission_id=NEW.submission_id AND r.revision=NEW.submission_revision AND r.content_sha256=NEW.content_sha256)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`published_by` IS NOT OLD.`published_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`media_id` IS OLD.`media_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`submission_id` IS OLD.`submission_id`
 AND NEW.`submission_revision` IS OLD.`submission_revision`
 AND NEW.`content_sha256` IS OLD.`content_sha256`
 AND NEW.`media_fingerprint` IS OLD.`media_fingerprint`
 AND NEW.`media_release_version` IS OLD.`media_release_version`
 AND NEW.`series_title` IS OLD.`series_title`
 AND NEW.`video_format` IS OLD.`video_format`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`publication_token` IS OLD.`publication_token`
 AND NEW.`published_at` IS OLD.`published_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`published_by` IS CASE WHEN OLD.`published_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`published_by`=d.email THEN d.redaction_email ELSE OLD.`published_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT,'Creator publication identity or version mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER creator_subscription_immutable_scope BEFORE UPDATE ON creator_subscriptions
WHEN (NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id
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
 OR (OLD.cancel_at_period_end=1 AND NEW.cancel_at_period_end=0 AND NEW.status<>'canceled')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`user_email` IS NOT OLD.`user_email`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`provider` IS OLD.`provider`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`plan_id` IS OLD.`plan_id`
 AND NEW.`price_minor` IS OLD.`price_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`interval` IS OLD.`interval`
 AND NEW.`accepted_terms_at` IS OLD.`accepted_terms_at`
 AND NEW.`create_idempotency_key` IS OLD.`create_idempotency_key`
 AND NEW.`create_request_sha256` IS OLD.`create_request_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`stripe_checkout_session_id` IS OLD.`stripe_checkout_session_id`
 AND NEW.`checkout_url` IS OLD.`checkout_url`
 AND NEW.`stripe_subscription_id` IS OLD.`stripe_subscription_id`
 AND NEW.`stripe_customer_id` IS OLD.`stripe_customer_id`
 AND NEW.`latest_invoice_id` IS OLD.`latest_invoice_id`
 AND NEW.`current_period_start` IS OLD.`current_period_start`
 AND NEW.`current_period_end` IS OLD.`current_period_end`
 AND NEW.`cancel_at_period_end` IS OLD.`cancel_at_period_end`
 AND NEW.`last_event_created` IS OLD.`last_event_created`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END))
BEGIN SELECT RAISE(ABORT,'Creator subscription evidence cannot change identity or regress'); END;
--> statement-breakpoint
CREATE TRIGGER creator_command_immutable BEFORE UPDATE ON creator_subscription_commands
WHEN (NEW.id<>OLD.id OR NEW.subscription_id<>OLD.subscription_id OR NEW.account_user_id<>OLD.account_user_id
 OR NEW.action<>OLD.action OR NEW.created_at<>OLD.created_at OR OLD.status='confirmed' OR NEW.status<>'confirmed' OR NEW.confirmed_at IS NULL) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`subscription_id` IS OLD.`subscription_id`
 AND NEW.`action` IS OLD.`action`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`confirmed_at` IS OLD.`confirmed_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Creator cancellation evidence cannot change identity or regress'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_shipping_update_scope BEFORE UPDATE ON merchandise_shipping
WHEN (NEW.order_id!=OLD.order_id OR NEW.organization_id!=OLD.organization_id OR NEW.company_id!=OLD.company_id OR NEW.website_id!=OLD.website_id OR NEW.account_user_id!=OLD.account_user_id OR NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.organization_id=NEW.organization_id AND o.company_id=NEW.company_id AND o.website_id=NEW.website_id AND o.account_user_id=NEW.account_user_id AND o.mode='test' AND o.status IN ('preparing','outcome_unknown','quoted'))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id`)
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`state` IS OLD.`state`
 AND NEW.`draft_json` IS OLD.`draft_json`
 AND NEW.`selection_json` IS OLD.`selection_json`
 AND NEW.`operation_token` IS OLD.`operation_token`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Shipping order scope changed'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_payment_operations_immutable BEFORE UPDATE ON merchandise_payment_operations
WHEN (NEW.id!=OLD.id OR NEW.organization_id!=OLD.organization_id OR NEW.company_id!=OLD.company_id OR NEW.website_id!=OLD.website_id
 OR NEW.mode!=OLD.mode OR NEW.order_id!=OLD.order_id OR NEW.account_user_id!=OLD.account_user_id
 OR NEW.source_order_version!=OLD.source_order_version OR NEW.source_json!=OLD.source_json OR NEW.source_sha256!=OLD.source_sha256
 OR NEW.preparation_json!=OLD.preparation_json OR NEW.preparation_sha256!=OLD.preparation_sha256 OR NEW.binding_json!=OLD.binding_json OR NEW.binding_sha256!=OLD.binding_sha256
 OR NEW.created_at!=OLD.created_at OR NEW.version!=OLD.version+1
 OR (OLD.native_transaction_id IS NOT NULL AND NEW.native_transaction_id IS NOT OLD.native_transaction_id)
 OR (OLD.payment_intent_id IS NOT NULL AND NEW.payment_intent_id IS NOT OLD.payment_intent_id)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='accepted' AND NEW.phase='native_prepared' OR OLD.phase='native_prepared' AND NEW.phase='claimed' OR OLD.phase='claimed' AND NEW.phase='processed')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`source_order_version` IS OLD.`source_order_version`
 AND NEW.`source_json` IS OLD.`source_json`
 AND NEW.`source_sha256` IS OLD.`source_sha256`
 AND NEW.`preparation_json` IS OLD.`preparation_json`
 AND NEW.`preparation_sha256` IS OLD.`preparation_sha256`
 AND NEW.`binding_json` IS OLD.`binding_json`
 AND NEW.`binding_sha256` IS OLD.`binding_sha256`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`phase` IS OLD.`phase`
 AND NEW.`native_transaction_id` IS OLD.`native_transaction_id`
 AND NEW.`payment_intent_id` IS OLD.`payment_intent_id`
 AND NEW.`lease_token` IS OLD.`lease_token`
 AND NEW.`lease_until` IS OLD.`lease_until`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Merchandise payment identity or progression changed'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_refund_operations_immutable BEFORE UPDATE ON merchandise_refund_operations
WHEN (NEW.id IS NOT OLD.id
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
 OR (NEW.phase='accounting_verified' AND OLD.phase<>'accounting_verified' AND NEW.provider_status<>'succeeded')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`reviewed_by_email` IS NOT OLD.`reviewed_by_email` OR NEW.`reviewed_by_account_user_id` IS NOT OLD.`reviewed_by_account_user_id` OR NEW.`updated_by_email` IS NOT OLD.`updated_by_email` OR NEW.`updated_by_account_user_id` IS NOT OLD.`updated_by_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`source_order_version` IS OLD.`source_order_version`
 AND NEW.`review_json` IS OLD.`review_json`
 AND NEW.`review_sha256` IS OLD.`review_sha256`
 AND NEW.`source_json` IS OLD.`source_json`
 AND NEW.`source_sha256` IS OLD.`source_sha256`
 AND NEW.`binding_json` IS OLD.`binding_json`
 AND NEW.`binding_sha256` IS OLD.`binding_sha256`
 AND NEW.`request_json` IS OLD.`request_json`
 AND NEW.`request_sha256` IS OLD.`request_sha256`
 AND NEW.`evidence_json` IS OLD.`evidence_json`
 AND NEW.`evidence_sha256` IS OLD.`evidence_sha256`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`phase` IS OLD.`phase`
 AND NEW.`native_refund_transaction_id` IS OLD.`native_refund_transaction_id`
 AND NEW.`provider_refund_id` IS OLD.`provider_refund_id`
 AND NEW.`provider_status` IS OLD.`provider_status`
 AND NEW.`observation_json` IS OLD.`observation_json`
 AND NEW.`credit_request_json` IS OLD.`credit_request_json`
 AND NEW.`credit_request_sha256` IS OLD.`credit_request_sha256`
 AND NEW.`credit_note_id` IS OLD.`credit_note_id`
 AND NEW.`lease_token` IS OLD.`lease_token`
 AND NEW.`lease_until` IS OLD.`lease_until`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`reviewed_by_email` IS CASE WHEN OLD.`reviewed_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by_email`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by_email` END
 AND NEW.`reviewed_by_account_user_id` IS CASE WHEN OLD.`reviewed_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by_account_user_id` END
 AND NEW.`updated_by_email` IS CASE WHEN OLD.`updated_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_email`=d.email THEN d.redaction_email ELSE OLD.`updated_by_email` END
 AND NEW.`updated_by_account_user_id` IS CASE WHEN OLD.`updated_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`updated_by_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Refund intent identity or progression changed'); END;
--> statement-breakpoint
CREATE TRIGGER merchandise_refund_credit_operations_immutable BEFORE UPDATE ON merchandise_refund_credit_operations
WHEN (NEW.id IS NOT OLD.id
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
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='request_retained' AND NEW.phase='draft_claimed' OR OLD.phase='draft_claimed' AND NEW.phase='review_approved' OR OLD.phase='review_approved' AND NEW.phase='applied')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`requested_by_email` IS NOT OLD.`requested_by_email` OR NEW.`requested_by_account_user_id` IS NOT OLD.`requested_by_account_user_id` OR NEW.`updated_by_email` IS NOT OLD.`updated_by_email` OR NEW.`updated_by_account_user_id` IS NOT OLD.`updated_by_account_user_id` OR NEW.`approved_by_email` IS NOT OLD.`approved_by_email` OR NEW.`approved_by_account_user_id` IS NOT OLD.`approved_by_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`refund_operation_id` IS OLD.`refund_operation_id`
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`source_refund_version` IS OLD.`source_refund_version`
 AND NEW.`request_review_json` IS OLD.`request_review_json`
 AND NEW.`request_review_sha256` IS OLD.`request_review_sha256`
 AND NEW.`source_json` IS OLD.`source_json`
 AND NEW.`source_sha256` IS OLD.`source_sha256`
 AND NEW.`request_json` IS OLD.`request_json`
 AND NEW.`request_sha256` IS OLD.`request_sha256`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`phase` IS OLD.`phase`
 AND NEW.`native_credit_id` IS OLD.`native_credit_id`
 AND NEW.`snapshot_json` IS OLD.`snapshot_json`
 AND NEW.`snapshot_sha256` IS OLD.`snapshot_sha256`
 AND NEW.`approval_json` IS OLD.`approval_json`
 AND NEW.`approval_sha256` IS OLD.`approval_sha256`
 AND NEW.`applied_result_json` IS OLD.`applied_result_json`
 AND NEW.`applied_result_sha256` IS OLD.`applied_result_sha256`
 AND NEW.`lease_token` IS OLD.`lease_token`
 AND NEW.`lease_until` IS OLD.`lease_until`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`requested_by_email` IS CASE WHEN OLD.`requested_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`requested_by_email`=d.email THEN d.redaction_email ELSE OLD.`requested_by_email` END
 AND NEW.`requested_by_account_user_id` IS CASE WHEN OLD.`requested_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`requested_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`requested_by_account_user_id` END
 AND NEW.`updated_by_email` IS CASE WHEN OLD.`updated_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_email`=d.email THEN d.redaction_email ELSE OLD.`updated_by_email` END
 AND NEW.`updated_by_account_user_id` IS CASE WHEN OLD.`updated_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`updated_by_account_user_id` END
 AND NEW.`approved_by_email` IS CASE WHEN OLD.`approved_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`approved_by_email`=d.email THEN d.redaction_email ELSE OLD.`approved_by_email` END
 AND NEW.`approved_by_account_user_id` IS CASE WHEN OLD.`approved_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`approved_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`approved_by_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Credit request, review or native identity changed'); END;
--> statement-breakpoint
CREATE TRIGGER creator_subscription_initial_scope BEFORE INSERT ON creator_subscriptions
WHEN NOT EXISTS (
 SELECT 1 FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
 JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=NEW.channel_id AND c.organization_id='org_tngo' AND c.channel_type='creator'
 AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
 AND m.account_user_id=NEW.account_user_id AND m.status='active' AND m.role IN ('brand_admin','brand_editor')
) OR NEW.status<>'creating' OR NEW.version<>1
BEGIN SELECT RAISE(ABORT,'Creator subscription requires a verified active Creator contributor'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_invitations_transition_guard`
BEFORE UPDATE ON `channel_invitations`
WHEN ((NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`invited_email` IS NOT OLD.`invited_email`
	OR NEW.`role` IS NOT OLD.`role`
	OR NEW.`token_sha256` IS NOT OLD.`token_sha256`
	OR NEW.`expires_at` IS NOT OLD.`expires_at`
	OR NEW.`invited_by` IS NOT OLD.`invited_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (OLD.`status` = 'pending' AND NEW.`status` IN ('accepted', 'revoked', 'expired')))
	OR (NEW.`status` = 'accepted' AND julianday(NEW.`expires_at`) <= julianday('now'))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`invited_email` IS NOT OLD.`invited_email` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`accepted_by` IS NOT OLD.`accepted_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`invited_email` IS CASE WHEN OLD.`invited_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_email`=d.email THEN d.redaction_email ELSE OLD.`invited_email` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`accepted_by` IS CASE WHEN OLD.`accepted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`accepted_by`=d.email THEN d.redaction_email ELSE OLD.`accepted_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('accepted','revoked','expired') AND OLD.invited_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`invited_email` IS ''
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`accepted_by` IS CASE WHEN OLD.accepted_by IS NULL THEN NULL ELSE '' END
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'invalid invitation mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_invitations_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_invitations`
WHEN ((NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`invited_email` IS NOT OLD.`invited_email` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`accepted_by` IS NOT OLD.`accepted_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`invited_email` IS CASE WHEN OLD.`invited_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_email`=d.email THEN d.redaction_email ELSE OLD.`invited_email` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`accepted_by` IS CASE WHEN OLD.`accepted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`accepted_by`=d.email THEN d.redaction_email ELSE OLD.`accepted_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('accepted','revoked','expired') AND OLD.invited_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`invited_email` IS ''
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`accepted_by` IS CASE WHEN OLD.accepted_by IS NULL THEN NULL ELSE '' END
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant or workspace mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER invitation_channel_accept_guard BEFORE UPDATE OF status ON channel_invitations
WHEN ((NEW.status='accepted' AND OLD.status='pending'
 AND EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`invited_email` IS NOT OLD.`invited_email` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`accepted_by` IS NOT OLD.`accepted_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`invited_email` IS CASE WHEN OLD.`invited_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_email`=d.email THEN d.redaction_email ELSE OLD.`invited_email` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`accepted_by` IS CASE WHEN OLD.`accepted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`accepted_by`=d.email THEN d.redaction_email ELSE OLD.`accepted_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('accepted','revoked','expired') AND OLD.invited_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`invited_email` IS ''
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`accepted_by` IS CASE WHEN OLD.accepted_by IS NULL THEN NULL ELSE '' END
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id AND status='accepted' AND email=NEW.accepted_by)
 THEN RAISE(ABORT,'INVITATION_ACCEPTANCE_REQUIRED') END;
END;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_transition_guard`
BEFORE UPDATE ON `channel_memberships`
WHEN ((NEW.`id` IS NOT OLD.`id` OR NEW.`organization_id` IS NOT OLD.`organization_id` OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`invitation_id` IS NOT OLD.`invitation_id`
	OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`invited_at` IS NOT OLD.`invited_at` OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'invited' AND NEW.`status` IN ('active', 'revoked'))
		OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'revoked'))
		OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'revoked'))
	))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'invalid channel membership mutation or transition'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_active_brand_update`
BEFORE UPDATE OF `status`,`channel_id`,`organization_id` ON `channel_memberships`
WHEN ((NEW.`status` = 'active' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'active membership requires an active channel studio workspace'); END;
--> statement-breakpoint
CREATE TRIGGER billing_availability_overlap BEFORE INSERT ON billing_availability
 WHEN EXISTS(SELECT 1 FROM billing_availability WHERE instructor_account_user_id=NEW.instructor_account_user_id AND active=1 AND starts_at<NEW.ends_at AND ends_at>NEW.starts_at)
 BEGIN SELECT RAISE(ABORT,'Availability overlaps'); END;
--> statement-breakpoint
CREATE TRIGGER billing_order_terms_immutable BEFORE UPDATE ON billing_orders
 WHEN (NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.account_user_id<>OLD.account_user_id OR NEW.beneficiary_account_user_id IS NOT OLD.beneficiary_account_user_id OR NEW.slot_id IS NOT OLD.slot_id OR NEW.title<>OLD.title OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency OR NEW.mode<>OLD.mode) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`beneficiary_account_user_id` IS NOT OLD.`beneficiary_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`kind` IS OLD.`kind`
 AND NEW.`slot_id` IS OLD.`slot_id`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`amount_minor` IS OLD.`amount_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`stripe_session_id` IS OLD.`stripe_session_id`
 AND NEW.`stripe_invoice_id` IS OLD.`stripe_invoice_id`
 AND NEW.`stripe_payment_intent_id` IS OLD.`stripe_payment_intent_id`
 AND NEW.`payment_url` IS OLD.`payment_url`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`beneficiary_account_user_id` IS CASE WHEN OLD.`beneficiary_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`beneficiary_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`beneficiary_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Immutable order terms'); END;
--> statement-breakpoint
CREATE TRIGGER billing_slot_terms_immutable BEFORE UPDATE ON billing_availability
 WHEN (NEW.id<>OLD.id OR NEW.instructor_account_user_id<>OLD.instructor_account_user_id OR NEW.title<>OLD.title OR NEW.starts_at<>OLD.starts_at OR NEW.ends_at<>OLD.ends_at OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`instructor_account_user_id` IS NOT OLD.`instructor_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`starts_at` IS OLD.`starts_at`
 AND NEW.`ends_at` IS OLD.`ends_at`
 AND NEW.`amount_minor` IS OLD.`amount_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`active` IS OLD.`active`
 AND NEW.`instructor_account_user_id` IS CASE WHEN OLD.`instructor_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`instructor_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`instructor_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Immutable availability terms'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_memberships_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`invitation_id`,`user_email`,`role`,`status` ON `channel_memberships`
WHEN ((NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
	OR NOT EXISTS (
		SELECT 1 FROM `channel_invitations`
		WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id` AND (`invited_email` = NEW.`user_email` OR (NEW.`user_email`='' AND EXISTS(SELECT 1 FROM account_identity_bindings b WHERE b.table_name='channel_invitations' AND b.record_id=NEW.`invitation_id` AND b.account_user_id=NEW.`account_user_id` AND b.evidence_reference<>'')))
			AND `role` = NEW.`role`
			AND ((NEW.`status` = 'invited' AND `status` = 'pending')
				OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted'))
	)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'trigger:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `channel_audit_events_no_update`
BEFORE UPDATE ON `channel_audit_events`
WHEN (
 NEW.`id` IS NOT OLD.`id`
 OR NEW.`organization_id` IS NOT OLD.`organization_id`
 OR NEW.`channel_id` IS NOT OLD.`channel_id`
 OR NEW.`actor_role` IS NOT OLD.`actor_role`
 OR NEW.`action` IS NOT OLD.`action`
 OR NEW.`entity_type` IS NOT OLD.`entity_type`
 OR NEW.`entity_id` IS NOT OLD.`entity_id`
 OR NEW.`request_id` IS NOT OLD.`request_id`
 OR NEW.`payload_json` IS NOT OLD.`payload_json`
 OR NEW.`payload_sha256` IS NOT OLD.`payload_sha256`
 OR NEW.`occurred_at` IS NOT OLD.`occurred_at`
 OR NEW.`created_at` IS NOT OLD.`created_at`
 OR (NEW.`actor_email` IS OLD.`actor_email` AND NEW.`actor_account_user_id` IS OLD.`actor_account_user_id`)
 OR NOT EXISTS (
  SELECT 1 FROM account_deletions d
  WHERE d.clerk_deleted_at IS NOT NULL
   AND d.purged_at IS NULL
   AND julianday(d.purge_after) <= julianday('now')
   AND (d.redaction_user_id GLOB 'trigger:user_deleted_*')
   AND d.redaction_email = d.redaction_user_id || '@deleted.invalid'
   AND NEW.`actor_email` IS CASE
    WHEN OLD.`actor_email` = d.account_user_id THEN d.redaction_user_id
    WHEN d.email <> '' AND OLD.`actor_email` = d.email THEN d.redaction_email
    ELSE OLD.`actor_email`
   END
   AND NEW.`actor_account_user_id` IS CASE
    WHEN OLD.`actor_account_user_id` = d.account_user_id THEN d.redaction_user_id
    WHEN d.email <> '' AND OLD.`actor_account_user_id` = d.email THEN d.redaction_email
    ELSE OLD.`actor_account_user_id`
   END
 )
)
BEGIN SELECT RAISE(ABORT, 'channel audit events are immutable'); END;
--> statement-breakpoint
SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check) THEN '{}' ELSE 'invalid references' END);
