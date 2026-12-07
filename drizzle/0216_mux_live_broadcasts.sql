-- Live broadcasts move from Cloudflare Stream to Mux, TNGO's only video host.
-- Provider-neutral column names, and capture sessions accept Mux live stream ids (not
-- Stream's fixed 32-character uids). Production holds no broadcast or capture rows, so the
-- two capture tables are recreated with the same rules; their triggers are restated below.
ALTER TABLE broadcast_events RENAME COLUMN cloudflare_input_id TO provider_input_id;
--> statement-breakpoint
ALTER TABLE broadcast_event_destinations RENAME COLUMN cloudflare_output_id TO provider_output_id;
--> statement-breakpoint
DROP TABLE broadcast_capture_control_attempts;
--> statement-breakpoint
DROP TABLE broadcast_capture_receipts;
--> statement-breakpoint
DROP TABLE broadcast_capture_sessions;
--> statement-breakpoint
CREATE TABLE broadcast_capture_sessions (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL CHECK(organization_id='org_tngo'),
 channel_id TEXT NOT NULL CHECK(channel_id='channel_tngo_originals'),
 event_id TEXT NOT NULL REFERENCES broadcast_events(id) ON DELETE RESTRICT,
 start_claim_id TEXT NOT NULL REFERENCES broadcast_operation_claims(id) ON DELETE RESTRICT,
 start_claim_key TEXT NOT NULL, start_claim_sha256 TEXT NOT NULL,
 start_claim_event_version INTEGER NOT NULL CHECK(start_claim_event_version>0),
 initiated_by TEXT NOT NULL, idempotency_key TEXT NOT NULL, request_sha256 TEXT NOT NULL,
 source_event_version INTEGER NOT NULL CHECK(source_event_version>0),
 provider_input_id TEXT NOT NULL CHECK(length(provider_input_id) BETWEEN 10 AND 80),
 ingest_secret_id TEXT NOT NULL REFERENCES channel_secret_versions(id) ON DELETE RESTRICT,
 ingest_secret_version INTEGER NOT NULL CHECK(ingest_secret_version>0),
 container TEXT NOT NULL CHECK(container IN ('video/x-flv','video/mp2t','video/x-matroska')),
 context_sha256 TEXT NOT NULL CHECK(length(context_sha256)=64),
 status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','capturing','interrupted','source_eof')),
 bound_event_version INTEGER NOT NULL CHECK(bound_event_version>0),
 lease_until TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 last_receipt_index INTEGER NOT NULL DEFAULT 0 CHECK(last_receipt_index>=0),
 next_segment INTEGER NOT NULL DEFAULT 1 CHECK(next_segment>0),
 retained_bytes INTEGER NOT NULL DEFAULT 0 CHECK(retained_bytes BETWEEN 0 AND 21474836480),
 acknowledged_bytes INTEGER NOT NULL DEFAULT 0 CHECK(acknowledged_bytes>=0 AND acknowledged_bytes<=retained_bytes),
 receipt_head_sha256 TEXT NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CHECK(length(id)=36 AND length(start_claim_sha256)=64 AND length(request_sha256)=64 AND length(receipt_head_sha256)=64),
 UNIQUE(event_id,start_claim_id),
 UNIQUE(organization_id,initiated_by,idempotency_key)
);
--> statement-breakpoint
CREATE UNIQUE INDEX broadcast_capture_event_active_unique ON broadcast_capture_sessions(event_id) WHERE status IN ('reserved','capturing');
--> statement-breakpoint
CREATE TABLE broadcast_capture_receipts (
 session_id TEXT NOT NULL REFERENCES broadcast_capture_sessions(id) ON DELETE RESTRICT,
 receipt_index INTEGER NOT NULL CHECK(receipt_index>0),
 session_version INTEGER NOT NULL CHECK(session_version>0),
 event_version INTEGER NOT NULL CHECK(event_version>0),
 kind TEXT NOT NULL CHECK(kind IN ('capture_started','original_segment','forward_acknowledged','source_eof','interrupted')),
 mode TEXT NOT NULL CHECK(mode IN ('live','recovery')),
 previous_sha256 TEXT NOT NULL CHECK(length(previous_sha256)=64),
 receipt_sha256 TEXT NOT NULL CHECK(length(receipt_sha256)=64),
 body_json TEXT NOT NULL CHECK(json_valid(body_json) AND length(body_json)<=8192),
 result_status TEXT NOT NULL CHECK(result_status IN ('capturing','interrupted','source_eof')),
 next_segment INTEGER NOT NULL CHECK(next_segment>0),
 retained_bytes INTEGER NOT NULL CHECK(retained_bytes BETWEEN 0 AND 21474836480),
 acknowledged_bytes INTEGER NOT NULL CHECK(acknowledged_bytes>=0 AND acknowledged_bytes<=retained_bytes),
 observed_by TEXT NOT NULL, observed_at TEXT NOT NULL,
 PRIMARY KEY(session_id,receipt_index), UNIQUE(session_id,receipt_sha256),
 CHECK(json_extract(body_json,'$.kind')=kind),
 CHECK(json_extract(body_json,'$.previousReceiptSha256')=previous_sha256),
 CHECK(json_extract(body_json,'$.receiptSha256')=receipt_sha256),
 CHECK((kind='source_eof' AND result_status='source_eof') OR
       (kind<>'source_eof' AND result_status=CASE WHEN mode='recovery' OR kind='interrupted' THEN 'interrupted' ELSE 'capturing' END))
);
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_session_insert_guard BEFORE INSERT ON broadcast_capture_sessions
WHEN NEW.status<>'reserved' OR NEW.version<>1 OR NEW.last_receipt_index<>0 OR NEW.next_segment<>1
 OR NEW.retained_bytes<>0 OR NEW.acknowledged_bytes<>0
 OR NEW.receipt_head_sha256<>'0000000000000000000000000000000000000000000000000000000000000000'
 OR NOT EXISTS(
   SELECT 1 FROM broadcast_events e
   JOIN channels c ON c.id=e.channel_id AND c.organization_id=e.organization_id
   JOIN broadcast_operation_claims o ON o.id=NEW.start_claim_id AND o.event_id=e.id AND o.organization_id=e.organization_id
   JOIN channel_secret_versions k ON k.id=e.ingest_secret_id AND k.organization_id=e.organization_id AND k.channel_id=e.channel_id
   JOIN organization_memberships m ON m.organization_id=e.organization_id AND m.user_email=NEW.initiated_by
   WHERE e.id=NEW.event_id AND e.organization_id=NEW.organization_id AND e.channel_id=NEW.channel_id
    AND c.slug='tngo-originals' AND c.channel_type='platform' AND c.publishing_status='active'
    AND e.source_type='live_encoder' AND e.version=NEW.source_event_version AND e.version=NEW.bound_event_version
    AND e.provider_input_id=NEW.provider_input_id AND e.ingest_secret_id=NEW.ingest_secret_id AND e.ingest_secret_version=NEW.ingest_secret_version
    AND k.subject_type='live_event' AND k.subject_id=e.id AND k.purpose='live_ingest_key'
    AND k.secret_version=NEW.ingest_secret_version AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL AND (k.expires_at IS NULL OR k.expires_at>NEW.created_at)
    AND m.role IN ('owner','platform_owner') AND m.status='active'
    AND o.action='start' AND o.created_by=NEW.initiated_by
    AND o.idempotency_key=NEW.start_claim_key AND o.request_sha256=NEW.start_claim_sha256 AND o.expected_event_version=NEW.start_claim_event_version
    AND ((e.status='starting' AND o.outcome_status='claimed' AND e.active_operation_key=o.idempotency_key AND e.active_operation_action='start' AND e.active_operation_from_version=o.expected_event_version AND e.version=o.expected_event_version+1)
      OR (e.status='forwarding' AND o.outcome_status='completed' AND e.active_operation_key IS NULL))
    AND NOT EXISTS(SELECT 1 FROM broadcast_operation_claims newer WHERE newer.event_id=e.id AND newer.action='start' AND newer.id<>o.id AND newer.expected_event_version>=o.expected_event_version))
BEGIN SELECT RAISE(ABORT,'broadcast capture current ownership mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_session_update_guard BEFORE UPDATE ON broadcast_capture_sessions
WHEN NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.channel_id<>OLD.channel_id
 OR NEW.event_id<>OLD.event_id OR NEW.start_claim_id<>OLD.start_claim_id OR NEW.start_claim_key<>OLD.start_claim_key
 OR NEW.start_claim_sha256<>OLD.start_claim_sha256 OR NEW.start_claim_event_version<>OLD.start_claim_event_version OR NEW.initiated_by<>OLD.initiated_by
 OR NEW.idempotency_key<>OLD.idempotency_key OR NEW.request_sha256<>OLD.request_sha256
 OR NEW.source_event_version<>OLD.source_event_version OR NEW.provider_input_id<>OLD.provider_input_id
 OR NEW.ingest_secret_id<>OLD.ingest_secret_id OR NEW.ingest_secret_version<>OLD.ingest_secret_version
 OR NEW.container<>OLD.container OR NEW.context_sha256<>OLD.context_sha256 OR NEW.created_at<>OLD.created_at
 OR NEW.version<>OLD.version+1 OR NEW.last_receipt_index<OLD.last_receipt_index
 OR NEW.next_segment<OLD.next_segment OR NEW.retained_bytes<OLD.retained_bytes OR NEW.acknowledged_bytes<OLD.acknowledged_bytes
 OR (OLD.status='source_eof' AND NEW.status<>'source_eof')
 OR (OLD.status='interrupted' AND NEW.status NOT IN ('interrupted','source_eof'))
 OR (NEW.last_receipt_index=OLD.last_receipt_index AND
      (NEW.receipt_head_sha256<>OLD.receipt_head_sha256 OR NEW.next_segment<>OLD.next_segment
       OR NEW.retained_bytes<>OLD.retained_bytes OR NEW.acknowledged_bytes<>OLD.acknowledged_bytes
       OR NEW.status NOT IN (OLD.status,'interrupted')))
 OR (NEW.last_receipt_index<>OLD.last_receipt_index AND NOT EXISTS(
   SELECT 1 FROM broadcast_capture_receipts r WHERE r.session_id=OLD.id AND r.receipt_index=OLD.last_receipt_index+1
    AND r.receipt_index=NEW.last_receipt_index AND r.session_version=OLD.version AND r.previous_sha256=OLD.receipt_head_sha256
    AND r.receipt_sha256=NEW.receipt_head_sha256 AND r.next_segment=NEW.next_segment
    AND r.retained_bytes=NEW.retained_bytes AND r.acknowledged_bytes=NEW.acknowledged_bytes AND r.result_status=NEW.status))
BEGIN SELECT RAISE(ABORT,'broadcast capture identity progress or version mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_session_delete_guard BEFORE DELETE ON broadcast_capture_sessions
BEGIN SELECT RAISE(ABORT,'broadcast capture history retained'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_receipt_insert_guard BEFORE INSERT ON broadcast_capture_receipts
WHEN NOT EXISTS(
 SELECT 1 FROM broadcast_capture_sessions s
 JOIN broadcast_events e ON e.id=s.event_id AND e.organization_id=s.organization_id AND e.channel_id=s.channel_id
 JOIN organization_memberships m ON m.organization_id=s.organization_id AND m.user_email=NEW.observed_by
 WHERE s.id=NEW.session_id AND s.version=NEW.session_version AND s.status<>'source_eof'
  AND m.status='active' AND m.role IN ('owner','platform_owner')
  AND NEW.receipt_index=s.last_receipt_index+1 AND NEW.previous_sha256=s.receipt_head_sha256
  AND NEW.retained_bytes>=s.retained_bytes AND NEW.acknowledged_bytes>=s.acknowledged_bytes
  AND NEW.next_segment>=s.next_segment
  AND (NEW.mode='recovery' OR (s.status IN ('reserved','capturing') AND s.initiated_by=NEW.observed_by AND s.lease_until>NEW.observed_at
    AND e.version=NEW.event_version AND e.provider_input_id=s.provider_input_id AND e.ingest_secret_id=s.ingest_secret_id AND e.ingest_secret_version=s.ingest_secret_version
    AND EXISTS(SELECT 1 FROM channels c WHERE c.id=s.channel_id AND c.organization_id=s.organization_id AND c.slug='tngo-originals' AND c.channel_type='platform' AND c.publishing_status='active')
    AND EXISTS(SELECT 1 FROM channel_secret_versions k WHERE k.id=s.ingest_secret_id AND k.secret_version=s.ingest_secret_version AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL AND (k.expires_at IS NULL OR k.expires_at>NEW.observed_at))
    AND EXISTS(SELECT 1 FROM broadcast_operation_claims o WHERE o.id=s.start_claim_id AND o.event_id=e.id AND o.organization_id=e.organization_id
       AND o.action='start' AND o.created_by=s.initiated_by AND o.idempotency_key=s.start_claim_key AND o.request_sha256=s.start_claim_sha256 AND o.expected_event_version=s.start_claim_event_version
       AND ((e.status='starting' AND o.outcome_status='claimed' AND e.active_operation_key=o.idempotency_key AND e.active_operation_action='start' AND e.active_operation_from_version=o.expected_event_version AND e.version=o.expected_event_version+1)
         OR (e.status='forwarding' AND o.outcome_status='completed' AND e.active_operation_key IS NULL))
       AND NOT EXISTS(SELECT 1 FROM broadcast_operation_claims newer WHERE newer.event_id=e.id AND newer.action='start' AND newer.id<>o.id AND newer.expected_event_version>=o.expected_event_version)))))
BEGIN SELECT RAISE(ABORT,'broadcast capture receipt ownership or sequence mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_receipt_advance AFTER INSERT ON broadcast_capture_receipts
BEGIN
 UPDATE broadcast_capture_sessions SET
  status=NEW.result_status,version=version+1,last_receipt_index=NEW.receipt_index,
  next_segment=NEW.next_segment,retained_bytes=NEW.retained_bytes,acknowledged_bytes=NEW.acknowledged_bytes,
  receipt_head_sha256=NEW.receipt_sha256,bound_event_version=NEW.event_version,updated_at=NEW.observed_at
 WHERE id=NEW.session_id AND version=NEW.session_version;
END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_receipt_update_guard BEFORE UPDATE ON broadcast_capture_receipts
BEGIN SELECT RAISE(ABORT,'broadcast capture receipt immutable'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_receipt_delete_guard BEFORE DELETE ON broadcast_capture_receipts
BEGIN SELECT RAISE(ABORT,'broadcast capture receipt retained'); END;
--> statement-breakpoint
-- Media allocation from Command; source-only until integrated/rehearsed.
CREATE TABLE broadcast_capture_control_attempts (
 session_id TEXT PRIMARY KEY NOT NULL REFERENCES broadcast_capture_sessions(id) ON DELETE RESTRICT,
 event_id TEXT NOT NULL REFERENCES broadcast_events(id) ON DELETE RESTRICT,
 start_claim_id TEXT NOT NULL REFERENCES broadcast_operation_claims(id) ON DELETE RESTRICT,
 event_version INTEGER NOT NULL CHECK(event_version>0),
 receipt_index INTEGER NOT NULL CHECK(receipt_index>0),
 receipt_sha256 TEXT NOT NULL CHECK(length(receipt_sha256)=64),
 initiated_by TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed','uncertain')),
 created_at TEXT NOT NULL, completed_at TEXT,
 CHECK((status='pending' AND completed_at IS NULL) OR (status<>'pending' AND completed_at IS NOT NULL))
);
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_control_insert_guard BEFORE INSERT ON broadcast_capture_control_attempts
WHEN NEW.status<>'pending' OR NEW.completed_at IS NOT NULL OR NOT EXISTS(
 SELECT 1 FROM broadcast_capture_sessions s JOIN broadcast_events e ON e.id=s.event_id
 JOIN broadcast_operation_claims c ON c.id=s.start_claim_id
 JOIN broadcast_capture_receipts r ON r.session_id=s.id AND r.receipt_index=s.last_receipt_index
 JOIN organization_memberships m ON m.organization_id=s.organization_id AND m.user_email=s.initiated_by
 WHERE s.id=NEW.session_id AND s.event_id=NEW.event_id AND s.start_claim_id=NEW.start_claim_id AND s.initiated_by=NEW.initiated_by
 AND s.status='capturing' AND s.lease_until>NEW.created_at AND r.kind='original_segment'
 AND s.retained_bytes>s.acknowledged_bytes AND s.receipt_head_sha256=NEW.receipt_sha256 AND s.last_receipt_index=NEW.receipt_index
 AND r.receipt_sha256=NEW.receipt_sha256 AND r.mode='live'
 AND e.version=NEW.event_version AND e.status='starting' AND e.active_operation_key=s.start_claim_key
 AND e.active_operation_action='start' AND e.active_operation_from_version=s.start_claim_event_version
 AND e.provider_input_id=s.provider_input_id AND e.ingest_secret_id=s.ingest_secret_id AND e.ingest_secret_version=s.ingest_secret_version
 AND c.outcome_status='claimed' AND c.action='start' AND c.idempotency_key=s.start_claim_key AND c.request_sha256=s.start_claim_sha256
 AND c.expected_event_version=s.start_claim_event_version AND c.created_by=s.initiated_by
 AND m.status='active' AND m.role IN ('owner','platform_owner')
 AND EXISTS(SELECT 1 FROM channels ch WHERE ch.id=s.channel_id AND ch.organization_id=s.organization_id AND ch.publishing_status='active')
 AND EXISTS(SELECT 1 FROM channel_secret_versions k WHERE k.id=s.ingest_secret_id AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL AND (k.expires_at IS NULL OR k.expires_at>NEW.created_at))
)
BEGIN SELECT RAISE(ABORT,'capture control binding lost'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_control_update_guard BEFORE UPDATE ON broadcast_capture_control_attempts
WHEN NEW.session_id<>OLD.session_id OR NEW.event_id<>OLD.event_id OR NEW.start_claim_id<>OLD.start_claim_id
 OR NEW.event_version<>OLD.event_version OR NEW.receipt_index<>OLD.receipt_index OR NEW.receipt_sha256<>OLD.receipt_sha256
 OR NEW.initiated_by<>OLD.initiated_by OR NEW.created_at<>OLD.created_at OR OLD.status<>'pending'
 OR NEW.status NOT IN ('completed','uncertain') OR NEW.completed_at IS NULL
 OR (NEW.status='completed' AND NOT EXISTS(SELECT 1 FROM broadcast_events e JOIN organization_memberships m ON m.organization_id=e.organization_id AND m.user_email=NEW.initiated_by
   WHERE e.id=NEW.event_id AND e.status='forwarding' AND e.version=NEW.event_version+1 AND m.status='active' AND m.role IN ('owner','platform_owner')))
BEGIN SELECT RAISE(ABORT,'capture control immutable or stale'); END;
--> statement-breakpoint
CREATE TRIGGER broadcast_capture_control_delete_guard BEFORE DELETE ON broadcast_capture_control_attempts
BEGIN SELECT RAISE(ABORT,'capture control history retained'); END;
