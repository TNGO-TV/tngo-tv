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
