CREATE TABLE IF NOT EXISTS `media_recovery_checks` (
	`job_id` text PRIMARY KEY NOT NULL,
	`provider_asset_id` text NOT NULL,
	`provider_attempt` integer NOT NULL,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`outcome` text NOT NULL,
	`error_code` text,
	`checked_at` text NOT NULL,
	`next_check_at` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `media_processing_jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `media_recovery_runs` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`lease_token` text,
	`lease_until` text NOT NULL,
	`started_at` text NOT NULL,
	`completed_at` text,
	`result_json` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
