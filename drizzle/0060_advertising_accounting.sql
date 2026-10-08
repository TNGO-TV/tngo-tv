-- Immutable exact-review advertising contracts and native accounting observations.
-- This migration neither activates payments nor publishes advertising.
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
 CONSTRAINT advertising_contract_account CHECK(sponsor_account_user_id GLOB 'clerk:user_*' AND length(sponsor_account_user_id)<=200),
 CONSTRAINT advertising_contract_money CHECK(gross_minor>0 AND gross_minor<=9007199254740991 AND length(currency)=3 AND currency=upper(currency)),
 CONSTRAINT advertising_contract_hash CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*' AND length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT advertising_contract_json CHECK(json_valid(content_json) AND json_valid(mapping_json))
);
--> statement-breakpoint
CREATE INDEX advertising_contract_account_index ON advertising_accounting_contracts(sponsor_account_user_id,created_at,id);
--> statement-breakpoint
CREATE UNIQUE INDEX advertising_contract_review_unique ON advertising_accounting_contracts(message_id,message_version);
--> statement-breakpoint
CREATE TRIGGER advertising_contract_no_update BEFORE UPDATE ON advertising_accounting_contracts
BEGIN SELECT RAISE(ABORT,'Advertising contract identity and reviewed source are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER advertising_contract_no_delete BEFORE DELETE ON advertising_accounting_contracts
BEGIN SELECT RAISE(ABORT,'Advertising accounting evidence is retained'); END;
--> statement-breakpoint
CREATE TABLE advertising_accounting_observations (
 id TEXT PRIMARY KEY NOT NULL,
 contract_id TEXT NOT NULL REFERENCES advertising_accounting_contracts(id) ON DELETE RESTRICT,
 source_sha256 TEXT NOT NULL, mapping_sha256 TEXT NOT NULL, source_updated_at TEXT NOT NULL, observed_at TEXT NOT NULL,
 sequence INTEGER NOT NULL, gross_minor INTEGER NOT NULL, paid_minor INTEGER NOT NULL, refunded_minor INTEGER NOT NULL,
 disputed INTEGER NOT NULL, payment_state TEXT NOT NULL, observation_json TEXT NOT NULL, allocation_json TEXT NOT NULL,
 CONSTRAINT advertising_observation_sequence_unique UNIQUE(contract_id,sequence),
 CONSTRAINT advertising_observation_hash CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*' AND length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'),
 CONSTRAINT advertising_observation_money CHECK(gross_minor>0 AND gross_minor<=9007199254740991 AND paid_minor IN (0,gross_minor) AND refunded_minor BETWEEN 0 AND paid_minor AND disputed IN (0,1)),
 CONSTRAINT advertising_observation_state CHECK(payment_state IN ('pending','paid','partially_refunded','refunded','disputed') AND sequence>0),
 CONSTRAINT advertising_observation_json CHECK(json_valid(observation_json) AND json_valid(allocation_json))
);
--> statement-breakpoint
CREATE TRIGGER advertising_observation_guard BEFORE INSERT ON advertising_accounting_observations
WHEN NOT EXISTS(SELECT 1 FROM advertising_accounting_contracts c WHERE c.id=NEW.contract_id AND c.gross_minor=NEW.gross_minor AND c.mapping_sha256=NEW.mapping_sha256)
 OR NEW.sequence<>(SELECT coalesce(max(sequence),0)+1 FROM advertising_accounting_observations WHERE contract_id=NEW.contract_id)
 OR EXISTS(SELECT 1 FROM advertising_accounting_observations WHERE contract_id=NEW.contract_id AND (refunded_minor>NEW.refunded_minor OR paid_minor>NEW.paid_minor OR source_updated_at>NEW.source_updated_at))
BEGIN SELECT RAISE(ABORT,'Advertising observation cannot change scope or regress financial evidence'); END;
--> statement-breakpoint
CREATE TRIGGER advertising_observation_no_update BEFORE UPDATE ON advertising_accounting_observations
BEGIN SELECT RAISE(ABORT,'Advertising observations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER advertising_observation_no_delete BEFORE DELETE ON advertising_accounting_observations
BEGIN SELECT RAISE(ABORT,'Advertising observations are retained'); END;
