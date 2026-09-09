CREATE TABLE `academy_media_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`lesson_id` text,
	`purpose` text NOT NULL,
	`asset_id` text NOT NULL,
	`account_user_id` text NOT NULL,
	`created_by` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_sha256` text NOT NULL,
	`filename` text NOT NULL,
	`byte_size` integer NOT NULL,
	`mime_type` text NOT NULL,
	`rights_owner` text NOT NULL,
	`music_rights` text NOT NULL,
	`provider_asset_id` text,
	`upload_url` text,
	`expires_at` text NOT NULL,
	`status` text DEFAULT 'provisioning' NOT NULL,
	`reviewed_by` text,
	`reviewed_at` text,
	`review_notes` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lesson_id`) REFERENCES `academy_lessons`(`episode_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "academy_media_target_check" CHECK(("academy_media_uploads"."purpose" = 'trailer' AND "academy_media_uploads"."lesson_id" IS NULL) OR ("academy_media_uploads"."purpose" = 'lesson' AND "academy_media_uploads"."lesson_id" IS NOT NULL)),
	CONSTRAINT "academy_media_status_check" CHECK("academy_media_uploads"."status" IN ('provisioning','uploading','quarantined','approved','rejected','failed')),
	CONSTRAINT "academy_media_music_check" CHECK("academy_media_uploads"."music_rights" IN ('none','owned','licensed')),
	CONSTRAINT "academy_media_review_check" CHECK("academy_media_uploads"."status" NOT IN ('approved','rejected') OR ("academy_media_uploads"."reviewed_by" IS NOT NULL AND "academy_media_uploads"."reviewed_at" IS NOT NULL AND length(trim("academy_media_uploads"."review_notes")) > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `academy_media_creator_request_unique` ON `academy_media_uploads` (`organization_id`,`account_user_id`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `academy_media_asset_unique` ON `academy_media_uploads` (`asset_id`);--> statement-breakpoint
CREATE INDEX `academy_media_course_status_idx` ON `academy_media_uploads` (`course_id`,`status`);
--> statement-breakpoint
CREATE TRIGGER academy_media_identity_guard BEFORE UPDATE ON academy_media_uploads
WHEN NEW.organization_id IS NOT OLD.organization_id OR NEW.course_id IS NOT OLD.course_id
 OR NEW.lesson_id IS NOT OLD.lesson_id OR NEW.purpose IS NOT OLD.purpose OR NEW.asset_id IS NOT OLD.asset_id
 OR NEW.account_user_id IS NOT OLD.account_user_id OR NEW.request_sha256 IS NOT OLD.request_sha256
 OR NEW.filename IS NOT OLD.filename OR NEW.byte_size IS NOT OLD.byte_size
 OR NEW.rights_owner IS NOT OLD.rights_owner OR NEW.music_rights IS NOT OLD.music_rights
 OR (OLD.provider_asset_id IS NOT NULL AND NEW.provider_asset_id IS NOT OLD.provider_asset_id)
 OR (OLD.status IN ('approved','rejected') AND (NEW.status IS NOT OLD.status OR NEW.reviewed_by IS NOT OLD.reviewed_by OR NEW.reviewed_at IS NOT OLD.reviewed_at OR NEW.review_notes IS NOT OLD.review_notes))
BEGIN SELECT RAISE(ABORT,'academy media identity or review is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER academy_media_target_guard BEFORE INSERT ON academy_media_uploads
WHEN NOT EXISTS (SELECT 1 FROM academy_courses c WHERE c.programme_id=NEW.course_id AND c.organization_id=NEW.organization_id AND c.status='draft')
 OR NOT EXISTS (SELECT 1 FROM media_assets a WHERE a.id=NEW.asset_id AND a.organization_id=NEW.organization_id AND a.kind='video')
 OR (NEW.lesson_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM academy_lessons l WHERE l.episode_id=NEW.lesson_id AND l.course_id=NEW.course_id AND l.organization_id=NEW.organization_id AND l.lesson_type='video'))
BEGIN SELECT RAISE(ABORT,'academy media destination mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER academy_media_owner_review_guard BEFORE UPDATE ON academy_media_uploads
WHEN NEW.status IN ('approved','rejected') AND OLD.status NOT IN ('approved','rejected')
 AND (OLD.status <> 'quarantined' OR NOT EXISTS (SELECT 1 FROM organization_memberships m WHERE m.organization_id=NEW.organization_id AND m.user_email=NEW.reviewed_by AND m.role IN ('owner','platform_owner') AND m.status='active'))
BEGIN SELECT RAISE(ABORT,'academy media requires owner review'); END;
--> statement-breakpoint
CREATE TRIGGER academy_trailer_freeze BEFORE UPDATE OF trailer_asset_id ON academy_courses
WHEN OLD.status <> 'draft' AND NEW.trailer_asset_id IS NOT OLD.trailer_asset_id
BEGIN SELECT RAISE(ABORT,'course trailer is frozen outside draft'); END;
