CREATE TABLE `academy_media_screenings` (
	`upload_id` text PRIMARY KEY NOT NULL,
	`asset_id` text NOT NULL,
	`provider_asset_id` text NOT NULL,
	`media_version` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`provider` text DEFAULT 'cloudflare_stream_identity' NOT NULL,
	`job_id` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`lease_until` text,
	`findings_json` text DEFAULT '[]' NOT NULL,
	`last_error` text,
	`decision` text,
	`decided_by` text,
	`decision_notes` text,
	`decided_at` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`upload_id`) REFERENCES `academy_media_uploads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "academy_screening_status_check" CHECK("academy_media_screenings"."status" IN ('pending','running','retry_wait','manual_required','blocked','failed')),
	CONSTRAINT "academy_screening_attempts_check" CHECK("academy_media_screenings"."attempts" BETWEEN 0 AND 3),
	CONSTRAINT "academy_screening_findings_check" CHECK(json_valid("academy_media_screenings"."findings_json")),
	CONSTRAINT "academy_screening_decision_check" CHECK("academy_media_screenings"."decision" IS NULL OR ("academy_media_screenings"."decision" IN ('approve','reject') AND "academy_media_screenings"."decided_by" IS NOT NULL AND "academy_media_screenings"."decided_at" IS NOT NULL AND length(trim("academy_media_screenings"."decision_notes")) >= 10))
);
--> statement-breakpoint
CREATE TABLE `academy_upload_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER academy_screening_quarantine AFTER UPDATE OF status ON academy_media_uploads
WHEN NEW.status='quarantined' AND OLD.status <> 'quarantined'
BEGIN INSERT INTO academy_media_screenings(upload_id,asset_id,provider_asset_id,media_version,job_id)
 VALUES(NEW.id,NEW.asset_id,NEW.provider_asset_id,NEW.version,'screen_' || NEW.id); END;
--> statement-breakpoint
INSERT INTO academy_media_screenings(upload_id,asset_id,provider_asset_id,media_version,job_id,status,findings_json,decision,decided_by,decision_notes,decided_at)
 SELECT id,asset_id,provider_asset_id,CASE WHEN status IN ('approved','rejected') THEN version-1 ELSE version END,'screen_' || id,
 CASE WHEN status IN ('approved','rejected') THEN 'manual_required' ELSE 'pending' END,
 '[{"code":"LEGACY_MANUAL_WORKFLOW","detail":"Imported existing manual review; no automated screening evidence."}]',
 CASE WHEN status='approved' THEN 'approve' WHEN status='rejected' THEN 'reject' ELSE NULL END,
 reviewed_by,review_notes,reviewed_at FROM academy_media_uploads WHERE status IN ('quarantined','approved','rejected') AND provider_asset_id IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER academy_screening_identity_guard BEFORE UPDATE ON academy_media_screenings
WHEN NEW.upload_id IS NOT OLD.upload_id OR NEW.asset_id IS NOT OLD.asset_id OR NEW.provider_asset_id IS NOT OLD.provider_asset_id
 OR NEW.media_version IS NOT OLD.media_version OR NEW.provider IS NOT OLD.provider OR NEW.job_id IS NOT OLD.job_id
 OR OLD.decision IS NOT NULL
BEGIN SELECT RAISE(ABORT,'screening identity and final decisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER academy_screening_owner_guard BEFORE UPDATE OF decision ON academy_media_screenings
WHEN NEW.decision IS NOT NULL AND (NOT EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=NEW.decided_by AND role IN ('owner','platform_owner') AND status='active')
 OR (NEW.decision='approve' AND OLD.status <> 'manual_required'))
BEGIN SELECT RAISE(ABORT,'screening requires owner review and successful technical checks'); END;
--> statement-breakpoint
CREATE TRIGGER academy_media_screening_decision_guard BEFORE UPDATE OF status ON academy_media_uploads
WHEN NEW.status IN ('approved','rejected') AND OLD.status='quarantined' AND NOT EXISTS (
 SELECT 1 FROM academy_media_screenings s WHERE s.upload_id=OLD.id AND s.asset_id=OLD.asset_id AND s.provider_asset_id=OLD.provider_asset_id
 AND s.media_version=OLD.version AND s.decided_by=NEW.reviewed_by AND s.decision_notes=NEW.review_notes
 AND s.decision=CASE WHEN NEW.status='approved' THEN 'approve' ELSE 'reject' END)
BEGIN SELECT RAISE(ABORT,'owner decision must reference the exact screened media version'); END;
--> statement-breakpoint
CREATE TRIGGER academy_media_reservation_limits BEFORE INSERT ON academy_media_uploads
WHEN (SELECT COUNT(*) FROM academy_media_uploads WHERE account_user_id=NEW.account_user_id AND status IN ('provisioning','uploading')) >= 5
 OR (SELECT COUNT(*) FROM academy_media_uploads WHERE account_user_id=NEW.account_user_id AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')) >= 20
 OR (SELECT COUNT(*) FROM academy_media_uploads WHERE course_id=NEW.course_id AND purpose=NEW.purpose AND lesson_id IS NEW.lesson_id AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')) >= 5
BEGIN SELECT RAISE(ABORT,'ACADEMY_UPLOAD_RESERVATION_LIMIT'); END;
--> statement-breakpoint
CREATE INDEX academy_media_account_created_limit ON academy_media_uploads(account_user_id,created_at);
--> statement-breakpoint
CREATE INDEX academy_media_destination_created_limit ON academy_media_uploads(course_id,purpose,lesson_id,created_at);
--> statement-breakpoint
CREATE INDEX academy_screening_due ON academy_media_screenings(status,next_attempt_at);
