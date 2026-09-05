CREATE TABLE IF NOT EXISTS `academy_course_commerce` (
	`course_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`provider` text DEFAULT 'stripe' NOT NULL,
	`mode` text DEFAULT 'test' NOT NULL,
	`price_minor` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`automatic_activation` integer DEFAULT false NOT NULL,
	`activated_by` text,
	`activated_at` text,
	`suspended_by` text,
	`suspended_at` text,
	`last_mutation_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `academy_course_commerce_provider_check` CHECK(`provider` = 'stripe'),
	CONSTRAINT `academy_course_commerce_mode_check` CHECK(`mode` = 'test'),
	CONSTRAINT `academy_course_commerce_price_check` CHECK(`price_minor` > 0),
	CONSTRAINT `academy_course_commerce_currency_check` CHECK(`currency` = 'USD'),
	CONSTRAINT `academy_course_commerce_status_check` CHECK(`status` IN ('draft', 'active', 'suspended')),
	CONSTRAINT `academy_course_commerce_lifecycle_check` CHECK(
		(`status` = 'draft' AND `activated_by` IS NULL AND `activated_at` IS NULL AND `suspended_by` IS NULL AND `suspended_at` IS NULL)
		OR (`status` = 'active' AND `activated_by` IS NOT NULL AND `activated_at` IS NOT NULL AND `suspended_by` IS NULL AND `suspended_at` IS NULL)
		OR (`status` = 'suspended' AND `activated_by` IS NOT NULL AND `activated_at` IS NOT NULL AND `suspended_by` IS NOT NULL AND `suspended_at` IS NOT NULL)
	),
	CONSTRAINT `academy_course_commerce_manual_check` CHECK(`automatic_activation` = 0),
	CONSTRAINT `academy_course_commerce_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_course_commerce_status_idx` ON `academy_course_commerce` (`organization_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_checkout_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`account_user_id` text NOT NULL,
	`user_email` text NOT NULL,
	`provider` text DEFAULT 'stripe' NOT NULL,
	`mode` text DEFAULT 'test' NOT NULL,
	`stripe_checkout_session_id` text,
	`stripe_payment_intent_id` text,
	`stripe_charge_id` text,
	`checkout_url` text,
	`price_minor` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`status` text DEFAULT 'creating' NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`failure_code` text,
	`paid_at` text,
	`refunded_at` text,
	`disputed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_checkout_orders_provider_check` CHECK(`provider` = 'stripe'),
	CONSTRAINT `academy_checkout_orders_mode_check` CHECK(`mode` = 'test'),
	CONSTRAINT `academy_checkout_orders_price_check` CHECK(`price_minor` > 0),
	CONSTRAINT `academy_checkout_orders_currency_check` CHECK(`currency` = 'USD'),
	CONSTRAINT `academy_checkout_orders_email_check` CHECK(`user_email` = lower(trim(`user_email`)) AND instr(`user_email`, '@') > 1),
	CONSTRAINT `academy_checkout_orders_status_check` CHECK(`status` IN ('creating', 'open', 'processing', 'paid', 'expired', 'failed', 'refunded', 'disputed')),
	CONSTRAINT `academy_checkout_orders_hash_check` CHECK(length(`create_request_sha256`) = 64 AND `create_request_sha256` = lower(`create_request_sha256`) AND `create_request_sha256` NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT `academy_checkout_orders_session_check` CHECK((`status` IN ('creating', 'failed') OR `stripe_checkout_session_id` IS NOT NULL) AND (`checkout_url` IS NULL OR `checkout_url` LIKE 'https://checkout.stripe.com/%')),
	CONSTRAINT `academy_checkout_orders_lifecycle_check` CHECK((`status` <> 'paid' OR `paid_at` IS NOT NULL) AND (`status` <> 'refunded' OR (`paid_at` IS NOT NULL AND `refunded_at` IS NOT NULL)) AND (`status` <> 'disputed' OR (`paid_at` IS NOT NULL AND `disputed_at` IS NOT NULL))),
	CONSTRAINT `academy_checkout_orders_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_checkout_orders_user_idempotency_unique` ON `academy_checkout_orders` (`organization_id`,`account_user_id`,`create_idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_checkout_orders_session_unique` ON `academy_checkout_orders` (`stripe_checkout_session_id`) WHERE `stripe_checkout_session_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_checkout_orders_user_status_idx` ON `academy_checkout_orders` (`account_user_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_checkout_orders_payment_intent_unique` ON `academy_checkout_orders` (`stripe_payment_intent_id`) WHERE `stripe_payment_intent_id` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_checkout_orders_charge_unique` ON `academy_checkout_orders` (`stripe_charge_id`) WHERE `stripe_charge_id` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_payment_events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`checkout_order_id` text,
	`provider` text DEFAULT 'stripe' NOT NULL,
	`mode` text DEFAULT 'test' NOT NULL,
	`event_type` text NOT NULL,
	`object_id` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`livemode` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'received' NOT NULL,
	`outcome_code` text,
	`received_at` text NOT NULL,
	`processed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`checkout_order_id`) REFERENCES `academy_checkout_orders`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_payment_events_provider_check` CHECK(`provider` = 'stripe'),
	CONSTRAINT `academy_payment_events_mode_check` CHECK(`mode` = 'test'),
	CONSTRAINT `academy_payment_events_livemode_check` CHECK(`livemode` = 0),
	CONSTRAINT `academy_payment_events_status_check` CHECK(`status` IN ('received', 'applied', 'ignored', 'failed')),
	CONSTRAINT `academy_payment_events_hash_check` CHECK(length(`payload_sha256`) = 64 AND `payload_sha256` = lower(`payload_sha256`) AND `payload_sha256` NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT `academy_payment_events_lifecycle_check` CHECK((`status` = 'received' AND `processed_at` IS NULL) OR (`status` <> 'received' AND `processed_at` IS NOT NULL)),
	CONSTRAINT `academy_payment_events_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_payment_events_order_idx` ON `academy_payment_events` (`checkout_order_id`,`received_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_payment_events_type_idx` ON `academy_payment_events` (`event_type`,`received_at`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_course_commerce_scope_insert`
BEFORE INSERT ON `academy_course_commerce`
WHEN NEW.`organization_id` <> 'org_tngo'
	OR NEW.`provider` <> 'stripe'
	OR NEW.`mode` <> 'test'
	OR NEW.`currency` <> 'USD'
	OR NEW.`status` <> 'active'
	OR NEW.`automatic_activation` <> 0
	OR NEW.`created_by` <> NEW.`updated_by`
	OR NEW.`activated_by` <> NEW.`created_by`
	OR NEW.`activated_at` IS NULL
	OR NEW.`suspended_by` IS NOT NULL
	OR NEW.`suspended_at` IS NOT NULL
	OR NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	OR NOT EXISTS (
		SELECT 1 FROM `academy_courses` course
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND course.`access_model` = 'paid'
			AND course.`price_minor` = NEW.`price_minor`
			AND course.`currency` = NEW.`currency`
			AND course.`status` IN ('draft', 'pending_review', 'approved', 'published')
	)
BEGIN SELECT RAISE(ABORT, 'academy commerce activation requires an exact USD paid course and active owner'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_course_commerce_transition_guard`
BEFORE UPDATE ON `academy_course_commerce`
WHEN NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`provider` IS NOT OLD.`provider`
	OR NEW.`mode` IS NOT OLD.`mode`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`automatic_activation` <> 0
	OR NEW.`version` <> OLD.`version` + 1
	OR NEW.`status` NOT IN ('active', 'suspended')
	OR NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	OR NOT EXISTS (
		SELECT 1 FROM `academy_courses` course
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND course.`access_model` = 'paid'
			AND course.`price_minor` = NEW.`price_minor`
			AND course.`currency` = 'USD'
			AND course.`status` IN ('draft', 'pending_review', 'approved', 'published')
	)
	OR ((NEW.`price_minor` IS NOT OLD.`price_minor` OR NEW.`currency` IS NOT OLD.`currency`) AND (
		EXISTS (SELECT 1 FROM `academy_checkout_orders` orders WHERE orders.`course_id` = NEW.`course_id`)
		OR NOT EXISTS (SELECT 1 FROM `academy_courses` course WHERE course.`programme_id` = NEW.`course_id` AND course.`status` = 'draft')
	))
	OR (NEW.`status` = 'active' AND (NEW.`activated_by` <> NEW.`updated_by` OR NEW.`activated_at` IS NULL OR NEW.`suspended_by` IS NOT NULL OR NEW.`suspended_at` IS NOT NULL))
	OR (NEW.`status` = 'suspended' AND (OLD.`activated_by` IS NULL OR OLD.`activated_at` IS NULL OR NEW.`suspended_by` <> NEW.`updated_by` OR NEW.`suspended_at` IS NULL))
BEGIN SELECT RAISE(ABORT, 'invalid academy commerce owner, pricing, mode, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_course_commerce_no_delete`
BEFORE DELETE ON `academy_course_commerce`
BEGIN SELECT RAISE(ABORT, 'academy commerce configurations cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_checkout_orders_scope_insert`
BEFORE INSERT ON `academy_checkout_orders`
WHEN NEW.`organization_id` <> 'org_tngo'
	OR NEW.`provider` <> 'stripe'
	OR NEW.`mode` <> 'test'
	OR NEW.`currency` <> 'USD'
	OR NEW.`status` <> 'creating'
	OR NEW.`stripe_checkout_session_id` IS NOT NULL
	OR NEW.`stripe_payment_intent_id` IS NOT NULL
	OR NEW.`stripe_charge_id` IS NOT NULL
	OR NEW.`checkout_url` IS NOT NULL
	OR NEW.`paid_at` IS NOT NULL
	OR NEW.`refunded_at` IS NOT NULL
	OR NEW.`disputed_at` IS NOT NULL
	OR NOT EXISTS (
		SELECT 1
		FROM `academy_courses` course
		JOIN `academy_course_commerce` commerce ON commerce.`course_id` = course.`programme_id` AND commerce.`organization_id` = course.`organization_id`
		JOIN `programmes` programme ON programme.`id` = course.`programme_id` AND programme.`organization_id` = course.`organization_id`
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND course.`status` = 'published'
			AND course.`access_model` = 'paid'
			AND course.`price_minor` = NEW.`price_minor`
			AND course.`currency` = NEW.`currency`
			AND commerce.`provider` = 'stripe'
			AND commerce.`mode` = 'test'
			AND commerce.`status` = 'active'
			AND commerce.`price_minor` = NEW.`price_minor`
			AND commerce.`currency` = NEW.`currency`
			AND programme.`status` = 'published'
			AND programme.`rights_confirmed` = 1
	)
	OR EXISTS (
		SELECT 1 FROM `academy_entitlements` entitlement
		WHERE entitlement.`organization_id` = NEW.`organization_id`
			AND entitlement.`course_id` = NEW.`course_id`
			AND entitlement.`account_user_id` = NEW.`account_user_id`
			AND entitlement.`user_email` = NEW.`user_email`
			AND entitlement.`status` = 'active'
			AND datetime(entitlement.`starts_at`) <= CURRENT_TIMESTAMP
			AND (entitlement.`expires_at` IS NULL OR datetime(entitlement.`expires_at`) > CURRENT_TIMESTAMP)
	)
BEGIN SELECT RAISE(ABORT, 'academy test checkout requires a published paid course, active exact commerce terms, and no current access'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_checkout_orders_transition_guard`
BEFORE UPDATE ON `academy_checkout_orders`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`account_user_id` IS NOT OLD.`account_user_id`
	OR NEW.`user_email` IS NOT OLD.`user_email`
	OR NEW.`provider` IS NOT OLD.`provider`
	OR NEW.`mode` IS NOT OLD.`mode`
	OR NEW.`price_minor` IS NOT OLD.`price_minor`
	OR NEW.`currency` IS NOT OLD.`currency`
	OR NEW.`create_idempotency_key` IS NOT OLD.`create_idempotency_key`
	OR NEW.`create_request_sha256` IS NOT OLD.`create_request_sha256`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR (OLD.`stripe_checkout_session_id` IS NOT NULL AND NEW.`stripe_checkout_session_id` IS NOT OLD.`stripe_checkout_session_id`)
	OR (OLD.`stripe_payment_intent_id` IS NOT NULL AND NEW.`stripe_payment_intent_id` IS NOT OLD.`stripe_payment_intent_id`)
	OR (OLD.`stripe_charge_id` IS NOT NULL AND NEW.`stripe_charge_id` IS NOT OLD.`stripe_charge_id`)
	OR (OLD.`checkout_url` IS NOT NULL AND NEW.`checkout_url` IS NOT OLD.`checkout_url`)
	OR (OLD.`paid_at` IS NOT NULL AND NEW.`paid_at` IS NOT OLD.`paid_at`)
	OR (OLD.`refunded_at` IS NOT NULL AND NEW.`refunded_at` IS NOT OLD.`refunded_at`)
	OR (OLD.`disputed_at` IS NOT NULL AND NEW.`disputed_at` IS NOT OLD.`disputed_at`)
	OR NOT (
		NEW.`status` = OLD.`status`
		OR (OLD.`status` = 'creating' AND NEW.`status` IN ('open', 'failed'))
		OR (OLD.`status` = 'open' AND NEW.`status` IN ('processing', 'paid', 'expired', 'failed'))
		OR (OLD.`status` = 'processing' AND NEW.`status` IN ('paid', 'expired', 'failed'))
		OR (OLD.`status` = 'paid' AND NEW.`status` IN ('refunded', 'disputed'))
		OR (OLD.`status` = 'disputed' AND NEW.`status` = 'refunded')
	)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND (
			(NEW.`status` = 'paid' AND OLD.`status` IN ('open', 'processing') AND NOT EXISTS (
				SELECT 1 FROM `academy_payment_events` event
				WHERE event.`checkout_order_id` = NEW.`id`
					AND event.`organization_id` = NEW.`organization_id`
					AND event.`provider` = 'stripe'
					AND event.`mode` = 'test'
					AND event.`livemode` = 0
					AND event.`status` = 'received'
					AND event.`event_type` IN ('checkout.session.completed', 'checkout.session.async_payment_succeeded')
					AND event.`object_id` = NEW.`stripe_checkout_session_id`
			))
			OR (NEW.`status` = 'refunded' AND OLD.`status` IN ('paid', 'disputed') AND NOT EXISTS (
				SELECT 1 FROM `academy_payment_events` event
				WHERE event.`checkout_order_id` = NEW.`id`
					AND event.`organization_id` = NEW.`organization_id`
					AND event.`provider` = 'stripe'
					AND event.`mode` = 'test'
					AND event.`livemode` = 0
					AND event.`status` = 'received'
					AND event.`event_type` IN ('refund.created', 'refund.updated')
			))
			OR (NEW.`status` = 'disputed' AND OLD.`status` = 'paid' AND NOT EXISTS (
				SELECT 1 FROM `academy_payment_events` event
				WHERE event.`checkout_order_id` = NEW.`id`
					AND event.`organization_id` = NEW.`organization_id`
					AND event.`provider` = 'stripe'
					AND event.`mode` = 'test'
					AND event.`livemode` = 0
					AND event.`status` = 'received'
					AND event.`event_type` IN ('charge.dispute.created', 'charge.dispute.closed')
			))
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy checkout identity, amount, provider reference, version, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_checkout_orders_no_delete`
BEFORE DELETE ON `academy_checkout_orders`
BEGIN SELECT RAISE(ABORT, 'academy checkout orders cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_payment_events_scope_insert`
BEFORE INSERT ON `academy_payment_events`
WHEN NEW.`organization_id` <> 'org_tngo'
	OR NEW.`provider` <> 'stripe'
	OR NEW.`mode` <> 'test'
	OR NEW.`livemode` <> 0
	OR NEW.`status` <> 'received'
	OR NEW.`processed_at` IS NOT NULL
	OR (NEW.`checkout_order_id` IS NOT NULL AND NOT EXISTS (
		SELECT 1 FROM `academy_checkout_orders` orders
		WHERE orders.`id` = NEW.`checkout_order_id`
			AND orders.`organization_id` = NEW.`organization_id`
			AND orders.`provider` = NEW.`provider`
			AND orders.`mode` = NEW.`mode`
	))
BEGIN SELECT RAISE(ABORT, 'academy payment event must be an unprocessed Stripe test event in the same tenant'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_payment_events_transition_guard`
BEFORE UPDATE ON `academy_payment_events`
WHEN NEW.`event_id` IS NOT OLD.`event_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`checkout_order_id` IS NOT OLD.`checkout_order_id`
	OR NEW.`provider` IS NOT OLD.`provider`
	OR NEW.`mode` IS NOT OLD.`mode`
	OR NEW.`event_type` IS NOT OLD.`event_type`
	OR NEW.`object_id` IS NOT OLD.`object_id`
	OR NEW.`payload_sha256` IS NOT OLD.`payload_sha256`
	OR NEW.`livemode` IS NOT OLD.`livemode`
	OR NEW.`received_at` IS NOT OLD.`received_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR OLD.`status` <> 'received'
	OR NEW.`status` NOT IN ('applied', 'ignored', 'failed')
	OR NEW.`processed_at` IS NULL
BEGIN SELECT RAISE(ABORT, 'academy payment events are immutable after one terminal processing decision'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_payment_events_no_delete`
BEFORE DELETE ON `academy_payment_events`
BEGIN SELECT RAISE(ABORT, 'academy payment events cannot be deleted'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_courses_publish_guard`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_publish_guard`
BEFORE UPDATE OF `status` ON `academy_courses`
WHEN NEW.`status` = 'published'
AND (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`published_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	OR NEW.`published_by` IS NOT NEW.`updated_by`
	OR NOT (
		(NEW.`access_model` = 'free' AND NEW.`price_minor` = 0)
		OR (
			NEW.`access_model` = 'paid'
			AND NEW.`price_minor` > 0
			AND NEW.`currency` = 'USD'
			AND EXISTS (
				SELECT 1 FROM `academy_course_commerce` commerce
				WHERE commerce.`course_id` = NEW.`programme_id`
					AND commerce.`organization_id` = NEW.`organization_id`
					AND commerce.`provider` = 'stripe'
					AND commerce.`mode` = 'test'
					AND commerce.`status` = 'active'
					AND commerce.`price_minor` = NEW.`price_minor`
					AND commerce.`currency` = NEW.`currency`
					AND commerce.`automatic_activation` = 0
			)
		)
	)
	OR NOT EXISTS (
		SELECT 1 FROM `programmes` programme
		WHERE programme.`id` = NEW.`programme_id`
			AND programme.`organization_id` = NEW.`organization_id`
			AND programme.`rights_confirmed` = 1
	)
	OR NEW.`instructor_channel_id` IS NULL
	OR NOT EXISTS (
		SELECT 1
		FROM `academy_instructor_profiles` profile
		JOIN `channels` instructor ON instructor.`id` = profile.`channel_id`
		WHERE profile.`channel_id` = NEW.`instructor_channel_id`
			AND profile.`organization_id` = NEW.`organization_id`
			AND profile.`verification_status` = 'verified'
			AND profile.`status` = 'active'
			AND instructor.`verification_status` = 'verified'
			AND instructor.`publishing_status` = 'active'
	)
	OR NOT EXISTS (
		SELECT 1 FROM `academy_modules` module
		WHERE module.`course_id` = NEW.`programme_id`
			AND module.`organization_id` = NEW.`organization_id`
			AND module.`status` = 'published'
	)
	OR EXISTS (
		SELECT 1 FROM `academy_modules` module
		WHERE module.`course_id` = NEW.`programme_id`
			AND (module.`organization_id` <> NEW.`organization_id` OR module.`status` <> 'published')
	)
	OR NOT EXISTS (
		SELECT 1 FROM `academy_lessons` lesson
		WHERE lesson.`course_id` = NEW.`programme_id`
			AND lesson.`organization_id` = NEW.`organization_id`
			AND lesson.`status` = 'published'
	)
	OR EXISTS (
		SELECT 1 FROM `academy_lessons` lesson
		WHERE lesson.`course_id` = NEW.`programme_id`
			AND (lesson.`organization_id` <> NEW.`organization_id` OR lesson.`status` <> 'published')
	)
)
BEGIN SELECT RAISE(ABORT, 'academy publication requires exact owner evidence, safe access terms, confirmed rights, a verified instructor, and fully published children'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_entitlements_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_entitlements_scope_insert`
BEFORE INSERT ON `academy_entitlements`
WHEN NOT EXISTS (
	SELECT 1 FROM `academy_courses` course
	WHERE course.`programme_id` = NEW.`course_id`
		AND course.`organization_id` = NEW.`organization_id`
		AND course.`status` = 'published'
)
OR NOT (
	EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`granted_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	OR (
		NEW.`grant_type` = 'purchase'
		AND NEW.`granted_by` = 'stripe:test'
		AND NEW.`status` = 'active'
		AND NEW.`source_reference` IS NOT NULL
		AND EXISTS (
			SELECT 1
			FROM `academy_checkout_orders` orders
			JOIN `academy_payment_events` event ON event.`checkout_order_id` = orders.`id` AND event.`organization_id` = orders.`organization_id`
			WHERE orders.`organization_id` = NEW.`organization_id`
				AND orders.`course_id` = NEW.`course_id`
				AND orders.`account_user_id` = NEW.`account_user_id`
				AND orders.`user_email` = NEW.`user_email`
				AND orders.`status` = 'paid'
				AND orders.`provider` = 'stripe'
				AND orders.`mode` = 'test'
				AND NEW.`source_reference` = ('academy_checkout:' || orders.`id`)
				AND event.`provider` = 'stripe'
				AND event.`mode` = 'test'
				AND event.`livemode` = 0
				AND event.`status` = 'received'
				AND event.`event_type` IN ('checkout.session.completed', 'checkout.session.async_payment_succeeded')
				AND event.`object_id` = orders.`stripe_checkout_session_id`
		)
	)
)
BEGIN SELECT RAISE(ABORT, 'academy entitlement requires a published course and an active owner or exact paid Stripe test order'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_entitlements_transition_guard`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_entitlements_transition_guard`
BEFORE UPDATE ON `academy_entitlements`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`account_user_id` IS NOT OLD.`account_user_id`
	OR NEW.`user_email` IS NOT OLD.`user_email`
	OR NEW.`grant_type` IS NOT OLD.`grant_type`
	OR NEW.`source_reference` IS NOT OLD.`source_reference`
	OR NEW.`starts_at` IS NOT OLD.`starts_at`
	OR NEW.`expires_at` IS NOT OLD.`expires_at`
	OR NEW.`granted_by` IS NOT OLD.`granted_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (OLD.`status` = 'active' AND NEW.`status` IN ('revoked', 'expired')))
	OR (NEW.`status` = 'revoked' AND NOT (
		EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`revoked_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
		OR (
			NEW.`grant_type` = 'purchase'
			AND NEW.`revoked_by` = 'stripe:test'
			AND EXISTS (
				SELECT 1
				FROM `academy_checkout_orders` orders
				JOIN `academy_payment_events` event ON event.`checkout_order_id` = orders.`id` AND event.`organization_id` = orders.`organization_id`
				WHERE orders.`organization_id` = NEW.`organization_id`
					AND orders.`course_id` = NEW.`course_id`
					AND orders.`account_user_id` = NEW.`account_user_id`
					AND orders.`user_email` = NEW.`user_email`
					AND orders.`status` IN ('refunded', 'disputed')
					AND orders.`provider` = 'stripe'
					AND orders.`mode` = 'test'
					AND NEW.`source_reference` = ('academy_checkout:' || orders.`id`)
					AND event.`provider` = 'stripe'
					AND event.`mode` = 'test'
					AND event.`status` = 'received'
					AND event.`livemode` = 0
					AND (
						(orders.`status` = 'refunded' AND event.`event_type` IN ('refund.created', 'refund.updated'))
						OR (orders.`status` = 'disputed' AND event.`event_type` IN ('charge.dispute.created', 'charge.dispute.closed'))
					)
			)
		)
	))
	OR (NEW.`status` = 'expired' AND datetime(NEW.`expires_at`) > CURRENT_TIMESTAMP)
BEGIN SELECT RAISE(ABORT, 'invalid academy entitlement tenant, identity, actor, version, or lifecycle mutation'); END;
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
		AND OLD.`entitlement_id` IS NOT NULL
		AND NEW.`entitlement_id` IS NOT NULL
		AND EXISTS (
			SELECT 1 FROM `academy_entitlements` previous
			WHERE previous.`id` = OLD.`entitlement_id`
				AND previous.`organization_id` = NEW.`organization_id`
				AND previous.`course_id` = NEW.`course_id`
				AND previous.`account_user_id` = NEW.`account_user_id`
				AND previous.`user_email` = NEW.`user_email`
				AND previous.`status` IN ('revoked', 'expired')
		)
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
PRAGMA optimize;
