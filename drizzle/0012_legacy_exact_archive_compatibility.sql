UPDATE `media_uploads` AS `mu`
SET `intake_source` = 'legacy_exact_attachment',
    `status` = CASE
      WHEN `mu`.`status` = 'integrity_quarantined'
       AND `mu`.`failure_code` = 'archive_metadata_mismatch'
      THEN 'uploaded_unverified'
      ELSE `mu`.`status`
    END,
    `archive_verification_status` = CASE
      WHEN `mu`.`status` = 'integrity_quarantined'
       AND `mu`.`failure_code` = 'archive_metadata_mismatch'
      THEN 'pending'
      ELSE `mu`.`archive_verification_status`
    END,
    `failure_code` = CASE
      WHEN `mu`.`status` = 'integrity_quarantined'
       AND `mu`.`failure_code` = 'archive_metadata_mismatch'
      THEN NULL
      ELSE `mu`.`failure_code`
    END,
    `archive_verification_claim` = NULL,
    `archive_verification_claimed_at` = NULL,
    `updated_at` = CURRENT_TIMESTAMP,
    `version` = `mu`.`version` + 1
WHERE `mu`.`intake_source` = 'owner_assisted'
  AND `mu`.`target_media_id` IS NOT NULL
  AND `mu`.`archive_etag` IS NOT NULL
  AND LENGTH(TRIM(`mu`.`archive_etag`)) > 0
  AND `mu`.`status` IN ('uploaded_unverified', 'integrity_quarantined')
  AND (
    `mu`.`status` = 'uploaded_unverified'
    OR `mu`.`failure_code` = 'archive_metadata_mismatch'
  )
  AND EXISTS (
    SELECT 1
    FROM `official_channel_media` AS `ocm`
    WHERE `ocm`.`id` = `mu`.`target_media_id`
      AND `ocm`.`organization_id` = `mu`.`organization_id`
      AND `ocm`.`channel_id` = `mu`.`channel_id`
      AND `ocm`.`archive_asset_id` = `mu`.`asset_id`
  );
--> statement-breakpoint
UPDATE `media_assets` AS `ma`
SET `status` = 'uploaded_unverified',
    `updated_at` = CURRENT_TIMESTAMP
WHERE `ma`.`status` = 'integrity_quarantined'
  AND EXISTS (
    SELECT 1
    FROM `media_uploads` AS `mu`
    JOIN `official_channel_media` AS `ocm`
      ON `ocm`.`id` = `mu`.`target_media_id`
     AND `ocm`.`organization_id` = `mu`.`organization_id`
     AND `ocm`.`channel_id` = `mu`.`channel_id`
     AND `ocm`.`archive_asset_id` = `mu`.`asset_id`
    WHERE `mu`.`asset_id` = `ma`.`id`
      AND `mu`.`organization_id` = `ma`.`organization_id`
      AND `mu`.`intake_source` = 'legacy_exact_attachment'
      AND `mu`.`status` = 'uploaded_unverified'
      AND `mu`.`archive_verification_status` = 'pending'
      AND EXISTS (
        SELECT 1 FROM `media_asset_events` AS `mae`
        WHERE `mae`.`upload_id` = `mu`.`id`
          AND `mae`.`organization_id` = `mu`.`organization_id`
          AND `mae`.`reason_code` = 'archive_metadata_mismatch'
      )
  );
