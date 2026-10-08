-- Owner-reviewed exact account/Instructor bindings. No native contact/type or action is created.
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
 CONSTRAINT instructor_booking_mapping_account CHECK(account_user_id GLOB 'clerk:user_*' AND length(account_user_id)<=200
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
CREATE INDEX instructor_booking_mapping_channel ON instructor_booking_mappings(instructor_channel_id,status,updated_at);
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
