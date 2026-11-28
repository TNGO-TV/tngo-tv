-- Retire only the catalogue records created by the previous Studio installer.
DELETE FROM outbox_events WHERE id = 'outbox_system_test_ready' AND organization_id = 'org_tngo';
--> statement-breakpoint
DELETE FROM editorial_decisions WHERE id = 'decision_system_test_episode_1' AND organization_id = 'org_tngo';
--> statement-breakpoint
DELETE FROM content_revisions WHERE id = 'revision_system_test_episode_1' AND organization_id = 'org_tngo';
--> statement-breakpoint
DELETE FROM media_bindings WHERE id = 'binding_system_test_primary' AND organization_id = 'org_tngo';
--> statement-breakpoint
DELETE FROM episodes WHERE id = 'episode_system_test' AND organization_id = 'org_tngo';
--> statement-breakpoint
DELETE FROM programmes WHERE id = 'programme_system_test' AND organization_id = 'org_tngo';
--> statement-breakpoint
DELETE FROM media_assets WHERE id = 'asset_system_test' AND organization_id = 'org_tngo';
--> statement-breakpoint
UPDATE official_channel_media_playback
SET playback_status = 'awaiting_private_archive', preview_path = NULL, source_kind = 'none',
    version = version + 1, updated_at = CURRENT_TIMESTAMP
WHERE source_kind IN ('public_site_asset', 'owner_only_site_asset');
