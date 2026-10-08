-- Normalize ISO-8601 and SQLite timestamps before deciding whether a paid grant has started.
-- Preserve the published-course, identity and accountable-creator checks.
DROP TRIGGER IF EXISTS `academy_enrollments_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_enrollments_scope_insert`
BEFORE INSERT ON `academy_enrollments`
WHEN NOT EXISTS (
	SELECT 1 FROM `academy_courses` course
	WHERE course.`programme_id` = NEW.`course_id`
		AND course.`organization_id` = NEW.`organization_id`
		AND course.`status` = 'published'
		AND (
			(course.`access_model` = 'free' AND NEW.`entitlement_id` IS NULL)
			OR (course.`access_model` <> 'free' AND EXISTS (
				SELECT 1 FROM `academy_entitlements` entitlement
				WHERE entitlement.`id` = NEW.`entitlement_id`
					AND entitlement.`organization_id` = NEW.`organization_id`
					AND entitlement.`course_id` = NEW.`course_id`
					AND entitlement.`account_user_id` = NEW.`account_user_id`
					AND entitlement.`user_email` = NEW.`user_email`
					AND entitlement.`status` = 'active'
					AND datetime(entitlement.`starts_at`) <= CURRENT_TIMESTAMP
					AND (entitlement.`expires_at` IS NULL OR datetime(entitlement.`expires_at`) > CURRENT_TIMESTAMP)
			))
		)
)
OR (
	NEW.`created_by` <> NEW.`user_email`
	AND NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
)
OR NEW.`updated_by` <> NEW.`created_by`
OR NEW.`status` <> 'active'
BEGIN SELECT RAISE(ABORT, 'academy enrollment requires a published course, matching learner entitlement, and accountable creator'); END;
