ALTER TABLE `academy_courses` ADD `paywall_enabled` integer DEFAULT true NOT NULL;
--> statement-breakpoint
CREATE TRIGGER academy_paywall_owner_update BEFORE UPDATE OF paywall_enabled ON academy_courses
WHEN NEW.paywall_enabled NOT IN (0,1) OR (NEW.paywall_enabled IS NOT OLD.paywall_enabled AND (OLD.status = 'archived' OR NOT EXISTS (SELECT 1 FROM organization_memberships owner WHERE owner.organization_id=NEW.organization_id AND owner.user_email=NEW.updated_by AND owner.status='active' AND owner.role IN ('owner','platform_owner'))))
BEGIN SELECT RAISE(ABORT, 'Academy paywall changes require an active owner'); END;
--> statement-breakpoint
CREATE TRIGGER academy_paywall_default_insert BEFORE INSERT ON academy_courses WHEN NEW.paywall_enabled <> 1 BEGIN SELECT RAISE(ABORT, 'New Academy courses require default paywall controls'); END;
--> statement-breakpoint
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
			((course.`access_model` = 'free' OR (course.`access_model` = 'paid' AND course.`paywall_enabled` = 0)) AND NEW.`entitlement_id` IS NULL)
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
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_enrollments_transition_guard`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_enrollments_transition_guard`
BEFORE UPDATE ON `academy_enrollments`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`account_user_id` IS NOT OLD.`account_user_id`
	OR NEW.`user_email` IS NOT OLD.`user_email`
	OR NEW.`enrolled_at` IS NOT OLD.`enrolled_at`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR (NEW.`entitlement_id` IS NOT OLD.`entitlement_id` AND NOT (
		NEW.`updated_by` = 'stripe:test'
		AND NEW.`entitlement_id` IS NOT NULL
		AND (OLD.`entitlement_id` IS NULL OR EXISTS (
			SELECT 1 FROM `academy_entitlements` previous
			WHERE previous.`id` = OLD.`entitlement_id`
				AND previous.`organization_id` = NEW.`organization_id`
				AND previous.`course_id` = NEW.`course_id`
				AND previous.`account_user_id` = NEW.`account_user_id`
				AND previous.`user_email` = NEW.`user_email`
				AND previous.`status` IN ('revoked', 'expired')
		))
		AND EXISTS (
			SELECT 1 FROM `academy_entitlements` current
			WHERE current.`id` = NEW.`entitlement_id`
				AND current.`organization_id` = NEW.`organization_id`
				AND current.`course_id` = NEW.`course_id`
				AND current.`account_user_id` = NEW.`account_user_id`
				AND current.`user_email` = NEW.`user_email`
				AND current.`grant_type` = 'purchase'
				AND current.`granted_by` = 'stripe:test'
				AND current.`status` = 'active'
				AND current.`source_reference` IS NOT NULL
				AND EXISTS (
					SELECT 1 FROM `academy_checkout_orders` orders
					WHERE current.`source_reference` = ('academy_checkout:' || orders.`id`)
						AND orders.`organization_id` = NEW.`organization_id`
						AND orders.`course_id` = NEW.`course_id`
						AND orders.`account_user_id` = NEW.`account_user_id`
						AND orders.`user_email` = NEW.`user_email`
						AND orders.`provider` = 'stripe'
						AND orders.`mode` = 'test'
						AND orders.`status` = 'paid'
				)
		)
	))
	OR (NEW.`updated_by` <> NEW.`user_email` AND NEW.`updated_by` <> 'stripe:test' AND NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	))
	OR (NEW.`updated_by` = 'stripe:test' AND NEW.`entitlement_id` IS OLD.`entitlement_id`)
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'active' AND NEW.`status` IN ('completed', 'withdrawn'))
		OR (
			NEW.`updated_by` = 'stripe:test'
			AND OLD.`status` = 'withdrawn'
			AND NEW.`status` = 'active'
			AND NEW.`entitlement_id` IS NOT OLD.`entitlement_id`
			AND NEW.`completed_at` IS NULL
			AND NEW.`withdrawn_at` IS NULL
		)
	))
BEGIN SELECT RAISE(ABORT, 'invalid academy enrollment tenant, identity, entitlement, actor, version, or lifecycle mutation'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_lesson_progress_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lesson_progress_scope_insert`
BEFORE INSERT ON `academy_lesson_progress`
WHEN NOT EXISTS (
	SELECT 1
	FROM `academy_enrollments` enrollment
	JOIN `academy_courses` course ON course.`programme_id` = enrollment.`course_id` AND course.`organization_id` = enrollment.`organization_id`
	JOIN `academy_lessons` lesson ON lesson.`course_id` = enrollment.`course_id` AND lesson.`organization_id` = enrollment.`organization_id`
	WHERE enrollment.`id` = NEW.`enrollment_id`
		AND enrollment.`organization_id` = NEW.`organization_id`
		AND enrollment.`status` = 'active'
		AND lesson.`episode_id` = NEW.`lesson_episode_id`
		AND lesson.`status` = 'published'
		AND (
			(course.`access_model` = 'free' AND course.`price_minor` = 0 AND enrollment.`entitlement_id` IS NULL)
 OR (course.`access_model` = 'paid' AND course.`paywall_enabled` = 0)
			OR (course.`access_model` = 'paid' AND course.`price_minor` > 0 AND course.`currency` = 'USD' AND EXISTS (
				SELECT 1
				FROM `academy_entitlements` entitlement
				JOIN `academy_checkout_orders` orders ON ('academy_checkout:' || orders.`id`) = entitlement.`source_reference`
				WHERE entitlement.`id` = enrollment.`entitlement_id`
					AND entitlement.`organization_id` = enrollment.`organization_id`
					AND entitlement.`course_id` = enrollment.`course_id`
					AND entitlement.`account_user_id` = enrollment.`account_user_id`
					AND entitlement.`user_email` = enrollment.`user_email`
					AND entitlement.`status` = 'active'
					AND datetime(entitlement.`starts_at`) <= CURRENT_TIMESTAMP
					AND (entitlement.`expires_at` IS NULL OR datetime(entitlement.`expires_at`) > CURRENT_TIMESTAMP)
					AND orders.`organization_id` = enrollment.`organization_id`
					AND orders.`course_id` = enrollment.`course_id`
					AND orders.`account_user_id` = enrollment.`account_user_id`
					AND orders.`user_email` = enrollment.`user_email`
					AND orders.`status` = 'paid'
					AND orders.`provider` = 'stripe'
					AND orders.`mode` = 'test'
			))
		)
)
BEGIN SELECT RAISE(ABORT, 'academy progress requires active free access or an exact paid Stripe test entitlement'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_lesson_progress_transition_guard`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lesson_progress_transition_guard`
BEFORE UPDATE ON `academy_lesson_progress`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`enrollment_id` IS NOT OLD.`enrollment_id`
	OR NEW.`lesson_episode_id` IS NOT OLD.`lesson_episode_id`
	OR NEW.`started_at` IS NOT OLD.`started_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR NEW.`occurred_at` < OLD.`occurred_at`
	OR NEW.`progress_percent` < OLD.`progress_percent`
	OR NEW.`last_event_id` IS OLD.`last_event_id`
	OR (OLD.`status` = 'completed' AND NEW.`status` <> 'completed')
	OR (OLD.`status` = 'in_progress' AND NEW.`status` NOT IN ('in_progress', 'completed'))
	OR NOT EXISTS (
		SELECT 1
		FROM `academy_enrollments` enrollment
		JOIN `academy_courses` course ON course.`programme_id` = enrollment.`course_id` AND course.`organization_id` = enrollment.`organization_id`
		WHERE enrollment.`id` = NEW.`enrollment_id`
			AND enrollment.`organization_id` = NEW.`organization_id`
			AND enrollment.`status` = 'active'
			AND (
				(course.`access_model` = 'free' AND course.`price_minor` = 0 AND enrollment.`entitlement_id` IS NULL)
 OR (course.`access_model` = 'paid' AND course.`paywall_enabled` = 0)
				OR (course.`access_model` = 'paid' AND course.`price_minor` > 0 AND course.`currency` = 'USD' AND EXISTS (
					SELECT 1
					FROM `academy_entitlements` entitlement
					JOIN `academy_checkout_orders` orders ON ('academy_checkout:' || orders.`id`) = entitlement.`source_reference`
					WHERE entitlement.`id` = enrollment.`entitlement_id`
						AND entitlement.`organization_id` = enrollment.`organization_id`
						AND entitlement.`course_id` = enrollment.`course_id`
						AND entitlement.`account_user_id` = enrollment.`account_user_id`
						AND entitlement.`user_email` = enrollment.`user_email`
						AND entitlement.`status` = 'active'
						AND datetime(entitlement.`starts_at`) <= CURRENT_TIMESTAMP
						AND (entitlement.`expires_at` IS NULL OR datetime(entitlement.`expires_at`) > CURRENT_TIMESTAMP)
						AND orders.`organization_id` = enrollment.`organization_id`
						AND orders.`course_id` = enrollment.`course_id`
						AND orders.`account_user_id` = enrollment.`account_user_id`
						AND orders.`user_email` = enrollment.`user_email`
						AND orders.`status` = 'paid'
						AND orders.`provider` = 'stripe'
						AND orders.`mode` = 'test'
				))
			)
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy progress identity, version, event, monotonic lifecycle mutation, or paid access'); END;
--> statement-breakpoint
CREATE TRIGGER academy_checkout_paywall_guard BEFORE INSERT ON academy_checkout_orders
WHEN NOT EXISTS (SELECT 1 FROM academy_courses course WHERE course.programme_id=NEW.course_id AND course.organization_id=NEW.organization_id AND course.paywall_enabled=1)
BEGIN SELECT RAISE(ABORT, 'Academy checkout requires an enabled paywall'); END;
