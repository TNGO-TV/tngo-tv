CREATE TABLE IF NOT EXISTS `partner_events` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`message_id` text NOT NULL,
	`message_version` integer NOT NULL,
	`slot_key` text NOT NULL,
	`event_type` text NOT NULL,
	`page_path` text DEFAULT '/' NOT NULL,
	`request_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`message_id`) REFERENCES `partner_messages`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "partner_events_type_check" CHECK("partner_events"."event_type" IN ('impression', 'click'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `partner_events_dedupe_unique` ON `partner_events` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `partner_events_message_created_idx` ON `partner_events` (`message_id`,`event_type`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `partner_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`internal_name` text NOT NULL,
	`partner_name` text NOT NULL,
	`disclosure_label` text DEFAULT 'partner_message' NOT NULL,
	`headline` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`cta_label` text DEFAULT '' NOT NULL,
	`desktop_asset_id` text,
	`alt_text` text DEFAULT '' NOT NULL,
	`destination_url` text,
	`destination_host` text,
	`slot_key` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`presentation_theme` text DEFAULT 'signal' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`starts_at` text,
	`ends_at` text,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`archived_at` text,
	`deleted_at` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`desktop_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "partner_messages_disclosure_check" CHECK("partner_messages"."disclosure_label" IN ('partner_message', 'presented_by', 'tngo_house_message')),
	CONSTRAINT "partner_messages_slot_check" CHECK("partner_messages"."slot_key" IN ('home_after_origin', 'home_after_hunting', 'home_before_events')),
	CONSTRAINT "partner_messages_theme_check" CHECK("partner_messages"."presentation_theme" IN ('signal', 'field', 'studio')),
	CONSTRAINT "partner_messages_status_check" CHECK("partner_messages"."status" IN ('draft', 'scheduled', 'active', 'paused', 'archived', 'deleted')),
	CONSTRAINT "partner_messages_position_check" CHECK("partner_messages"."position" >= 0),
	CONSTRAINT "partner_messages_version_check" CHECK("partner_messages"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `partner_messages_creator_idempotency_unique` ON `partner_messages` (`organization_id`,`created_by`,`create_idempotency_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `partner_messages_live_slot_idx` ON `partner_messages` (`organization_id`,`slot_key`,`status`,`position`);--> statement-breakpoint
INSERT OR IGNORE INTO `partner_messages`
  (`id`, `organization_id`, `internal_name`, `partner_name`, `disclosure_label`,
   `headline`, `body`, `cta_label`, `desktop_asset_id`, `alt_text`,
   `destination_url`, `destination_host`, `slot_key`, `position`,
   `presentation_theme`, `status`, `starts_at`, `ends_at`,
   `create_idempotency_key`, `create_request_sha256`, `version`,
   `created_by`, `updated_by`, `created_at`, `updated_at`, `archived_at`, `deleted_at`)
SELECT
  'partner_house_origin_v11', 'org_tngo', 'TNGO Origin launch signal', 'TNGO TV',
  'tngo_house_message', 'Original stories need an independent signal.',
  'TNGO Origin is preparing trailers for exclusive, TNGO-produced programming.',
  'Explore TNGO Origin', NULL, '', '/#tngo-origin', 'tngotv.com',
  'home_after_origin', 10, 'signal', 'active', NULL, NULL,
  'seed:v11:home_after_origin',
  'b37d3dfce8bab7e632e8a4d059fd40d61fb49c866390a7708bf8267b4f941ab2',
  1, 'system@tngotv.com', 'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL, NULL
FROM `organizations` WHERE `id` = 'org_tngo';--> statement-breakpoint
INSERT OR IGNORE INTO `partner_messages`
  (`id`, `organization_id`, `internal_name`, `partner_name`, `disclosure_label`,
   `headline`, `body`, `cta_label`, `desktop_asset_id`, `alt_text`,
   `destination_url`, `destination_host`, `slot_key`, `position`,
   `presentation_theme`, `status`, `starts_at`, `ends_at`,
   `create_idempotency_key`, `create_request_sha256`, `version`,
   `created_by`, `updated_by`, `created_at`, `updated_at`, `archived_at`, `deleted_at`)
SELECT
  'partner_house_field_v11', 'org_tngo', 'Shooting and hunting channel signal', 'TNGO TV',
  'tngo_house_message', 'The field deserves better coverage.',
  'Shooting sports and hunting, built as permanent channels—not seasonal content.',
  'See the channels', NULL, '', '/#shooting-sports', 'tngotv.com',
  'home_after_hunting', 10, 'field', 'active', NULL, NULL,
  'seed:v11:home_after_hunting',
  '24ed7d5b1a06108ebc048cd32e16dc69d0588e7a1df2bb7a15d8f25340738d68',
  1, 'system@tngotv.com', 'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL, NULL
FROM `organizations` WHERE `id` = 'org_tngo';--> statement-breakpoint
INSERT OR IGNORE INTO `partner_messages`
  (`id`, `organization_id`, `internal_name`, `partner_name`, `disclosure_label`,
   `headline`, `body`, `cta_label`, `desktop_asset_id`, `alt_text`,
   `destination_url`, `destination_host`, `slot_key`, `position`,
   `presentation_theme`, `status`, `starts_at`, `ends_at`,
   `create_idempotency_key`, `create_request_sha256`, `version`,
   `created_by`, `updated_by`, `created_at`, `updated_at`, `archived_at`, `deleted_at`)
SELECT
  'partner_house_brands_v11', 'org_tngo', 'Verified channel separation signal', 'TNGO TV',
  'tngo_house_message', 'Official channels. Independent editorial.',
  'Verified brand stories stay clearly sourced and separate from TNGO reporting.',
  'Meet the founding brands', NULL, '', '/#brands', 'tngotv.com',
  'home_before_events', 10, 'studio', 'active', NULL, NULL,
  'seed:v11:home_before_events',
  '3636baf5ce30c52f4c29789769d1c115610e9753ca2e8c6c73864c6ea5217a5c',
  1, 'system@tngotv.com', 'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL, NULL
FROM `organizations` WHERE `id` = 'org_tngo';
