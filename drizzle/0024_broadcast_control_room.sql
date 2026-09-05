CREATE TABLE IF NOT EXISTS broadcast_secret_subjects (
 id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, channel_id TEXT NOT NULL,
 subject_type TEXT NOT NULL, purpose TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
 FOREIGN KEY(channel_id) REFERENCES channels(id) ON DELETE RESTRICT,
 CHECK(organization_id='org_tngo' AND channel_id='channel_tngo_originals'),
 CHECK(subject_type='distribution_destination' AND purpose='rtmp_stream_key')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS broadcast_destinations (
 id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, channel_id TEXT NOT NULL,
 provider TEXT NOT NULL, name TEXT NOT NULL, rtmps_url_redacted TEXT NOT NULL,
 secret_id TEXT NOT NULL, secret_version INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'disabled',
 policy_acknowledged INTEGER NOT NULL DEFAULT 0, configuration_version INTEGER NOT NULL DEFAULT 1, forwarding_event_id TEXT, active_event_id TEXT, active_operation_key TEXT,
 version INTEGER NOT NULL DEFAULT 1, created_by TEXT NOT NULL, updated_by TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 FOREIGN KEY(channel_id) REFERENCES channels(id) ON DELETE RESTRICT,
 FOREIGN KEY(secret_id) REFERENCES channel_secret_versions(id) ON DELETE RESTRICT,
 CHECK(provider IN ('youtube','instagram','x')), CHECK(status IN ('disabled','provisioning','prepared','forwarding','stop_pending','error','revoked')),
 CHECK(version > 0 AND configuration_version > 0 AND secret_version > 0), CHECK(policy_acknowledged IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS broadcast_destination_provider_unique ON broadcast_destinations(organization_id,channel_id,provider) WHERE status <> 'revoked';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS broadcast_events (
 id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, channel_id TEXT NOT NULL,
 title TEXT NOT NULL, source_type TEXT NOT NULL, programme_id TEXT, scheduled_for TEXT,
 content_policy TEXT NOT NULL, cloudflare_input_id TEXT, ingest_secret_id TEXT, ingest_secret_version INTEGER,
 status TEXT NOT NULL DEFAULT 'draft', playout_ready INTEGER NOT NULL DEFAULT 0,
 destination_ids_json TEXT NOT NULL DEFAULT '[]', create_idempotency_key TEXT NOT NULL,
 create_request_sha256 TEXT NOT NULL, active_operation_key TEXT, active_operation_action TEXT,
 active_operation_from_version INTEGER, provider_allocation_key TEXT, provider_evidence_at TEXT,
 version INTEGER NOT NULL DEFAULT 1, created_by TEXT NOT NULL, updated_by TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 FOREIGN KEY(channel_id) REFERENCES channels(id) ON DELETE RESTRICT,
 FOREIGN KEY(ingest_secret_id) REFERENCES channel_secret_versions(id) ON DELETE RESTRICT,
 CHECK(source_type IN ('live_encoder','prerecorded_programme')),
 CHECK(content_policy IN ('general','firearm_handling')),
 CHECK(status IN ('draft','awaiting_source','provisioning','prepared','armed','starting','forwarding','stop_pending','stopped','error')),
 CHECK(version > 0 AND playout_ready IN (0,1)), CHECK(length(create_request_sha256)=64),
 CHECK(json_valid(destination_ids_json) AND json_type(destination_ids_json)='array'),
 CHECK((active_operation_key IS NULL) = (active_operation_action IS NULL)),
 CHECK(source_type <> 'prerecorded_programme' OR status NOT IN ('armed','starting','forwarding') OR playout_ready=1),
 CHECK(status NOT IN ('armed','starting','forwarding','stop_pending') OR cloudflare_input_id IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS broadcast_event_retry_unique ON broadcast_events(organization_id,created_by,create_idempotency_key);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS broadcast_event_destinations (
 event_id TEXT NOT NULL, destination_id TEXT NOT NULL, destination_version INTEGER NOT NULL,
 secret_id TEXT NOT NULL, secret_version INTEGER NOT NULL, cloudflare_output_id TEXT,
 status TEXT NOT NULL DEFAULT 'disabled', operation_key TEXT, version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL, PRIMARY KEY(event_id,destination_id),
 FOREIGN KEY(event_id) REFERENCES broadcast_events(id) ON DELETE RESTRICT,
 FOREIGN KEY(destination_id) REFERENCES broadcast_destinations(id) ON DELETE RESTRICT,
 CHECK(status IN ('disabled','provisioning','uncertain','prepared','forwarding','stop_pending','error','revoked')),
 CHECK(version>0 AND destination_version>0 AND secret_version>0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS broadcast_operation_claims (
 id TEXT PRIMARY KEY NOT NULL, idempotency_key TEXT NOT NULL, organization_id TEXT NOT NULL,
 event_id TEXT NOT NULL, action TEXT NOT NULL, expected_event_version INTEGER NOT NULL,
 request_sha256 TEXT NOT NULL, outcome_status TEXT NOT NULL DEFAULT 'claimed',
 created_by TEXT NOT NULL, created_at TEXT NOT NULL, completed_at TEXT,
 FOREIGN KEY(event_id) REFERENCES broadcast_events(id) ON DELETE RESTRICT,
 CHECK(action IN ('prepare','arm','start','stop','reconcile')),
 CHECK(expected_event_version>0 AND length(request_sha256)=64),
 CHECK(outcome_status IN ('claimed','completed','failed','uncertain','stop_pending'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS broadcast_operation_retry_unique ON broadcast_operation_claims(organization_id,created_by,idempotency_key);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS broadcast_destination_insert_guard BEFORE INSERT ON broadcast_destinations
WHEN NEW.organization_id<>'org_tngo' OR NEW.channel_id<>'channel_tngo_originals'
 OR NOT EXISTS(SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.slug='tngo-originals' AND c.channel_type='platform')
 OR NOT EXISTS(SELECT 1 FROM channel_secret_versions s WHERE s.id=NEW.secret_id AND s.organization_id=NEW.organization_id AND s.channel_id=NEW.channel_id AND s.subject_type='distribution_destination' AND s.subject_id=NEW.id AND s.purpose='rtmp_stream_key' AND s.secret_version=NEW.secret_version AND s.destroyed_at IS NULL)
BEGIN SELECT RAISE(ABORT,'broadcast destination ownership mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS broadcast_destination_update_guard BEFORE UPDATE ON broadcast_destinations
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.channel_id<>OLD.channel_id OR NEW.provider<>OLD.provider OR NEW.configuration_version<>OLD.configuration_version OR NEW.secret_id<>OLD.secret_id OR NEW.secret_version<>OLD.secret_version OR NEW.version<>OLD.version+1
BEGIN SELECT RAISE(ABORT,'broadcast destination immutable or stale'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS broadcast_event_insert_guard BEFORE INSERT ON broadcast_events
WHEN NEW.organization_id<>'org_tngo' OR NEW.channel_id<>'channel_tngo_originals'
 OR NOT EXISTS(SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND c.slug='tngo-originals' AND c.channel_type='platform')
BEGIN SELECT RAISE(ABORT,'broadcast event ownership mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS broadcast_event_update_guard BEFORE UPDATE ON broadcast_events
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.channel_id<>OLD.channel_id
 OR NEW.source_type<>OLD.source_type OR NEW.programme_id IS NOT OLD.programme_id OR NEW.content_policy<>OLD.content_policy
 OR NEW.destination_ids_json<>OLD.destination_ids_json OR NEW.create_idempotency_key<>OLD.create_idempotency_key
 OR NEW.create_request_sha256<>OLD.create_request_sha256 OR NEW.version<>OLD.version+1
BEGIN SELECT RAISE(ABORT,'broadcast event immutable or stale'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS broadcast_association_insert_guard BEFORE INSERT ON broadcast_event_destinations
WHEN NOT EXISTS(SELECT 1 FROM broadcast_events e JOIN broadcast_destinations d ON d.id=NEW.destination_id WHERE e.id=NEW.event_id AND e.organization_id=d.organization_id AND e.channel_id=d.channel_id AND d.configuration_version=NEW.destination_version AND d.secret_id=NEW.secret_id AND d.secret_version=NEW.secret_version AND d.status<>'revoked')
BEGIN SELECT RAISE(ABORT,'broadcast association ownership mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS broadcast_association_update_guard BEFORE UPDATE ON broadcast_event_destinations
WHEN NEW.event_id<>OLD.event_id OR NEW.destination_id<>OLD.destination_id OR NEW.destination_version<>OLD.destination_version OR NEW.secret_id<>OLD.secret_id OR NEW.secret_version<>OLD.secret_version OR NEW.version<>OLD.version+1
BEGIN SELECT RAISE(ABORT,'broadcast association immutable or stale'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS channel_social_links_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER channel_social_links_tenant_insert BEFORE INSERT ON channel_social_links
WHEN NOT EXISTS(SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND (c.channel_type='manufacturer' OR (c.id='channel_tngo_originals' AND c.slug='tngo-originals' AND c.channel_type='platform')))
BEGIN SELECT RAISE(ABORT,'channel social link workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS channel_social_links_tenant_update;
--> statement-breakpoint
CREATE TRIGGER channel_social_links_tenant_update BEFORE UPDATE ON channel_social_links
WHEN NEW.organization_id<>OLD.organization_id OR NEW.channel_id<>OLD.channel_id OR NOT EXISTS(SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND (c.channel_type='manufacturer' OR (c.id='channel_tngo_originals' AND c.slug='tngo-originals' AND c.channel_type='platform')))
BEGIN SELECT RAISE(ABORT,'channel social link workspace mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS channel_secret_versions_tenant_insert;
--> statement-breakpoint
CREATE TRIGGER channel_secret_versions_tenant_insert BEFORE INSERT ON channel_secret_versions
WHEN NOT EXISTS(SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.organization_id=NEW.organization_id AND (c.channel_type='manufacturer' OR (c.id='channel_tngo_originals' AND c.slug='tngo-originals' AND c.channel_type='platform')))
 OR (NEW.channel_id='channel_tngo_originals' AND NOT ((NEW.subject_type='distribution_destination' AND NEW.purpose='rtmp_stream_key' AND EXISTS(SELECT 1 FROM broadcast_secret_subjects b WHERE b.id=NEW.subject_id AND b.organization_id=NEW.organization_id AND b.channel_id=NEW.channel_id AND b.subject_type=NEW.subject_type AND b.purpose=NEW.purpose)) OR (NEW.subject_type='live_event' AND NEW.purpose='live_ingest_key' AND EXISTS(SELECT 1 FROM broadcast_events e WHERE e.id=NEW.subject_id AND e.organization_id=NEW.organization_id AND e.channel_id=NEW.channel_id))))
 OR (NEW.channel_id<>'channel_tngo_originals' AND ((NEW.subject_type='distribution_connection' AND (NEW.purpose<>'oauth_token_bundle' OR NOT EXISTS(SELECT 1 FROM channel_distribution_connections WHERE id=NEW.subject_id AND organization_id=NEW.organization_id AND channel_id=NEW.channel_id))) OR (NEW.subject_type='distribution_destination' AND (NEW.purpose<>'rtmp_stream_key' OR NOT EXISTS(SELECT 1 FROM channel_distribution_destinations WHERE id=NEW.subject_id AND organization_id=NEW.organization_id AND channel_id=NEW.channel_id))) OR (NEW.subject_type='oauth_state' AND (NEW.purpose<>'pkce_verifier' OR NOT EXISTS(SELECT 1 FROM channel_oauth_states WHERE id=NEW.subject_id AND organization_id=NEW.organization_id AND channel_id=NEW.channel_id))) OR (NEW.subject_type='live_event' AND (NEW.purpose<>'live_ingest_key' OR NOT EXISTS(SELECT 1 FROM live_events WHERE id=NEW.subject_id AND organization_id=NEW.organization_id AND channel_id=NEW.channel_id)))))
BEGIN SELECT RAISE(ABORT,'channel secret tenant or subject mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS channel_social_links_platform_owner_public_insert BEFORE INSERT ON channel_social_links
WHEN NEW.channel_id='channel_tngo_originals' AND NEW.visibility='public' AND NOT EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=NEW.organization_id AND m.user_email=NEW.created_by AND m.status='active' AND m.role IN ('owner','platform_owner'))
BEGIN SELECT RAISE(ABORT,'platform social publication requires active owner'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS channel_social_links_platform_owner_public_update BEFORE UPDATE OF visibility,profile_url ON channel_social_links
WHEN NEW.channel_id='channel_tngo_originals' AND NEW.visibility='public' AND NOT EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=NEW.organization_id AND m.user_email=NEW.updated_by AND m.status='active' AND m.role IN ('owner','platform_owner'))
BEGIN SELECT RAISE(ABORT,'platform social publication requires active owner'); END;
