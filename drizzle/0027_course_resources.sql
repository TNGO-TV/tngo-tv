ALTER TABLE `academy_courses` ADD `essentials` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `academy_courses` ADD `recommended_tools` text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS academy_course_resources_freeze
BEFORE UPDATE OF essentials, recommended_tools ON academy_courses
WHEN OLD.status <> 'draft'
AND (NEW.essentials IS NOT OLD.essentials OR NEW.recommended_tools IS NOT OLD.recommended_tools)
BEGIN SELECT RAISE(ABORT, 'course resources are frozen outside draft'); END;
