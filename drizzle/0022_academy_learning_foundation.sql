CREATE TABLE IF NOT EXISTS `academy_instructor_profiles` (
	`channel_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`display_name` text NOT NULL,
	`headline` text DEFAULT '' NOT NULL,
	`biography` text DEFAULT '' NOT NULL,
	`credentials_json` text DEFAULT '[]' NOT NULL,
	`verification_status` text DEFAULT 'pending' NOT NULL,
	`verification_evidence_json` text,
	`verification_evidence_sha256` text,
	`verified_by` text,
	`verified_at` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `academy_instructor_profiles_credentials_json_check` CHECK(json_valid(`credentials_json`)),
	CONSTRAINT `academy_instructor_profiles_verification_status_check` CHECK(`verification_status` IN ('pending', 'verified', 'rejected', 'suspended')),
	CONSTRAINT `academy_instructor_profiles_status_check` CHECK(`status` IN ('draft', 'active', 'suspended', 'archived')),
	CONSTRAINT `academy_instructor_profiles_verification_evidence_check` CHECK(
		(`verification_status` = 'pending'
			AND `verification_evidence_json` IS NULL
			AND `verification_evidence_sha256` IS NULL
			AND `verified_by` IS NULL
			AND `verified_at` IS NULL)
		OR
		(`verification_status` <> 'pending'
			AND `verification_evidence_json` IS NOT NULL
			AND json_valid(`verification_evidence_json`)
			AND `verification_evidence_sha256` IS NOT NULL
			AND length(`verification_evidence_sha256`) = 64
			AND `verification_evidence_sha256` = lower(`verification_evidence_sha256`)
			AND `verification_evidence_sha256` NOT GLOB '*[^0-9a-f]*'
			AND `verified_by` IS NOT NULL
			AND `verified_at` IS NOT NULL)
	),
	CONSTRAINT `academy_instructor_profiles_active_check` CHECK(`status` <> 'active' OR `verification_status` = 'verified'),
	CONSTRAINT `academy_instructor_profiles_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_instructor_profiles_org_status_idx`
ON `academy_instructor_profiles` (`organization_id`,`verification_status`,`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_courses` (
	`programme_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`academy_channel_id` text NOT NULL,
	`instructor_channel_id` text,
	`short_description` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`outcomes_json` text DEFAULT '[]' NOT NULL,
	`audience` text DEFAULT '' NOT NULL,
	`prerequisites` text DEFAULT '' NOT NULL,
	`level` text DEFAULT 'all_levels' NOT NULL,
	`access_model` text DEFAULT 'free' NOT NULL,
	`price_minor` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'ZAR' NOT NULL,
	`cover_asset_id` text,
	`trailer_asset_id` text,
	`duration_seconds` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`review_snapshot_json` text,
	`review_snapshot_sha256` text,
	`review_evidence_json` text,
	`review_evidence_sha256` text,
	`submitted_by` text,
	`submitted_at` text,
	`reviewed_by` text,
	`reviewed_at` text,
	`publish_evidence_sha256` text,
	`published_by` text,
	`published_at` text,
	`archived_by` text,
	`archived_at` text,
	`automatic_publish` integer DEFAULT 0 NOT NULL,
	`automatic_syndication` integer DEFAULT 0 NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`last_mutation_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programmes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`academy_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`instructor_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cover_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`trailer_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_courses_outcomes_json_check` CHECK(json_valid(`outcomes_json`)),
	CONSTRAINT `academy_courses_level_check` CHECK(`level` IN ('all_levels', 'beginner', 'intermediate', 'advanced')),
	CONSTRAINT `academy_courses_access_model_check` CHECK(`access_model` IN ('free', 'paid', 'invitation')),
	CONSTRAINT `academy_courses_price_check` CHECK(
		`price_minor` >= 0
		AND (`access_model` <> 'free' OR `price_minor` = 0)
		AND (`access_model` <> 'paid' OR `price_minor` > 0)
	),
	CONSTRAINT `academy_courses_currency_check` CHECK(
		length(`currency`) = 3
		AND `currency` = upper(`currency`)
		AND `currency` NOT GLOB '*[^A-Z]*'
	),
	CONSTRAINT `academy_courses_duration_check` CHECK(`duration_seconds` >= 0),
	CONSTRAINT `academy_courses_status_check` CHECK(`status` IN ('draft', 'pending_review', 'approved', 'published', 'archived')),
	CONSTRAINT `academy_courses_review_lifecycle_check` CHECK(
		(`status` = 'draft'
			AND `review_snapshot_json` IS NULL
			AND `review_snapshot_sha256` IS NULL
			AND `review_evidence_json` IS NULL
			AND `review_evidence_sha256` IS NULL
			AND `submitted_by` IS NULL
			AND `submitted_at` IS NULL
			AND `reviewed_by` IS NULL
			AND `reviewed_at` IS NULL
			AND `publish_evidence_sha256` IS NULL
			AND `published_by` IS NULL
			AND `published_at` IS NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR
		(`status` = 'pending_review'
			AND `review_snapshot_json` IS NOT NULL
			AND json_valid(`review_snapshot_json`)
			AND `review_snapshot_sha256` IS NOT NULL
			AND `submitted_by` IS NOT NULL
			AND `submitted_at` IS NOT NULL
			AND `review_evidence_json` IS NULL
			AND `review_evidence_sha256` IS NULL
			AND `reviewed_by` IS NULL
			AND `reviewed_at` IS NULL
			AND `publish_evidence_sha256` IS NULL
			AND `published_by` IS NULL
			AND `published_at` IS NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR
		(`status` = 'approved'
			AND `review_snapshot_json` IS NOT NULL
			AND json_valid(`review_snapshot_json`)
			AND `review_snapshot_sha256` IS NOT NULL
			AND `review_evidence_json` IS NOT NULL
			AND json_valid(`review_evidence_json`)
			AND `review_evidence_sha256` IS NOT NULL
			AND `submitted_by` IS NOT NULL
			AND `submitted_at` IS NOT NULL
			AND `reviewed_by` IS NOT NULL
			AND `reviewed_at` IS NOT NULL
			AND `publish_evidence_sha256` IS NULL
			AND `published_by` IS NULL
			AND `published_at` IS NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR
		(`status` = 'published'
			AND `review_snapshot_json` IS NOT NULL
			AND json_valid(`review_snapshot_json`)
			AND `review_snapshot_sha256` IS NOT NULL
			AND `review_evidence_json` IS NOT NULL
			AND json_valid(`review_evidence_json`)
			AND `review_evidence_sha256` IS NOT NULL
			AND `submitted_by` IS NOT NULL
			AND `submitted_at` IS NOT NULL
			AND `reviewed_by` IS NOT NULL
			AND `reviewed_at` IS NOT NULL
			AND `publish_evidence_sha256` IS NOT NULL
			AND `published_by` IS NOT NULL
			AND `published_at` IS NOT NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR
		(`status` = 'archived'
			AND `archived_by` IS NOT NULL
			AND `archived_at` IS NOT NULL)
	),
	CONSTRAINT `academy_courses_hashes_check` CHECK(
		length(`create_request_sha256`) = 64
		AND `create_request_sha256` = lower(`create_request_sha256`)
		AND `create_request_sha256` NOT GLOB '*[^0-9a-f]*'
		AND (`review_snapshot_sha256` IS NULL OR (
			length(`review_snapshot_sha256`) = 64
			AND `review_snapshot_sha256` = lower(`review_snapshot_sha256`)
			AND `review_snapshot_sha256` NOT GLOB '*[^0-9a-f]*'))
		AND (`review_evidence_sha256` IS NULL OR (
			length(`review_evidence_sha256`) = 64
			AND `review_evidence_sha256` = lower(`review_evidence_sha256`)
			AND `review_evidence_sha256` NOT GLOB '*[^0-9a-f]*'))
		AND (`publish_evidence_sha256` IS NULL OR (
			length(`publish_evidence_sha256`) = 64
			AND `publish_evidence_sha256` = lower(`publish_evidence_sha256`)
			AND `publish_evidence_sha256` NOT GLOB '*[^0-9a-f]*'))
	),
	CONSTRAINT `academy_courses_manual_release_check` CHECK(`automatic_publish` = 0 AND `automatic_syndication` = 0),
	CONSTRAINT `academy_courses_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_courses_creator_idempotency_unique`
ON `academy_courses` (`organization_id`,`created_by`,`create_idempotency_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_courses_channel_status_idx`
ON `academy_courses` (`academy_channel_id`,`status`,`published_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_courses_instructor_status_idx`
ON `academy_courses` (`instructor_channel_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_modules` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_modules_order_check` CHECK(`sort_order` >= 0),
	CONSTRAINT `academy_modules_status_check` CHECK(`status` IN ('draft', 'published', 'archived')),
	CONSTRAINT `academy_modules_request_hash_check` CHECK(length(`create_request_sha256`) = 64 AND `create_request_sha256` = lower(`create_request_sha256`) AND `create_request_sha256` NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT `academy_modules_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_modules_creator_idempotency_unique`
ON `academy_modules` (`organization_id`,`created_by`,`create_idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_modules_course_slug_unique`
ON `academy_modules` (`course_id`,`slug`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_modules_course_order_unique`
ON `academy_modules` (`course_id`,`sort_order`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_modules_course_status_idx`
ON `academy_modules` (`course_id`,`status`,`sort_order`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_lessons` (
	`episode_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`module_id` text NOT NULL,
	`short_description` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`lesson_type` text DEFAULT 'video' NOT NULL,
	`article_body` text,
	`video_asset_id` text,
	`duration_seconds` integer DEFAULT 0 NOT NULL,
	`preview_available` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`module_id`) REFERENCES `academy_modules`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`video_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_lessons_type_check` CHECK(`lesson_type` IN ('video', 'article')),
	CONSTRAINT `academy_lessons_payload_check` CHECK(
		`status` NOT IN ('ready', 'published')
		OR (`lesson_type` = 'video' AND `video_asset_id` IS NOT NULL)
		OR (`lesson_type` = 'article' AND length(trim(coalesce(`article_body`, ''))) > 0)
	),
	CONSTRAINT `academy_lessons_duration_check` CHECK(`duration_seconds` >= 0),
	CONSTRAINT `academy_lessons_order_check` CHECK(`sort_order` >= 0),
	CONSTRAINT `academy_lessons_status_check` CHECK(`status` IN ('draft', 'ready', 'published', 'archived')),
	CONSTRAINT `academy_lessons_request_hash_check` CHECK(length(`create_request_sha256`) = 64 AND `create_request_sha256` = lower(`create_request_sha256`) AND `create_request_sha256` NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT `academy_lessons_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_lessons_creator_idempotency_unique`
ON `academy_lessons` (`organization_id`,`created_by`,`create_idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_lessons_module_order_unique`
ON `academy_lessons` (`module_id`,`sort_order`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_lessons_course_status_idx`
ON `academy_lessons` (`course_id`,`status`,`module_id`,`sort_order`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_entitlements` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`account_user_id` text NOT NULL,
	`user_email` text NOT NULL,
	`grant_type` text NOT NULL,
	`source_reference` text,
	`status` text DEFAULT 'active' NOT NULL,
	`starts_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`expires_at` text,
	`granted_by` text NOT NULL,
	`revoked_by` text,
	`revoked_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_entitlements_email_check` CHECK(
		`user_email` = lower(trim(`user_email`)) AND instr(`user_email`, '@') > 1
	),
	CONSTRAINT `academy_entitlements_account_check` CHECK(length(trim(`account_user_id`)) > 0),
	CONSTRAINT `academy_entitlements_grant_type_check` CHECK(`grant_type` IN ('owner_grant', 'purchase', 'invitation', 'promotion')),
	CONSTRAINT `academy_entitlements_status_check` CHECK(`status` IN ('active', 'revoked', 'expired')),
	CONSTRAINT `academy_entitlements_lifecycle_check` CHECK(
		(`status` = 'active' AND `revoked_by` IS NULL AND `revoked_at` IS NULL)
		OR (`status` = 'revoked' AND `revoked_by` IS NOT NULL AND `revoked_at` IS NOT NULL)
		OR (`status` = 'expired' AND `expires_at` IS NOT NULL
			AND `revoked_by` IS NULL AND `revoked_at` IS NULL)
	),
	CONSTRAINT `academy_entitlements_window_check` CHECK(`expires_at` IS NULL OR `expires_at` > `starts_at`),
	CONSTRAINT `academy_entitlements_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_entitlements_active_account_unique`
ON `academy_entitlements` (`course_id`,`account_user_id`) WHERE `status` = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_entitlements_active_email_unique`
ON `academy_entitlements` (`course_id`,`user_email`) WHERE `status` = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_entitlements_source_unique`
ON `academy_entitlements` (`organization_id`,`grant_type`,`source_reference`) WHERE `source_reference` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_entitlements_learner_status_idx`
ON `academy_entitlements` (`account_user_id`,`status`,`expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_enrollments` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`course_id` text NOT NULL,
	`entitlement_id` text,
	`account_user_id` text NOT NULL,
	`user_email` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`enrolled_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`completed_at` text,
	`withdrawn_at` text,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`entitlement_id`) REFERENCES `academy_entitlements`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_enrollments_email_check` CHECK(
		`user_email` = lower(trim(`user_email`)) AND instr(`user_email`, '@') > 1
	),
	CONSTRAINT `academy_enrollments_account_check` CHECK(length(trim(`account_user_id`)) > 0),
	CONSTRAINT `academy_enrollments_status_check` CHECK(`status` IN ('active', 'completed', 'withdrawn')),
	CONSTRAINT `academy_enrollments_lifecycle_check` CHECK(
		(`status` = 'active' AND `completed_at` IS NULL AND `withdrawn_at` IS NULL)
		OR (`status` = 'completed' AND `completed_at` IS NOT NULL AND `withdrawn_at` IS NULL)
		OR (`status` = 'withdrawn' AND `completed_at` IS NULL AND `withdrawn_at` IS NOT NULL)
	),
	CONSTRAINT `academy_enrollments_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_enrollments_course_account_unique`
ON `academy_enrollments` (`course_id`,`account_user_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_enrollments_entitlement_unique`
ON `academy_enrollments` (`entitlement_id`) WHERE `entitlement_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_enrollments_learner_status_idx`
ON `academy_enrollments` (`account_user_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_lesson_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`lesson_episode_id` text NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`progress_percent` integer DEFAULT 0 NOT NULL,
	`last_event_id` text NOT NULL,
	`last_event_sha256` text NOT NULL,
	`occurred_at` text NOT NULL,
	`started_at` text NOT NULL,
	`completed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`enrollment_id`) REFERENCES `academy_enrollments`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`lesson_episode_id`) REFERENCES `academy_lessons`(`episode_id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_lesson_progress_status_check` CHECK(`status` IN ('in_progress', 'completed')),
	CONSTRAINT `academy_lesson_progress_percent_check` CHECK(`progress_percent` BETWEEN 0 AND 100),
	CONSTRAINT `academy_lesson_progress_completion_check` CHECK(
		(`status` = 'in_progress' AND `completed_at` IS NULL)
		OR (`status` = 'completed' AND `progress_percent` = 100 AND `completed_at` IS NOT NULL)
	),
	CONSTRAINT `academy_lesson_progress_event_hash_check` CHECK(
		length(`last_event_sha256`) = 64
		AND `last_event_sha256` = lower(`last_event_sha256`)
		AND `last_event_sha256` NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT `academy_lesson_progress_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_lesson_progress_enrollment_lesson_unique`
ON `academy_lesson_progress` (`enrollment_id`,`lesson_episode_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_lesson_progress_event_unique`
ON `academy_lesson_progress` (`last_event_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_lesson_progress_enrollment_status_idx`
ON `academy_lesson_progress` (`enrollment_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `academy_marketing_opportunities` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`scope_type` text NOT NULL,
	`scope_ref` text NOT NULL,
	`academy_channel_id` text NOT NULL,
	`course_id` text,
	`module_id` text,
	`lesson_episode_id` text,
	`placement_key` text NOT NULL,
	`opportunity_type` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`brand_channel_id` text,
	`disclosure_label` text DEFAULT 'sponsored' NOT NULL,
	`destination_url` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`starts_at` text,
	`ends_at` text,
	`reserved_by` text,
	`reserved_at` text,
	`activated_by` text,
	`activated_at` text,
	`closed_by` text,
	`closed_at` text,
	`archived_by` text,
	`archived_at` text,
	`automatic_activation` integer DEFAULT 0 NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`academy_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`programme_id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`module_id`) REFERENCES `academy_modules`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`lesson_episode_id`) REFERENCES `academy_lessons`(`episode_id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`brand_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `academy_marketing_scope_type_check` CHECK(`scope_type` IN ('academy', 'subchannel', 'course', 'module', 'lesson')),
	CONSTRAINT `academy_marketing_opportunity_type_check` CHECK(`opportunity_type` IN ('sponsorship', 'presented_by', 'resource_offer')),
	CONSTRAINT `academy_marketing_status_check` CHECK(`status` IN ('draft', 'open', 'reserved', 'active', 'closed', 'archived')),
	CONSTRAINT `academy_marketing_scope_shape_check` CHECK(
		(`scope_type` IN ('academy', 'subchannel')
			AND `scope_ref` = `academy_channel_id`
			AND `course_id` IS NULL
			AND `module_id` IS NULL
			AND `lesson_episode_id` IS NULL)
		OR (`scope_type` = 'course'
			AND `scope_ref` = `course_id`
			AND `course_id` IS NOT NULL
			AND `module_id` IS NULL
			AND `lesson_episode_id` IS NULL)
		OR (`scope_type` = 'module'
			AND `scope_ref` = `module_id`
			AND `course_id` IS NOT NULL
			AND `module_id` IS NOT NULL
			AND `lesson_episode_id` IS NULL)
		OR (`scope_type` = 'lesson'
			AND `scope_ref` = `lesson_episode_id`
			AND `course_id` IS NOT NULL
			AND `module_id` IS NOT NULL
			AND `lesson_episode_id` IS NOT NULL)
	),
	CONSTRAINT `academy_marketing_window_check` CHECK(
		`ends_at` IS NULL OR (`starts_at` IS NOT NULL AND `ends_at` > `starts_at`)
	),
	CONSTRAINT `academy_marketing_lifecycle_check` CHECK(
		(`status` IN ('draft', 'open')
			AND `brand_channel_id` IS NULL
			AND `reserved_by` IS NULL
			AND `reserved_at` IS NULL
			AND `activated_by` IS NULL
			AND `activated_at` IS NULL
			AND `closed_by` IS NULL
			AND `closed_at` IS NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR (`status` = 'reserved'
			AND `brand_channel_id` IS NOT NULL
			AND `reserved_by` IS NOT NULL
			AND `reserved_at` IS NOT NULL
			AND `activated_by` IS NULL
			AND `activated_at` IS NULL
			AND `closed_by` IS NULL
			AND `closed_at` IS NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR (`status` = 'active'
			AND `brand_channel_id` IS NOT NULL
			AND `reserved_by` IS NOT NULL
			AND `reserved_at` IS NOT NULL
			AND `activated_by` IS NOT NULL
			AND `activated_at` IS NOT NULL
			AND `closed_by` IS NULL
			AND `closed_at` IS NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR (`status` = 'closed'
			AND `closed_by` IS NOT NULL
			AND `closed_at` IS NOT NULL
			AND `archived_by` IS NULL
			AND `archived_at` IS NULL)
		OR (`status` = 'archived'
			AND `archived_by` IS NOT NULL
			AND `archived_at` IS NOT NULL)
	),
	CONSTRAINT `academy_marketing_request_hash_check` CHECK(
		length(`create_request_sha256`) = 64
		AND `create_request_sha256` = lower(`create_request_sha256`)
		AND `create_request_sha256` NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT `academy_marketing_manual_activation_check` CHECK(`automatic_activation` = 0),
	CONSTRAINT `academy_marketing_version_check` CHECK(`version` >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_marketing_creator_idempotency_unique`
ON `academy_marketing_opportunities` (`organization_id`,`created_by`,`create_idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `academy_marketing_scope_placement_unique`
ON `academy_marketing_opportunities` (`organization_id`,`scope_type`,`scope_ref`,`placement_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_marketing_org_status_window_idx`
ON `academy_marketing_opportunities` (`organization_id`,`status`,`starts_at`,`ends_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `academy_marketing_brand_status_idx`
ON `academy_marketing_opportunities` (`brand_channel_id`,`status`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_instructor_profiles_scope_insert`
BEFORE INSERT ON `academy_instructor_profiles`
WHEN NOT EXISTS (
	SELECT 1
	FROM `channels` channel
	JOIN `channel_studio_workspaces` workspace
		ON workspace.`channel_id` = channel.`id`
		AND workspace.`organization_id` = channel.`organization_id`
		AND workspace.`status` = 'active'
	WHERE channel.`id` = NEW.`channel_id`
		AND channel.`organization_id` = NEW.`organization_id`
		AND channel.`channel_type` = 'instructor'
)
OR (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND NOT EXISTS (
		SELECT 1 FROM `channel_memberships` member
		WHERE member.`organization_id` = NEW.`organization_id`
			AND member.`channel_id` = NEW.`channel_id`
			AND member.`user_email` = NEW.`created_by`
			AND member.`status` = 'active'
			AND member.`role` IN ('brand_admin', 'brand_editor')
	)
)
OR NEW.`verification_status` <> 'pending'
OR NEW.`status` <> 'draft'
BEGIN SELECT RAISE(ABORT, 'instructor profile requires an active instructor workspace and authorized draft creator'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_instructor_profiles_transition_guard`
BEFORE UPDATE ON `academy_instructor_profiles`
WHEN NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR (OLD.`verification_evidence_json` IS NOT NULL
		AND NEW.`verification_evidence_json` IS NOT OLD.`verification_evidence_json`)
	OR (OLD.`verification_evidence_sha256` IS NOT NULL
		AND NEW.`verification_evidence_sha256` IS NOT OLD.`verification_evidence_sha256`)
	OR (OLD.`verified_by` IS NOT NULL AND NEW.`verified_by` IS NOT OLD.`verified_by`)
	OR (OLD.`verified_at` IS NOT NULL AND NEW.`verified_at` IS NOT OLD.`verified_at`)
	OR (
		NEW.`verification_status` IS NOT OLD.`verification_status`
		AND NOT (
			(OLD.`verification_status` = 'pending' AND NEW.`verification_status` IN ('verified', 'rejected'))
			OR (OLD.`verification_status` = 'verified' AND NEW.`verification_status` = 'suspended')
			OR (OLD.`verification_status` = 'suspended' AND NEW.`verification_status` = 'verified')
		)
	)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (
			(OLD.`status` = 'draft' AND NEW.`status` IN ('active', 'suspended', 'archived'))
			OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'archived'))
			OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'archived'))
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid instructor profile identity, evidence, version, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_instructor_profiles_actor_update`
BEFORE UPDATE ON `academy_instructor_profiles`
WHEN (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND NOT EXISTS (
		SELECT 1 FROM `channel_memberships` member
		WHERE member.`organization_id` = NEW.`organization_id`
			AND member.`channel_id` = NEW.`channel_id`
			AND member.`user_email` = NEW.`updated_by`
			AND member.`status` = 'active'
			AND member.`role` IN ('brand_admin', 'brand_editor')
	)
)
OR (
	(NEW.`verification_status` IS NOT OLD.`verification_status`
		OR NEW.`status` IS NOT OLD.`status`)
	AND NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
)
BEGIN SELECT RAISE(ABORT, 'instructor verification and lifecycle decisions require an active platform owner'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_instructor_profiles_active_update`
BEFORE UPDATE ON `academy_instructor_profiles`
WHEN NEW.`status` = 'active'
AND NOT EXISTS (
	SELECT 1
	FROM `channels` channel
	JOIN `channel_studio_workspaces` workspace
		ON workspace.`channel_id` = channel.`id`
		AND workspace.`organization_id` = channel.`organization_id`
		AND workspace.`status` = 'active'
	WHERE channel.`id` = NEW.`channel_id`
		AND channel.`organization_id` = NEW.`organization_id`
		AND channel.`channel_type` = 'instructor'
		AND channel.`verification_status` = 'verified'
		AND channel.`publishing_status` = 'active'
)
BEGIN SELECT RAISE(ABORT, 'active instructor profile requires a verified active instructor channel and workspace'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_instructor_profiles_no_delete`
BEFORE DELETE ON `academy_instructor_profiles`
BEGIN SELECT RAISE(ABORT, 'academy instructor profiles cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_scope_insert`
BEFORE INSERT ON `academy_courses`
WHEN NOT EXISTS (
	SELECT 1
	FROM `programmes` programme
	JOIN `channels` academy_channel
		ON academy_channel.`id` = programme.`channel_id`
		AND academy_channel.`organization_id` = programme.`organization_id`
	WHERE programme.`id` = NEW.`programme_id`
		AND programme.`organization_id` = NEW.`organization_id`
		AND programme.`channel_id` = NEW.`academy_channel_id`
		AND academy_channel.`verification_status` = 'verified'
		AND academy_channel.`publishing_status` = 'active'
		AND (
			academy_channel.`slug` = 'academy'
			OR EXISTS (
				SELECT 1
				FROM `channel_hierarchy` hierarchy
				JOIN `channels` academy_root
					ON academy_root.`id` = hierarchy.`parent_channel_id`
					AND academy_root.`organization_id` = hierarchy.`organization_id`
				WHERE hierarchy.`child_channel_id` = academy_channel.`id`
					AND hierarchy.`organization_id` = NEW.`organization_id`
					AND hierarchy.`status` = 'active'
					AND academy_root.`slug` = 'academy'
					AND academy_root.`verification_status` = 'verified'
					AND academy_root.`publishing_status` = 'active'
			)
		)
)
OR (
	NEW.`instructor_channel_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1
		FROM `academy_instructor_profiles` profile
		JOIN `channels` instructor ON instructor.`id` = profile.`channel_id`
		JOIN `channel_studio_workspaces` workspace
			ON workspace.`channel_id` = instructor.`id`
			AND workspace.`organization_id` = instructor.`organization_id`
			AND workspace.`status` = 'active'
		WHERE profile.`channel_id` = NEW.`instructor_channel_id`
			AND profile.`organization_id` = NEW.`organization_id`
			AND profile.`verification_status` = 'verified'
			AND profile.`status` = 'active'
			AND instructor.`organization_id` = NEW.`organization_id`
			AND instructor.`channel_type` = 'instructor'
			AND instructor.`verification_status` = 'verified'
			AND instructor.`publishing_status` = 'active'
	)
)
OR (
	NEW.`cover_asset_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM `media_assets` asset
		WHERE asset.`id` = NEW.`cover_asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
	)
)
OR (
	NEW.`trailer_asset_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM `media_assets` asset
		WHERE asset.`id` = NEW.`trailer_asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
	)
)
OR (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND (
		NEW.`instructor_channel_id` IS NULL
		OR NOT EXISTS (
			SELECT 1 FROM `channel_memberships` member
			WHERE member.`organization_id` = NEW.`organization_id`
				AND member.`channel_id` = NEW.`instructor_channel_id`
				AND member.`user_email` = NEW.`created_by`
				AND member.`status` = 'active'
				AND member.`role` IN ('brand_admin', 'brand_editor')
		)
	)
)
OR NEW.`status` <> 'draft'
OR NEW.`automatic_publish` <> 0
OR NEW.`automatic_syndication` <> 0
BEGIN SELECT RAISE(ABORT, 'academy course tenant, hierarchy, instructor, asset, creator, or private-draft scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_transition_guard`
BEFORE UPDATE ON `academy_courses`
WHEN NEW.`programme_id` IS NOT OLD.`programme_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`academy_channel_id` IS NOT OLD.`academy_channel_id`
	OR NEW.`instructor_channel_id` IS NOT OLD.`instructor_channel_id`
	OR NEW.`create_idempotency_key` IS NOT OLD.`create_idempotency_key`
	OR NEW.`create_request_sha256` IS NOT OLD.`create_request_sha256`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`automatic_publish` <> 0
	OR NEW.`automatic_syndication` <> 0
	OR NEW.`version` <> OLD.`version` + 1
	OR (OLD.`status` IN ('approved', 'published', 'archived')
		AND OLD.`review_snapshot_json` IS NOT NULL
		AND NEW.`review_snapshot_json` IS NOT OLD.`review_snapshot_json`)
	OR (OLD.`status` IN ('approved', 'published', 'archived')
		AND OLD.`review_snapshot_sha256` IS NOT NULL
		AND NEW.`review_snapshot_sha256` IS NOT OLD.`review_snapshot_sha256`)
	OR (OLD.`review_evidence_json` IS NOT NULL
		AND NEW.`review_evidence_json` IS NOT OLD.`review_evidence_json`)
	OR (OLD.`review_evidence_sha256` IS NOT NULL
		AND NEW.`review_evidence_sha256` IS NOT OLD.`review_evidence_sha256`)
	OR (OLD.`publish_evidence_sha256` IS NOT NULL
		AND NEW.`publish_evidence_sha256` IS NOT OLD.`publish_evidence_sha256`)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (
			(OLD.`status` = 'draft' AND NEW.`status` IN ('pending_review', 'archived'))
			OR (OLD.`status` = 'pending_review' AND NEW.`status` IN ('draft', 'approved', 'archived'))
			OR (OLD.`status` = 'approved' AND NEW.`status` IN ('published', 'archived'))
			OR (OLD.`status` = 'published' AND NEW.`status` = 'archived')
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy course identity, evidence, version, release flag, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_request_changes_guard`
BEFORE UPDATE OF `status` ON `academy_courses`
WHEN OLD.`status` = 'pending_review'
AND NEW.`status` = 'draft'
AND (
	NEW.`review_snapshot_json` IS NOT NULL
	OR NEW.`review_snapshot_sha256` IS NOT NULL
	OR NEW.`review_evidence_json` IS NOT NULL
	OR NEW.`review_evidence_sha256` IS NOT NULL
	OR NEW.`submitted_by` IS NOT NULL
	OR NEW.`submitted_at` IS NOT NULL
	OR NEW.`reviewed_by` IS NOT NULL
	OR NEW.`reviewed_at` IS NOT NULL
	OR NEW.`publish_evidence_sha256` IS NOT NULL
	OR NEW.`published_by` IS NOT NULL
	OR NEW.`published_at` IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'academy request changes must clear the review and publication evidence lifecycle'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_actor_update`
BEFORE UPDATE ON `academy_courses`
WHEN (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND (
		NEW.`instructor_channel_id` IS NULL
		OR NOT EXISTS (
			SELECT 1 FROM `channel_memberships` member
			WHERE member.`organization_id` = NEW.`organization_id`
				AND member.`channel_id` = NEW.`instructor_channel_id`
				AND member.`user_email` = NEW.`updated_by`
				AND member.`status` = 'active'
				AND member.`role` IN ('brand_admin', 'brand_editor')
		)
	)
)
OR (
	NEW.`status` IS NOT OLD.`status`
	AND NOT (OLD.`status` = 'draft' AND NEW.`status` = 'pending_review')
	AND NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
)
BEGIN SELECT RAISE(ABORT, 'academy course mutation or lifecycle decision is not authorized'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_review_freeze`
BEFORE UPDATE ON `academy_courses`
WHEN OLD.`status` <> 'draft'
AND (
	NEW.`short_description` IS NOT OLD.`short_description`
	OR NEW.`description` IS NOT OLD.`description`
	OR NEW.`outcomes_json` IS NOT OLD.`outcomes_json`
	OR NEW.`audience` IS NOT OLD.`audience`
	OR NEW.`prerequisites` IS NOT OLD.`prerequisites`
	OR NEW.`level` IS NOT OLD.`level`
	OR NEW.`access_model` IS NOT OLD.`access_model`
	OR NEW.`price_minor` IS NOT OLD.`price_minor`
	OR NEW.`currency` IS NOT OLD.`currency`
	OR NEW.`cover_asset_id` IS NOT OLD.`cover_asset_id`
	OR NEW.`trailer_asset_id` IS NOT OLD.`trailer_asset_id`
	OR NEW.`duration_seconds` IS NOT OLD.`duration_seconds`
)
BEGIN SELECT RAISE(ABORT, 'reviewed academy course copy and commercial terms are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_submission_guard`
BEFORE UPDATE OF `status` ON `academy_courses`
WHEN NEW.`status` = 'pending_review'
AND (
	NOT EXISTS (
		SELECT 1 FROM `programmes` programme
		WHERE programme.`id` = NEW.`programme_id`
			AND programme.`organization_id` = NEW.`organization_id`
			AND programme.`channel_id` = NEW.`academy_channel_id`
			AND programme.`rights_confirmed` = 1
	)
	OR NOT EXISTS (
		SELECT 1 FROM `academy_modules` module
		WHERE module.`course_id` = NEW.`programme_id`
			AND module.`organization_id` = NEW.`organization_id`
			AND module.`status` = 'draft'
	)
	OR EXISTS (
		SELECT 1 FROM `academy_modules` module
		WHERE module.`course_id` = NEW.`programme_id`
			AND module.`status` <> 'draft'
	)
	OR NOT EXISTS (
		SELECT 1 FROM `academy_lessons` lesson
		WHERE lesson.`course_id` = NEW.`programme_id`
			AND lesson.`organization_id` = NEW.`organization_id`
			AND lesson.`status` = 'ready'
	)
	OR EXISTS (
		SELECT 1 FROM `academy_lessons` lesson
		WHERE lesson.`course_id` = NEW.`programme_id`
			AND lesson.`status` <> 'ready'
	)
	OR (
		NEW.`cover_asset_id` IS NOT NULL
		AND NOT EXISTS (
			SELECT 1 FROM `media_assets` asset
			WHERE asset.`id` = NEW.`cover_asset_id`
				AND asset.`organization_id` = NEW.`organization_id`
				AND asset.`status` = 'ready'
		)
	)
	OR (
		NEW.`trailer_asset_id` IS NOT NULL
		AND NOT EXISTS (
			SELECT 1 FROM `media_assets` asset
			WHERE asset.`id` = NEW.`trailer_asset_id`
				AND asset.`organization_id` = NEW.`organization_id`
				AND asset.`status` = 'ready'
		)
	)
)
BEGIN SELECT RAISE(ABORT, 'academy course review requires confirmed rights and a complete ready lesson structure'); END;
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
	OR NEW.`access_model` <> 'free'
	OR NEW.`price_minor` <> 0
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
			AND (module.`organization_id` <> NEW.`organization_id`
				OR module.`status` <> 'published')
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
			AND (lesson.`organization_id` <> NEW.`organization_id`
				OR lesson.`status` <> 'published')
	)
)
BEGIN SELECT RAISE(ABORT, 'academy publication requires exact owner evidence, confirmed rights, a verified instructor, and fully published children'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_no_delete`
BEFORE DELETE ON `academy_courses`
BEGIN SELECT RAISE(ABORT, 'academy courses cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_modules_scope_insert`
BEFORE INSERT ON `academy_modules`
WHEN NOT EXISTS (
	SELECT 1 FROM `academy_courses` course
	WHERE course.`programme_id` = NEW.`course_id`
		AND course.`organization_id` = NEW.`organization_id`
		AND course.`status` = 'draft'
)
OR (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND NOT EXISTS (
		SELECT 1
		FROM `academy_courses` course
		JOIN `channel_memberships` member
			ON member.`channel_id` = course.`instructor_channel_id`
			AND member.`organization_id` = course.`organization_id`
		WHERE course.`programme_id` = NEW.`course_id`
			AND member.`user_email` = NEW.`created_by`
			AND member.`status` = 'active'
			AND member.`role` IN ('brand_admin', 'brand_editor')
	)
)
OR NEW.`status` <> 'draft'
BEGIN SELECT RAISE(ABORT, 'academy module requires an authorized draft course in the same tenant'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_modules_transition_guard`
BEFORE UPDATE ON `academy_modules`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`create_idempotency_key` IS NOT OLD.`create_idempotency_key`
	OR NEW.`create_request_sha256` IS NOT OLD.`create_request_sha256`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR NOT EXISTS (
		SELECT 1 FROM `academy_courses` course
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND (
				course.`status` = 'draft'
				OR (course.`status` = 'approved'
					AND OLD.`status` = 'draft'
					AND NEW.`status` = 'published')
			)
	)
	OR (
		NOT EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`updated_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
		AND NOT EXISTS (
			SELECT 1
			FROM `academy_courses` course
			JOIN `channel_memberships` member
				ON member.`channel_id` = course.`instructor_channel_id`
				AND member.`organization_id` = course.`organization_id`
			WHERE course.`programme_id` = NEW.`course_id`
				AND member.`user_email` = NEW.`updated_by`
				AND member.`status` = 'active'
				AND member.`role` IN ('brand_admin', 'brand_editor')
		)
	)
	OR (
		OLD.`status` = 'draft'
		AND NEW.`status` = 'published'
		AND EXISTS (
			SELECT 1 FROM `academy_courses` course
			WHERE course.`programme_id` = NEW.`course_id`
				AND course.`organization_id` = NEW.`organization_id`
				AND course.`status` = 'approved'
		)
		AND NOT EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`updated_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
	)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (
			(OLD.`status` = 'draft' AND NEW.`status` IN ('published', 'archived'))
			OR (OLD.`status` = 'published' AND NEW.`status` = 'archived')
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy module tenant, identity, actor, version, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_modules_no_delete`
BEFORE DELETE ON `academy_modules`
BEGIN SELECT RAISE(ABORT, 'academy modules cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lessons_scope_insert`
BEFORE INSERT ON `academy_lessons`
WHEN NOT EXISTS (
	SELECT 1
	FROM `academy_courses` course
	JOIN `academy_modules` module
		ON module.`course_id` = course.`programme_id`
		AND module.`organization_id` = course.`organization_id`
	JOIN `episodes` episode
		ON episode.`programme_id` = course.`programme_id`
		AND episode.`organization_id` = course.`organization_id`
	WHERE course.`programme_id` = NEW.`course_id`
		AND course.`organization_id` = NEW.`organization_id`
		AND course.`status` = 'draft'
		AND module.`id` = NEW.`module_id`
		AND episode.`id` = NEW.`episode_id`
)
OR (
	NEW.`video_asset_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM `media_assets` asset
		WHERE asset.`id` = NEW.`video_asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
	)
)
OR (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND NOT EXISTS (
		SELECT 1
		FROM `academy_courses` course
		JOIN `channel_memberships` member
			ON member.`channel_id` = course.`instructor_channel_id`
			AND member.`organization_id` = course.`organization_id`
		WHERE course.`programme_id` = NEW.`course_id`
			AND member.`user_email` = NEW.`created_by`
			AND member.`status` = 'active'
			AND member.`role` IN ('brand_admin', 'brand_editor')
	)
)
OR NEW.`status` <> 'draft'
BEGIN SELECT RAISE(ABORT, 'academy lesson requires matching draft course, module, episode, media, and creator scope'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lessons_transition_guard`
BEFORE UPDATE ON `academy_lessons`
WHEN NEW.`episode_id` IS NOT OLD.`episode_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`module_id` IS NOT OLD.`module_id`
	OR NEW.`create_idempotency_key` IS NOT OLD.`create_idempotency_key`
	OR NEW.`create_request_sha256` IS NOT OLD.`create_request_sha256`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR NOT EXISTS (
		SELECT 1
		FROM `academy_courses` course
		JOIN `academy_modules` module
			ON module.`course_id` = course.`programme_id`
			AND module.`organization_id` = course.`organization_id`
		JOIN `episodes` episode
			ON episode.`programme_id` = course.`programme_id`
			AND episode.`organization_id` = course.`organization_id`
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND (
				course.`status` = 'draft'
				OR (course.`status` = 'approved'
					AND OLD.`status` = 'ready'
					AND NEW.`status` = 'published')
			)
			AND module.`id` = NEW.`module_id`
			AND episode.`id` = NEW.`episode_id`
	)
	OR (
		NEW.`video_asset_id` IS NOT NULL
		AND NOT EXISTS (
			SELECT 1 FROM `media_assets` asset
			WHERE asset.`id` = NEW.`video_asset_id`
				AND asset.`organization_id` = NEW.`organization_id`
		)
	)
	OR (
		OLD.`status` = 'ready'
		AND NEW.`status` = 'published'
		AND EXISTS (
			SELECT 1 FROM `academy_courses` course
			WHERE course.`programme_id` = NEW.`course_id`
				AND course.`organization_id` = NEW.`organization_id`
				AND course.`status` = 'approved'
		)
		AND NOT EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`updated_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
	)
	OR (
		NOT EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`updated_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
		AND NOT EXISTS (
			SELECT 1
			FROM `academy_courses` course
			JOIN `channel_memberships` member
				ON member.`channel_id` = course.`instructor_channel_id`
				AND member.`organization_id` = course.`organization_id`
			WHERE course.`programme_id` = NEW.`course_id`
				AND member.`user_email` = NEW.`updated_by`
				AND member.`status` = 'active'
				AND member.`role` IN ('brand_admin', 'brand_editor')
		)
	)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (
			(OLD.`status` = 'draft' AND NEW.`status` IN ('ready', 'published', 'archived'))
			OR (OLD.`status` = 'ready' AND NEW.`status` IN ('draft', 'published', 'archived'))
			OR (OLD.`status` = 'published' AND NEW.`status` = 'archived')
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy lesson tenant, identity, actor, version, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lessons_publish_guard`
BEFORE UPDATE OF `status` ON `academy_lessons`
WHEN NEW.`status` = 'published'
AND (
	NOT EXISTS (
		SELECT 1
		FROM `episodes` episode
		JOIN `content_revisions` revision
			ON revision.`id` = episode.`published_revision_id`
			AND revision.`organization_id` = episode.`organization_id`
			AND revision.`subject_type` = 'episode'
			AND revision.`subject_id` = episode.`id`
			AND revision.`status` = 'approved'
		WHERE episode.`id` = NEW.`episode_id`
			AND episode.`organization_id` = NEW.`organization_id`
			AND episode.`programme_id` = NEW.`course_id`
			AND episode.`status` = 'published'
			AND episode.`published_revision_id` IS NOT NULL
	)
	OR (
		NEW.`lesson_type` = 'video'
		AND NOT EXISTS (
			SELECT 1 FROM `media_assets` asset
			WHERE asset.`id` = NEW.`video_asset_id`
				AND asset.`organization_id` = NEW.`organization_id`
				AND asset.`status` = 'ready'
		)
	)
)
BEGIN SELECT RAISE(ABORT, 'published academy lesson requires a published episode revision and ready video'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lessons_no_delete`
BEFORE DELETE ON `academy_lessons`
BEGIN SELECT RAISE(ABORT, 'academy lessons cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_entitlements_scope_insert`
BEFORE INSERT ON `academy_entitlements`
WHEN NOT EXISTS (
	SELECT 1 FROM `academy_courses` course
	WHERE course.`programme_id` = NEW.`course_id`
		AND course.`organization_id` = NEW.`organization_id`
		AND course.`status` = 'published'
)
OR NOT EXISTS (
	SELECT 1 FROM `organization_memberships` owner
	WHERE owner.`organization_id` = NEW.`organization_id`
		AND owner.`user_email` = NEW.`granted_by`
		AND owner.`status` = 'active'
		AND owner.`role` IN ('owner', 'platform_owner')
)
BEGIN SELECT RAISE(ABORT, 'academy entitlement requires a published same-tenant course and active owner grant'); END;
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
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (OLD.`status` = 'active' AND NEW.`status` IN ('revoked', 'expired'))
	)
	OR (
		NEW.`status` = 'revoked'
		AND NOT EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`revoked_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
	)
	OR (NEW.`status` = 'expired' AND NEW.`expires_at` > CURRENT_TIMESTAMP)
BEGIN SELECT RAISE(ABORT, 'invalid academy entitlement tenant, identity, actor, version, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_entitlements_no_delete`
BEFORE DELETE ON `academy_entitlements`
BEGIN SELECT RAISE(ABORT, 'academy entitlements cannot be deleted'); END;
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
					AND entitlement.`starts_at` <= CURRENT_TIMESTAMP
					AND (entitlement.`expires_at` IS NULL OR entitlement.`expires_at` > CURRENT_TIMESTAMP)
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
CREATE TRIGGER IF NOT EXISTS `academy_enrollments_transition_guard`
BEFORE UPDATE ON `academy_enrollments`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`entitlement_id` IS NOT OLD.`entitlement_id`
	OR NEW.`account_user_id` IS NOT OLD.`account_user_id`
	OR NEW.`user_email` IS NOT OLD.`user_email`
	OR NEW.`enrolled_at` IS NOT OLD.`enrolled_at`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR (
		NEW.`updated_by` <> NEW.`user_email`
		AND NOT EXISTS (
			SELECT 1 FROM `organization_memberships` owner
			WHERE owner.`organization_id` = NEW.`organization_id`
				AND owner.`user_email` = NEW.`updated_by`
				AND owner.`status` = 'active'
				AND owner.`role` IN ('owner', 'platform_owner')
		)
	)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (OLD.`status` = 'active' AND NEW.`status` IN ('completed', 'withdrawn'))
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy enrollment tenant, identity, actor, version, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_enrollments_no_delete`
BEFORE DELETE ON `academy_enrollments`
BEGIN SELECT RAISE(ABORT, 'academy enrollments cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lesson_progress_scope_insert`
BEFORE INSERT ON `academy_lesson_progress`
WHEN NOT EXISTS (
	SELECT 1
	FROM `academy_enrollments` enrollment
	JOIN `academy_lessons` lesson
		ON lesson.`course_id` = enrollment.`course_id`
		AND lesson.`organization_id` = enrollment.`organization_id`
	WHERE enrollment.`id` = NEW.`enrollment_id`
		AND enrollment.`organization_id` = NEW.`organization_id`
		AND enrollment.`status` = 'active'
		AND lesson.`episode_id` = NEW.`lesson_episode_id`
		AND lesson.`status` = 'published'
)
BEGIN SELECT RAISE(ABORT, 'academy progress requires an active same-tenant enrollment and published course lesson'); END;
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
BEGIN SELECT RAISE(ABORT, 'invalid academy lesson progress identity, version, event, or monotonic lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_lesson_progress_no_delete`
BEFORE DELETE ON `academy_lesson_progress`
BEGIN SELECT RAISE(ABORT, 'academy lesson progress cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_marketing_scope_insert`
BEFORE INSERT ON `academy_marketing_opportunities`
WHEN NOT EXISTS (
	SELECT 1 FROM `organization_memberships` owner
	WHERE owner.`organization_id` = NEW.`organization_id`
		AND owner.`user_email` = NEW.`created_by`
		AND owner.`status` = 'active'
		AND owner.`role` IN ('owner', 'platform_owner')
)
OR NEW.`updated_by` <> NEW.`created_by`
OR NEW.`status` <> 'draft'
OR NEW.`automatic_activation` <> 0
OR NOT EXISTS (
	SELECT 1 FROM `channels` scope_channel
	WHERE scope_channel.`id` = NEW.`academy_channel_id`
		AND scope_channel.`organization_id` = NEW.`organization_id`
)
OR (
	NEW.`scope_type` = 'academy'
	AND NOT EXISTS (
		SELECT 1 FROM `channels` academy
		WHERE academy.`id` = NEW.`academy_channel_id`
			AND academy.`organization_id` = NEW.`organization_id`
			AND academy.`slug` = 'academy'
	)
)
OR (
	NEW.`scope_type` = 'subchannel'
	AND NOT EXISTS (
		SELECT 1
		FROM `channel_hierarchy` hierarchy
		JOIN `channels` academy ON academy.`id` = hierarchy.`parent_channel_id`
		WHERE hierarchy.`organization_id` = NEW.`organization_id`
			AND hierarchy.`child_channel_id` = NEW.`academy_channel_id`
			AND hierarchy.`status` = 'active'
			AND academy.`organization_id` = NEW.`organization_id`
			AND academy.`slug` = 'academy'
	)
)
OR (
	NEW.`scope_type` IN ('course', 'module', 'lesson')
	AND NOT EXISTS (
		SELECT 1
		FROM `academy_courses` course
		LEFT JOIN `academy_modules` module
			ON module.`id` = NEW.`module_id`
			AND module.`course_id` = course.`programme_id`
			AND module.`organization_id` = course.`organization_id`
		LEFT JOIN `academy_lessons` lesson
			ON lesson.`episode_id` = NEW.`lesson_episode_id`
			AND lesson.`module_id` = module.`id`
			AND lesson.`course_id` = course.`programme_id`
			AND lesson.`organization_id` = course.`organization_id`
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND course.`academy_channel_id` = NEW.`academy_channel_id`
			AND (NEW.`scope_type` = 'course'
				OR (NEW.`scope_type` = 'module' AND module.`id` IS NOT NULL)
				OR (NEW.`scope_type` = 'lesson' AND lesson.`episode_id` IS NOT NULL))
	)
)
BEGIN SELECT RAISE(ABORT, 'academy marketing opportunity requires owner-controlled same-tenant Academy scope'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_marketing_transition_guard`
BEFORE UPDATE ON `academy_marketing_opportunities`
WHEN NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`scope_type` IS NOT OLD.`scope_type`
	OR NEW.`scope_ref` IS NOT OLD.`scope_ref`
	OR NEW.`academy_channel_id` IS NOT OLD.`academy_channel_id`
	OR NEW.`course_id` IS NOT OLD.`course_id`
	OR NEW.`module_id` IS NOT OLD.`module_id`
	OR NEW.`lesson_episode_id` IS NOT OLD.`lesson_episode_id`
	OR NEW.`create_idempotency_key` IS NOT OLD.`create_idempotency_key`
	OR NEW.`create_request_sha256` IS NOT OLD.`create_request_sha256`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`automatic_activation` <> 0
	OR NEW.`version` <> OLD.`version` + 1
	OR NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`updated_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	OR (
		NEW.`brand_channel_id` IS NOT NULL
		AND NOT EXISTS (
			SELECT 1 FROM `channels` brand
			WHERE brand.`id` = NEW.`brand_channel_id`
				AND brand.`organization_id` = NEW.`organization_id`
		)
	)
	OR (
		NEW.`status` IS NOT OLD.`status`
		AND NOT (
			(OLD.`status` = 'draft' AND NEW.`status` IN ('open', 'archived'))
			OR (OLD.`status` = 'open' AND NEW.`status` IN ('reserved', 'closed', 'archived'))
			OR (OLD.`status` = 'reserved' AND NEW.`status` IN ('open', 'active', 'closed', 'archived'))
			OR (OLD.`status` = 'active' AND NEW.`status` IN ('closed', 'archived'))
			OR (OLD.`status` = 'closed' AND NEW.`status` = 'archived')
		)
	)
	OR (
		NEW.`status` = 'active'
		AND (
			NOT EXISTS (
				SELECT 1 FROM `channels` brand
				WHERE brand.`id` = NEW.`brand_channel_id`
					AND brand.`organization_id` = NEW.`organization_id`
					AND brand.`verification_status` = 'verified'
					AND brand.`publishing_status` = 'active'
			)
			OR (NEW.`scope_type` = 'course' AND NOT EXISTS (
				SELECT 1 FROM `academy_courses` course
				WHERE course.`programme_id` = NEW.`course_id`
					AND course.`organization_id` = NEW.`organization_id`
					AND course.`status` = 'published'
			))
			OR (NEW.`scope_type` = 'module' AND NOT EXISTS (
				SELECT 1 FROM `academy_modules` module
				WHERE module.`id` = NEW.`module_id`
					AND module.`organization_id` = NEW.`organization_id`
					AND module.`course_id` = NEW.`course_id`
					AND module.`status` = 'published'
			))
			OR (NEW.`scope_type` = 'lesson' AND NOT EXISTS (
				SELECT 1 FROM `academy_lessons` lesson
				WHERE lesson.`episode_id` = NEW.`lesson_episode_id`
					AND lesson.`organization_id` = NEW.`organization_id`
					AND lesson.`course_id` = NEW.`course_id`
					AND lesson.`module_id` = NEW.`module_id`
					AND lesson.`status` = 'published'
			))
		)
	)
BEGIN SELECT RAISE(ABORT, 'invalid academy marketing owner, tenant, identity, version, brand, scope, or lifecycle mutation'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_marketing_no_delete`
BEFORE DELETE ON `academy_marketing_opportunities`
BEGIN SELECT RAISE(ABORT, 'academy marketing opportunities cannot be deleted'); END;
--> statement-breakpoint
-- Version 48 deliberately seeds no instructor, course, learner, entitlement,
-- enrollment, progress, or marketing rows. Existing Academy/Firearms 101
-- channels and hierarchy are left untouched.
