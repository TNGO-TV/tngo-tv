CREATE TABLE `newsletter_preferences` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`email` text NOT NULL,
	`external_id` text NOT NULL,
	`status` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`source` text NOT NULL,
	`consent_text_version` text NOT NULL,
	`request_sha256` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `newsletter_preferences_org_check` CHECK(`organization_id` = 'org_tngo'),
	CONSTRAINT `newsletter_preferences_status_check` CHECK(`status` IN ('subscribed','unsubscribed')),
	CONSTRAINT `newsletter_preferences_version_check` CHECK(typeof(`version`) = 'integer' AND `version` > 0),
	CONSTRAINT `newsletter_preferences_hash_check` CHECK(length(`request_sha256`) = 64 AND `request_sha256` NOT GLOB '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `newsletter_preferences_org_email_unique` ON `newsletter_preferences` (`organization_id`,`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `newsletter_preferences_external_id_unique` ON `newsletter_preferences` (`external_id`);--> statement-breakpoint
CREATE INDEX `newsletter_preferences_status_updated_idx` ON `newsletter_preferences` (`organization_id`,`status`,`updated_at`);
--> statement-breakpoint
-- Candidate only: this migration has not been applied to production.
CREATE TABLE `newsletter_preference_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`account_user_id` text NOT NULL,
	`request_key_sha256` text NOT NULL,
	`request_sha256` text NOT NULL,
	`preference_id` text NOT NULL,
	`result_json` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`preference_id`) REFERENCES `newsletter_preferences`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `newsletter_preference_receipts_org_check` CHECK(`organization_id` = 'org_tngo'),
	CONSTRAINT `newsletter_preference_receipts_account_check` CHECK(length(`account_user_id`) BETWEEN 1 AND 200),
	CONSTRAINT `newsletter_preference_receipts_key_check` CHECK(length(`request_key_sha256`) = 64 AND `request_key_sha256` NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT `newsletter_preference_receipts_payload_check` CHECK(length(`request_sha256`) = 64 AND `request_sha256` NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT `newsletter_preference_receipts_result_check` CHECK(json_valid(`result_json`))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `newsletter_preference_receipts_principal_key_unique` ON `newsletter_preference_receipts` (`organization_id`,`account_user_id`,`request_key_sha256`);
