-- Remove Zin.Zan from brand channels and brand onboarding packs (owner order, 27 Dec 2026).
-- Temporarily drop and restore the append-only delete guards solely to remove the erroneously
-- seeded Zin.Zan brand channel records cleanly.
DROP TRIGGER IF EXISTS `channel_relationship_disclosures_no_delete`;
--> statement-breakpoint

DELETE FROM channel_relationship_disclosures
WHERE id = 'authorship_zin-zan_v1'
   OR channel_id = 'channel_manufacturer_zin_zan'
   OR channel_id IN (SELECT id FROM channels WHERE slug = 'zin-zan');
--> statement-breakpoint

CREATE TRIGGER `channel_relationship_disclosures_no_delete`
BEFORE DELETE ON `channel_relationship_disclosures`
BEGIN
	SELECT RAISE(ABORT, 'channel_relationship_disclosures are versioned records');
END;
--> statement-breakpoint

DROP TRIGGER IF EXISTS `channel_studio_workspaces_no_delete`;
--> statement-breakpoint

DELETE FROM channel_studio_workspaces
WHERE channel_id = 'channel_manufacturer_zin_zan'
   OR channel_id IN (SELECT id FROM channels WHERE slug = 'zin-zan');
--> statement-breakpoint

CREATE TRIGGER IF NOT EXISTS `channel_studio_workspaces_no_delete`
BEFORE DELETE ON `channel_studio_workspaces`
BEGIN SELECT RAISE(ABORT, 'channel studio workspaces cannot be deleted'); END;
--> statement-breakpoint

DELETE FROM channels
WHERE id = 'channel_manufacturer_zin_zan'
   OR slug = 'zin-zan';
--> statement-breakpoint

DELETE FROM brand_onboarding_packs
WHERE id = 'pack_zin_zan'
   OR slug = 'zin-zan';
