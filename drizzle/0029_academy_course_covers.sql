CREATE TABLE `academy_course_covers` (
	`asset_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`alt_text` text NOT NULL,
	`rights_owner` text NOT NULL,
	`account_user_id` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TRIGGER academy_cover_immutable BEFORE UPDATE ON academy_course_covers
BEGIN SELECT RAISE(ABORT,'course cover metadata is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER academy_cover_freeze BEFORE UPDATE OF cover_asset_id ON academy_courses
WHEN OLD.status <> 'draft' AND NEW.cover_asset_id IS NOT OLD.cover_asset_id
BEGIN SELECT RAISE(ABORT,'course cover is frozen outside draft'); END;
--> statement-breakpoint
CREATE TRIGGER academy_cover_destination BEFORE UPDATE OF cover_asset_id ON academy_courses
WHEN NEW.cover_asset_id IS NOT NULL AND NEW.cover_asset_id IS NOT OLD.cover_asset_id
 AND NOT EXISTS (SELECT 1 FROM academy_course_covers c JOIN media_assets a ON a.id=c.asset_id AND a.organization_id=c.organization_id
 WHERE c.asset_id=NEW.cover_asset_id AND c.course_id=NEW.programme_id AND c.organization_id=NEW.organization_id
 AND a.kind='image' AND a.status='ready' AND a.archive_provider='r2' AND a.storage_key IS NOT NULL)
BEGIN SELECT RAISE(ABORT,'course cover destination mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER academy_cover_bytes_immutable BEFORE UPDATE ON media_assets
WHEN EXISTS (SELECT 1 FROM academy_course_covers c WHERE c.asset_id=OLD.id)
 AND (NEW.storage_key IS NOT OLD.storage_key OR NEW.sha256 IS NOT OLD.sha256
 OR NEW.organization_id IS NOT OLD.organization_id OR NEW.mime_type IS NOT OLD.mime_type
 OR NEW.byte_size IS NOT OLD.byte_size OR NEW.kind IS NOT OLD.kind OR NEW.archive_provider IS NOT OLD.archive_provider)
BEGIN SELECT RAISE(ABORT,'course cover bytes are immutable'); END;
