CREATE TABLE `brand_enquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`public_reference` text NOT NULL,
	`organization_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`recipient_label` text NOT NULL,
	`recipient_email` text NOT NULL,
	`sender_name` text NOT NULL,
	`reply_email` text NOT NULL,
	`country` text DEFAULT '' NOT NULL,
	`subject` text NOT NULL,
	`message` text NOT NULL,
	`message_sha256` text NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`create_request_sha256` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`handled_by` text,
	`handled_at` text,
	`consent_confirmed` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "brand_enquiries_status_check" CHECK("brand_enquiries"."status" IN ('new', 'reviewed', 'forwarded', 'closed', 'spam'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `brand_enquiries_public_reference_unique` ON `brand_enquiries` (`public_reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `brand_enquiries_create_idempotency_unique` ON `brand_enquiries` (`organization_id`,`create_idempotency_key`);--> statement-breakpoint
CREATE INDEX `brand_enquiries_channel_status_created_idx` ON `brand_enquiries` (`channel_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `brand_enquiries_reply_created_idx` ON `brand_enquiries` (`reply_email`,`created_at`);--> statement-breakpoint
ALTER TABLE `media_assets` ADD `stream_access_policy` text DEFAULT 'unverified' NOT NULL;--> statement-breakpoint
ALTER TABLE `media_upload_parts` ADD `archive_verified_at` text;--> statement-breakpoint
CREATE INDEX `media_upload_parts_verification_idx` ON `media_upload_parts` (`upload_id`,`archive_verified_at`,`part_number`);--> statement-breakpoint
ALTER TABLE `media_uploads` ADD `target_media_id` text REFERENCES official_channel_media(id);--> statement-breakpoint
ALTER TABLE `media_uploads` ADD `intake_source` text DEFAULT 'owner_assisted' NOT NULL;--> statement-breakpoint
ALTER TABLE `media_uploads` ADD `archive_verification_status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `media_uploads` ADD `archive_verification_claim` text;--> statement-breakpoint
ALTER TABLE `media_uploads` ADD `archive_verification_claimed_at` text;--> statement-breakpoint
ALTER TABLE `media_uploads` ADD `archive_verified_at` text;--> statement-breakpoint
CREATE INDEX `media_uploads_target_created_idx` ON `media_uploads` (`target_media_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `media_uploads_archive_verification_idx` ON `media_uploads` (`organization_id`,`archive_verification_status`,`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `media_uploads_target_open_unique` ON `media_uploads` (`target_media_id`) WHERE "media_uploads"."target_media_id" IS NOT NULL AND "media_uploads"."status" IN ('initiated', 'uploading', 'completing', 'uploaded_unverified', 'archive_validated', 'aborting');--> statement-breakpoint
ALTER TABLE `official_channel_media` ADD `release_version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `official_channel_media` ADD `public_approved_at` text;--> statement-breakpoint
ALTER TABLE `official_channel_media` ADD `public_approved_by` text;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `media_upload_parts_no_update`;
--> statement-breakpoint
CREATE TRIGGER `media_upload_parts_no_update`
BEFORE UPDATE ON `media_upload_parts`
WHEN NOT (
  OLD.`archive_verified_at` IS NULL
  AND NEW.`archive_verified_at` IS NOT NULL
  AND NEW.`id` IS OLD.`id`
  AND NEW.`upload_id` IS OLD.`upload_id`
  AND NEW.`part_number` IS OLD.`part_number`
  AND NEW.`etag` IS OLD.`etag`
  AND NEW.`sha256` IS OLD.`sha256`
  AND NEW.`byte_size` IS OLD.`byte_size`
  AND NEW.`uploaded_by` IS OLD.`uploaded_by`
  AND NEW.`created_at` IS OLD.`created_at`
  AND NEW.`updated_at` >= OLD.`updated_at`
)
BEGIN
  SELECT RAISE(ABORT, 'media_upload_parts are immutable integrity evidence');
END;
--> statement-breakpoint
UPDATE `media_uploads` AS `mu`
SET `target_media_id` = (
  SELECT `ocm`.`id`
  FROM `official_channel_media` AS `ocm`
  WHERE `ocm`.`organization_id` = `mu`.`organization_id`
    AND `ocm`.`channel_id` = `mu`.`channel_id`
    AND `ocm`.`archive_asset_id` = `mu`.`asset_id`
  LIMIT 1
)
WHERE `mu`.`target_media_id` IS NULL
  AND EXISTS (
    SELECT 1
    FROM `official_channel_media` AS `ocm`
    WHERE `ocm`.`organization_id` = `mu`.`organization_id`
      AND `ocm`.`channel_id` = `mu`.`channel_id`
      AND `ocm`.`archive_asset_id` = `mu`.`asset_id`
  );
--> statement-breakpoint
UPDATE `official_channel_media`
SET `inclusion_status` = 'included_public',
    `release_status` = 'public_preview',
    `automatic_publish` = 0,
    `automatic_syndication` = 0,
    `public_approved_at` = COALESCE(`public_approved_at`, CURRENT_TIMESTAMP),
    `public_approved_by` = COALESCE(`public_approved_by`, 'system@tngotv.com'),
    `release_version` = `release_version` + 1,
    `updated_at` = CURRENT_TIMESTAMP
WHERE `organization_id` = 'org_tngo'
  AND `id` IN (
    'official_media_93be5815878deaf09e3eb97a',
    'official_media_f98f69e15fb3bfb7b057dffa',
    'official_media_5e56f0c624601c8fe66c7903',
    'official_media_a986adfae8063612b406d420',
    'official_media_74b2cf0f0a12722b146f3517',
    'official_media_02d4462773fbd3e3771d436a',
    'official_media_67866457defe0e303ef80566',
    'official_media_23e85433d986d88dac9ee186',
    'official_media_eba37d6c2618d7a8a7c6d402',
    'official_media_15cfb8ec09dbae38cdca52b9',
    'official_media_f1d146a0fb9e59884d1992eb',
    'official_media_afc85b18f7707e66ddbc6552',
    'official_media_35a35deadfe39aa7e08e33d8',
    'official_media_d80b250e35167aa130561de2',
    'official_media_c5b23e171b1e035b473bf173',
    'official_media_9ba4f05edb1f32cd9e12a624',
    'official_media_9f988e025f8b1d4da10a3b8c',
    'official_media_13b142a9237210201fa15479',
    'official_media_45f69c73268bc65abb064ecf',
    'official_media_3e29e24d567c577a0214406e',
    'official_media_fc246fcccacea51db043543a',
    'official_media_6024ac34408be47c4bf9206f',
    'official_media_2c2bdd092e7c4f331a94d80d',
    'official_media_ec3af987a91644f536e934b6',
    'official_media_8e2ecabc535cd6f581506faf',
    'official_media_091803bdc965588b82f4c84e',
    'official_media_0d49f67a1b4ce5622c7cde27',
    'official_media_a58813379adedaaf544b1bf2',
    'official_media_5ff92ea60558e1e96acd4a5d',
    'official_media_7a7aa7fd2943c0e7a085cbd5',
    'official_media_676bc2ec5992524f3fafcd9c',
    'official_media_2f01e6d8cb6171bb326f1ca2',
    'official_media_b059e08501862ad6fa2d8d41',
    'official_media_b7051ff07af1b6cf4afeb860',
    'official_media_784bf4a9a03c8f771812e84d',
    'official_media_70ec81b8a87339ec21e8bb43',
    'official_media_2bff7fc3e08206e21c672134',
    'official_media_a975388b8c99f66125cc784c',
    'official_media_c60e0b58b5e2b3a7605789c5',
    'official_media_41a2585066f8caef7eaaa204',
    'official_media_f8678782fdec02be6d3d2a57',
    'official_media_16f5a7cf64c6b287a382d991',
    'official_media_f3842d02ee3a9feb0d2c9e45',
    'official_media_1aa7fae48a37c4585f06dfdb',
    'official_media_8485c48959c0c547e9bafbf1',
    'official_media_db19a76202fcf8a61b506733',
    'official_media_a49fa0235d9f291851944fb6',
    'official_media_5b02bdbf5f06960a22176fec',
    'official_media_ad79793346f760e6ee59e2c8',
    'official_media_5e52ade43ac46aece72958f6',
    'official_media_ab958077b4908597fe19cf21',
    'official_media_3d5fb71588264ac61d5fa99f',
    'official_media_00616a2d25503027ee02fdd8',
    'official_media_26bb176ecae9c2a07244ecf3',
    'official_media_217e88556e2d9f042247c515',
    'official_media_cfbf4455de03d0552ef7e98e',
    'official_media_32674abda8069c35a76b0a32',
    'official_media_5a685b1f05c61047268c7484',
    'official_media_a9b950837f13792727fe498e',
    'official_media_7f88b811ead216d2ed6885e1',
    'official_media_1705e71384c775fd760e48b4',
    'official_media_d671bb5f17a64354eab51ad6'
  )
  AND (
    `inclusion_status` <> 'included_public'
    OR `release_status` <> 'public_preview'
    OR `automatic_publish` <> 0
    OR `automatic_syndication` <> 0
    OR `public_approved_at` IS NULL
    OR `public_approved_by` IS NULL
  );
--> statement-breakpoint
INSERT OR IGNORE INTO `official_channel_media_playback`
  (`media_id`, `playback_status`, `preview_path`, `source_kind`,
   `version`, `created_at`, `updated_at`)
SELECT `id`,
       'public_preview_ready',
       CASE `id`
         WHEN 'official_media_c5b23e171b1e035b473bf173' THEN '/hardy/carbon-hunter.mp4'
         WHEN 'official_media_6024ac34408be47c4bf9206f' THEN '/brands/pof/videos/pof-usa-renegade.mp4'
         WHEN 'official_media_2c2bdd092e7c4f331a94d80d' THEN '/brands/pof/videos/pof-usa-revolution-di.mp4'
         WHEN 'official_media_ec3af987a91644f536e934b6' THEN '/brands/pof/videos/pof-usa-revolution.mp4'
       END,
       'public_site_asset',
       1,
       CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP
FROM `official_channel_media`
WHERE `organization_id` = 'org_tngo'
  AND `id` IN (
    'official_media_c5b23e171b1e035b473bf173',
    'official_media_6024ac34408be47c4bf9206f',
    'official_media_2c2bdd092e7c4f331a94d80d',
    'official_media_ec3af987a91644f536e934b6'
  );
--> statement-breakpoint
UPDATE `official_channel_media_playback`
SET `playback_status` = 'public_preview_ready',
    `source_kind` = 'public_site_asset',
    `version` = `version` + 1,
    `updated_at` = CURRENT_TIMESTAMP
WHERE `media_id` IN (
    'official_media_c5b23e171b1e035b473bf173',
    'official_media_6024ac34408be47c4bf9206f',
    'official_media_2c2bdd092e7c4f331a94d80d',
    'official_media_ec3af987a91644f536e934b6'
  )
  AND `source_kind` IN ('none', 'owner_only_site_asset')
  AND (
    `playback_status` <> 'public_preview_ready'
    OR `source_kind` <> 'public_site_asset'
  );
--> statement-breakpoint
INSERT OR IGNORE INTO `audit_events`
  (`id`, `organization_id`, `actor_email`, `action`, `entity_type`,
   `entity_id`, `request_id`, `payload_json`, `created_at`)
SELECT 'audit_v25_curated_public_brand_media',
       'org_tngo',
       'system@tngotv.com',
       'official_media.curated_public_launch',
       'organization',
       'org_tngo',
       'migration-0011',
       '{"publicItems":62,"publicVideos":39,"publicImages":23,"canonicalDrafts":1,"aliasPrivate":13,"automaticPublish":false,"automaticSyndication":false}',
       CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM `organizations` WHERE `id` = 'org_tngo');
