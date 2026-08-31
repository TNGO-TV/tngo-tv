INSERT OR IGNORE INTO `channel_relationship_disclosures`
  (`id`, `organization_id`, `channel_id`, `disclosure_kind`, `disclosure_text`,
   `legal_entity_name`, `version`, `status`, `recorded_by`, `effective_from`, `created_at`)
SELECT
  'authorship_' || `slug` || '_v3',
  'org_tngo',
  `id`,
  'official_channel_authorship',
  CASE `slug`
    WHEN 'hardy-rifles' THEN 'From Hardy Rifles’ official channel.'
    WHEN 'archon-firearms' THEN 'From Archon Firearms’ official channel.'
    WHEN 'grayboe-rifle-stocks' THEN 'From Grayboe Rifle Stocks’ official channel.'
  END,
  NULL,
  3,
  'active',
  'system@tngotv.com',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM `channels`
WHERE `organization_id` = 'org_tngo'
  AND `slug` IN ('hardy-rifles', 'archon-firearms', 'grayboe-rifle-stocks');
