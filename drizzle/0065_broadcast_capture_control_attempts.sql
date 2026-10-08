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
 AND e.cloudflare_input_id=s.provider_input_id AND e.ingest_secret_id=s.ingest_secret_id AND e.ingest_secret_version=s.ingest_secret_version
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
