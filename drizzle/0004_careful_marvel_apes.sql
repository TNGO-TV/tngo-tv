CREATE TABLE IF NOT EXISTS `channel_hierarchy` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`parent_channel_id` text NOT NULL,
	`child_channel_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`child_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "channel_hierarchy_no_self_parent" CHECK("channel_hierarchy"."parent_channel_id" <> "channel_hierarchy"."child_channel_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_hierarchy_child_unique` ON `channel_hierarchy` (`child_channel_id`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `channel_hierarchy_parent_position_unique` ON `channel_hierarchy` (`parent_channel_id`,`position`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `channel_hierarchy_parent_status_idx` ON `channel_hierarchy` (`parent_channel_id`,`status`);--> statement-breakpoint

INSERT OR IGNORE INTO `channels`
  (`id`, `organization_id`, `slug`, `name`, `description`, `channel_type`,
   `verification_status`, `publishing_status`, `version`, `created_at`, `updated_at`)
SELECT
  'channel_academy', `id`, 'academy', 'Academy',
  'TNGO’s parent learning channel for responsible firearms knowledge and owner education.',
  'platform', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';--> statement-breakpoint

INSERT OR IGNORE INTO `channels`
  (`id`, `organization_id`, `slug`, `name`, `description`, `channel_type`,
   `verification_status`, `publishing_status`, `version`, `created_at`, `updated_at`)
SELECT
  'channel_firearms_101', `id`, 'firearms-101', 'Firearms 101',
  'Safety-first education for responsible owners: handling, familiarisation, cleaning, maintenance and storage.',
  'platform', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';--> statement-breakpoint

INSERT OR IGNORE INTO `channels`
  (`id`, `organization_id`, `slug`, `name`, `description`, `channel_type`,
   `verification_status`, `publishing_status`, `version`, `created_at`, `updated_at`)
SELECT
  'channel_manufacturer_079d83040836190d', `id`, 'hardy-rifles', 'Hardy Rifles',
  'Hardy Rifles’ official channel for product films, owner education, engineering explainers and stories from the field.',
  'manufacturer', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';--> statement-breakpoint

INSERT OR IGNORE INTO `channels`
  (`id`, `organization_id`, `slug`, `name`, `description`, `channel_type`,
   `verification_status`, `publishing_status`, `version`, `created_at`, `updated_at`)
SELECT
  'channel_manufacturer_d0cdc8c13252ee71', `id`, 'pof-usa', 'POF USA',
  'POF USA’s official channel for product education, familiarisation, maintenance and company programming.',
  'manufacturer', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';--> statement-breakpoint

INSERT OR IGNORE INTO `channels`
  (`id`, `organization_id`, `slug`, `name`, `description`, `channel_type`,
   `verification_status`, `publishing_status`, `version`, `created_at`, `updated_at`)
SELECT
  'channel_manufacturer_c0628219d1c60484', `id`, 'archon-firearms', 'Archon Firearms',
  'Archon Firearms’ official channel for product education, familiarisation, maintenance and company programming.',
  'manufacturer', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';--> statement-breakpoint

INSERT OR IGNORE INTO `channels`
  (`id`, `organization_id`, `slug`, `name`, `description`, `channel_type`,
   `verification_status`, `publishing_status`, `version`, `created_at`, `updated_at`)
SELECT
  'channel_manufacturer_8ccca35bf9c8b067', `id`, 'grayboe-rifle-stocks', 'Grayboe Rifle Stocks',
  'Grayboe Rifle Stocks’ official channel for stock education, product journeys, fitment guidance and stories from the field.',
  'manufacturer', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';--> statement-breakpoint

UPDATE `channels`
SET `name` = 'Academy',
    `description` = 'TNGO’s parent learning channel for responsible firearms knowledge and owner education.',
    `channel_type` = 'platform',
    `verification_status` = 'verified',
    `publishing_status` = 'active',
    `version` = `version` + 1,
    `updated_at` = CURRENT_TIMESTAMP
WHERE `organization_id` = 'org_tngo' AND `slug` = 'academy'
  AND (`name` <> 'Academy'
    OR `description` <> 'TNGO’s parent learning channel for responsible firearms knowledge and owner education.'
    OR `channel_type` <> 'platform'
    OR `verification_status` <> 'verified'
    OR `publishing_status` <> 'active');--> statement-breakpoint

UPDATE `channels`
SET `name` = 'Firearms 101',
    `channel_type` = 'platform',
    `verification_status` = 'verified',
    `publishing_status` = 'active',
    `version` = `version` + 1,
    `updated_at` = CURRENT_TIMESTAMP
WHERE `organization_id` = 'org_tngo' AND `slug` = 'firearms-101'
  AND (`name` <> 'Firearms 101'
    OR `channel_type` <> 'platform'
    OR `verification_status` <> 'verified'
    OR `publishing_status` <> 'active');--> statement-breakpoint

UPDATE `channels`
SET `name` = CASE `slug`
      WHEN 'hardy-rifles' THEN 'Hardy Rifles'
      WHEN 'pof-usa' THEN 'POF USA'
      WHEN 'archon-firearms' THEN 'Archon Firearms'
      WHEN 'grayboe-rifle-stocks' THEN 'Grayboe Rifle Stocks'
      ELSE `name`
    END,
    `description` = CASE `slug`
      WHEN 'hardy-rifles' THEN 'Hardy Rifles’ official channel for product films, owner education, engineering explainers and stories from the field.'
      WHEN 'pof-usa' THEN 'POF USA’s official channel for product education, familiarisation, maintenance and company programming.'
      WHEN 'archon-firearms' THEN 'Archon Firearms’ official channel for product education, familiarisation, maintenance and company programming.'
      WHEN 'grayboe-rifle-stocks' THEN 'Grayboe Rifle Stocks’ official channel for stock education, product journeys, fitment guidance and stories from the field.'
      ELSE `description`
    END,
    `channel_type` = 'manufacturer',
    `verification_status` = 'verified',
    `publishing_status` = 'active',
    `version` = `version` + 1,
    `updated_at` = CURRENT_TIMESTAMP
WHERE `organization_id` = 'org_tngo'
  AND `slug` IN ('hardy-rifles', 'pof-usa', 'archon-firearms', 'grayboe-rifle-stocks')
  AND (`name` <> CASE `slug`
      WHEN 'hardy-rifles' THEN 'Hardy Rifles'
      WHEN 'pof-usa' THEN 'POF USA'
      WHEN 'archon-firearms' THEN 'Archon Firearms'
      WHEN 'grayboe-rifle-stocks' THEN 'Grayboe Rifle Stocks'
      ELSE `name`
    END
    OR `description` <> CASE `slug`
      WHEN 'hardy-rifles' THEN 'Hardy Rifles’ official channel for product films, owner education, engineering explainers and stories from the field.'
      WHEN 'pof-usa' THEN 'POF USA’s official channel for product education, familiarisation, maintenance and company programming.'
      WHEN 'archon-firearms' THEN 'Archon Firearms’ official channel for product education, familiarisation, maintenance and company programming.'
      WHEN 'grayboe-rifle-stocks' THEN 'Grayboe Rifle Stocks’ official channel for stock education, product journeys, fitment guidance and stories from the field.'
      ELSE `description`
    END
    OR `channel_type` <> 'manufacturer'
    OR `verification_status` <> 'verified'
    OR `publishing_status` <> 'active');--> statement-breakpoint

INSERT OR IGNORE INTO `channel_hierarchy`
  (`id`, `organization_id`, `parent_channel_id`, `child_channel_id`, `position`, `status`, `version`, `created_at`, `updated_at`)
SELECT
  'hierarchy_academy_firearms_101', 'org_tngo', parent.`id`, child.`id`, 0, 'active', 1,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels` AS parent
JOIN `channels` AS child ON child.`organization_id` = parent.`organization_id`
WHERE parent.`organization_id` = 'org_tngo'
  AND parent.`slug` = 'academy'
  AND child.`slug` = 'firearms-101';--> statement-breakpoint

INSERT OR IGNORE INTO `channel_relationship_disclosures`
  (`id`, `organization_id`, `channel_id`, `disclosure_kind`, `disclosure_text`,
   `legal_entity_name`, `version`, `status`, `recorded_by`, `effective_from`, `created_at`)
SELECT
  'authorship_hardy-rifles_v1', 'org_tngo', `id`, 'official_channel_authorship',
  'From Hardy Rifles’ official channel.', NULL, 1, 'active',
  'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels`
WHERE `organization_id` = 'org_tngo' AND `slug` = 'hardy-rifles'
  AND NOT EXISTS (
    SELECT 1 FROM `channel_relationship_disclosures`
    WHERE `channel_id` = `channels`.`id`
      AND `disclosure_kind` = 'official_channel_authorship'
  );--> statement-breakpoint

INSERT OR IGNORE INTO `channel_relationship_disclosures`
  (`id`, `organization_id`, `channel_id`, `disclosure_kind`, `disclosure_text`,
   `legal_entity_name`, `version`, `status`, `recorded_by`, `effective_from`, `created_at`)
SELECT
  'authorship_pof-usa_v1', 'org_tngo', `id`, 'official_channel_authorship',
  'From POF USA’s official channel.', NULL, 1, 'active',
  'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels`
WHERE `organization_id` = 'org_tngo' AND `slug` = 'pof-usa'
  AND NOT EXISTS (
    SELECT 1 FROM `channel_relationship_disclosures`
    WHERE `channel_id` = `channels`.`id`
      AND `disclosure_kind` = 'official_channel_authorship'
  );--> statement-breakpoint

INSERT OR IGNORE INTO `channel_relationship_disclosures`
  (`id`, `organization_id`, `channel_id`, `disclosure_kind`, `disclosure_text`,
   `legal_entity_name`, `version`, `status`, `recorded_by`, `effective_from`, `created_at`)
SELECT
  'authorship_archon-firearms_v1', 'org_tngo', `id`, 'official_channel_authorship',
  'From Archon Firearms’ official channel.', NULL, 1, 'active',
  'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels`
WHERE `organization_id` = 'org_tngo' AND `slug` = 'archon-firearms'
  AND NOT EXISTS (
    SELECT 1 FROM `channel_relationship_disclosures`
    WHERE `channel_id` = `channels`.`id`
      AND `disclosure_kind` = 'official_channel_authorship'
  );--> statement-breakpoint

INSERT OR IGNORE INTO `channel_relationship_disclosures`
  (`id`, `organization_id`, `channel_id`, `disclosure_kind`, `disclosure_text`,
   `legal_entity_name`, `version`, `status`, `recorded_by`, `effective_from`, `created_at`)
SELECT
  'authorship_grayboe-rifle-stocks_v1', 'org_tngo', `id`, 'official_channel_authorship',
  'From Grayboe Rifle Stocks’ official channel.', NULL, 1, 'active',
  'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels`
WHERE `organization_id` = 'org_tngo' AND `slug` = 'grayboe-rifle-stocks'
  AND NOT EXISTS (
    SELECT 1 FROM `channel_relationship_disclosures`
    WHERE `channel_id` = `channels`.`id`
      AND `disclosure_kind` = 'official_channel_authorship'
  );--> statement-breakpoint

INSERT OR IGNORE INTO `channel_relationship_disclosures`
  (`id`, `organization_id`, `channel_id`, `disclosure_kind`, `disclosure_text`,
   `legal_entity_name`, `version`, `status`, `recorded_by`, `effective_from`, `created_at`)
SELECT
  'relationship_hardy-rifles_us_distribution_v2', 'org_tngo', `id`,
  'related_party_distribution',
  'A company related to TNGO is Hardy Rifles'' U.S. distributor. This commercial relationship does not control TNGO editorial coverage.',
  NULL, 2, 'active', 'system@tngotv.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `channels`
WHERE `organization_id` = 'org_tngo' AND `slug` = 'hardy-rifles'
  AND NOT EXISTS (
    SELECT 1 FROM `channel_relationship_disclosures`
    WHERE `channel_id` = `channels`.`id`
      AND `disclosure_kind` = 'related_party_distribution'
      AND `status` = 'active'
  );--> statement-breakpoint

INSERT OR IGNORE INTO `audit_events`
  (`id`, `organization_id`, `actor_email`, `action`, `entity_type`, `entity_id`,
   `request_id`, `payload_json`, `created_at`)
SELECT
  'audit_v11_foundation', 'org_tngo', 'system@tngotv.com',
  'version_11_foundation_migrated', 'site_version', '11', 'migration_0004',
  '{"academy_parent":"firearms-101","verified_brand_channels":4,"media_seeded":false}',
  CURRENT_TIMESTAMP
FROM `organizations`
WHERE `id` = 'org_tngo';
