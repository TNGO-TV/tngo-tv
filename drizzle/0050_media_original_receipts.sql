-- Independent originals are private R2 objects. No legacy provider-only row is promoted.
CREATE TABLE media_original_uploads (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL REFERENCES organizations(id),
 scope_kind TEXT NOT NULL CHECK(scope_kind IN ('channel','course')),
 scope_id TEXT NOT NULL,
 actor TEXT NOT NULL,
 idempotency_key TEXT NOT NULL,
 request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64),
 filename TEXT NOT NULL, mime_type TEXT NOT NULL,
 byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 1 AND 21474836480),
 client_fingerprint_sha256 TEXT NOT NULL CHECK(length(client_fingerprint_sha256)=64),
 storage_key TEXT NOT NULL UNIQUE,
 multipart_id TEXT,
 part_size INTEGER NOT NULL CHECK(part_size=8388608),
 total_parts INTEGER NOT NULL CHECK(total_parts BETWEEN 1 AND 2560),
 status TEXT NOT NULL DEFAULT 'provisioning' CHECK(status IN ('provisioning','uploading','verifying','verified','quarantined')),
 object_etag TEXT,
 manifest_sha256 TEXT,
 verified_at TEXT,
 lease_token TEXT, lease_until TEXT,
 expires_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 UNIQUE(organization_id,actor,idempotency_key),
 CHECK(status <> 'verified' OR (object_etag IS NOT NULL AND length(manifest_sha256)=64 AND verified_at IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX media_original_scope_idx ON media_original_uploads(organization_id,scope_kind,scope_id,status);
--> statement-breakpoint
CREATE TABLE media_original_parts (
 original_id TEXT NOT NULL REFERENCES media_original_uploads(id),
 part_number INTEGER NOT NULL CHECK(part_number BETWEEN 1 AND 2560),
 byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 1 AND 8388608),
 etag TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 verified_at TEXT,
 PRIMARY KEY(original_id,part_number)
);
--> statement-breakpoint
CREATE TABLE media_original_receipts (
 original_id TEXT PRIMARY KEY NOT NULL REFERENCES media_original_uploads(id),
 organization_id TEXT NOT NULL REFERENCES organizations(id),
 scope_kind TEXT NOT NULL, scope_id TEXT NOT NULL, actor TEXT NOT NULL,
 storage_key TEXT NOT NULL UNIQUE, object_etag TEXT NOT NULL,
 byte_size INTEGER NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL,
 checksum_algorithm TEXT NOT NULL CHECK(checksum_algorithm='sha256_part_manifest_v1'),
 checksum TEXT NOT NULL CHECK(length(checksum)=64),
 provenance TEXT NOT NULL CHECK(provenance='authenticated_browser_original'),
 verified_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER media_original_identity_guard BEFORE UPDATE ON media_original_uploads
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.scope_kind IS NOT OLD.scope_kind
 OR NEW.scope_id IS NOT OLD.scope_id OR NEW.actor IS NOT OLD.actor OR NEW.idempotency_key IS NOT OLD.idempotency_key
 OR NEW.request_sha256 IS NOT OLD.request_sha256 OR NEW.filename IS NOT OLD.filename OR NEW.mime_type IS NOT OLD.mime_type
 OR NEW.byte_size IS NOT OLD.byte_size OR NEW.client_fingerprint_sha256 IS NOT OLD.client_fingerprint_sha256
 OR NEW.storage_key IS NOT OLD.storage_key OR NEW.part_size IS NOT OLD.part_size OR NEW.total_parts IS NOT OLD.total_parts
 OR (OLD.multipart_id IS NOT NULL AND NEW.multipart_id IS NOT OLD.multipart_id)
 OR (OLD.status='verified' AND (NEW.status IS NOT OLD.status OR NEW.object_etag IS NOT OLD.object_etag
 OR NEW.manifest_sha256 IS NOT OLD.manifest_sha256 OR NEW.verified_at IS NOT OLD.verified_at))
BEGIN SELECT RAISE(ABORT,'original identity and verified evidence are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_part_identity_guard BEFORE UPDATE ON media_original_parts
WHEN NEW.original_id IS NOT OLD.original_id OR NEW.part_number IS NOT OLD.part_number OR NEW.byte_size IS NOT OLD.byte_size
 OR NEW.etag IS NOT OLD.etag OR NEW.sha256 IS NOT OLD.sha256 OR (OLD.verified_at IS NOT NULL AND NEW.verified_at IS NOT OLD.verified_at)
BEGIN SELECT RAISE(ABORT,'original part evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_part_scope BEFORE INSERT ON media_original_parts
WHEN NOT EXISTS(SELECT 1 FROM media_original_uploads u WHERE u.id=NEW.original_id AND u.status='uploading'
 AND NEW.part_number<=u.total_parts AND NEW.byte_size=min(u.part_size,u.byte_size-(NEW.part_number-1)*u.part_size))
BEGIN SELECT RAISE(ABORT,'original part scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_receipt_scope BEFORE INSERT ON media_original_receipts
WHEN NOT EXISTS(SELECT 1 FROM media_original_uploads u WHERE u.id=NEW.original_id AND u.status='verified'
 AND u.organization_id=NEW.organization_id AND u.scope_kind=NEW.scope_kind AND u.scope_id=NEW.scope_id AND u.actor=NEW.actor
 AND u.storage_key=NEW.storage_key AND u.object_etag=NEW.object_etag AND u.byte_size=NEW.byte_size
 AND u.filename=NEW.filename AND u.mime_type=NEW.mime_type AND u.manifest_sha256=NEW.checksum AND u.verified_at=NEW.verified_at)
BEGIN SELECT RAISE(ABORT,'original receipt must match verified bytes'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_receipt_no_update BEFORE UPDATE ON media_original_receipts
BEGIN SELECT RAISE(ABORT,'original receipt is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_receipt_no_delete BEFORE DELETE ON media_original_receipts
BEGIN SELECT RAISE(ABORT,'original receipt cannot be deleted'); END;
--> statement-breakpoint
CREATE TABLE media_original_deliveries (
 id TEXT PRIMARY KEY NOT NULL, original_id TEXT NOT NULL REFERENCES media_original_receipts(original_id),
 organization_id TEXT NOT NULL REFERENCES organizations(id), asset_id TEXT NOT NULL,
 provider TEXT NOT NULL CHECK(provider IN ('cloudflare_stream','mux','bunny_stream','aws_mediaconvert')),
 status TEXT NOT NULL CHECK(status IN ('submitting','accepted','unconfirmed')),
 provider_asset_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 UNIQUE(asset_id,provider)
);
--> statement-breakpoint
CREATE TRIGGER media_original_delivery_scope BEFORE INSERT ON media_original_deliveries
WHEN NOT EXISTS(SELECT 1 FROM media_original_receipts r WHERE r.original_id=NEW.original_id AND r.organization_id=NEW.organization_id)
BEGIN SELECT RAISE(ABORT,'original delivery tenant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_delivery_identity BEFORE UPDATE ON media_original_deliveries
WHEN NEW.id IS NOT OLD.id OR NEW.original_id IS NOT OLD.original_id OR NEW.organization_id IS NOT OLD.organization_id
 OR NEW.asset_id IS NOT OLD.asset_id OR NEW.provider IS NOT OLD.provider
 OR (OLD.provider_asset_id IS NOT NULL AND NEW.provider_asset_id IS NOT OLD.provider_asset_id)
BEGIN SELECT RAISE(ABORT,'original delivery identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER media_original_verified_part_no_delete BEFORE DELETE ON media_original_parts
WHEN EXISTS(SELECT 1 FROM media_original_uploads u WHERE u.id=OLD.original_id AND u.status IN ('verifying','verified'))
BEGIN SELECT RAISE(ABORT,'verified original part evidence cannot be deleted'); END;
