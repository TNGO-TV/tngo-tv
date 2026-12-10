-- Local channel draft and approved artwork for the signed-out film journey.
INSERT INTO channel_public_profiles(channel_id, organization_id, draft_json, updated_by, created_at, updated_at)
SELECT id, organization_id,
       '{"description":"Local production fixture","officialContactUrl":"https://fixture.test/contact","recipients":[{"id":"office","label":"Office","email":"office@fixture.test"}]}',
       'owner@tngo.test', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM channels WHERE slug='pof-usa';

WITH slots(slot) AS (VALUES ('logo_on_light'), ('channel_hero'))
INSERT INTO media_assets(id, organization_id, kind, filename, created_by, storage_key, status, archive_provider, mime_type, byte_size, sha256)
SELECT 'free-view-asset-' || slot, 'org_tngo', 'channel_artwork', slot || '.png', 'owner@tngo.test', 'fixture/' || slot, 'ready', 'r2_owned',
       'image/png', 16, lower(hex(zeroblob(32))) FROM slots;

WITH slots(slot, width, height) AS (VALUES ('logo_on_light', 1800, 600), ('channel_hero', 2560, 1440))
INSERT INTO channel_artwork_assets(id, organization_id, channel_id, slot, asset_id, width, height, alt_text,
                                   status, submitted_by, reviewed_by, reviewed_at)
SELECT 'free-view-art-' || slot, channel.organization_id, channel.id, slot, 'free-view-asset-' || slot,
       width, height, 'Local channel artwork', 'approved', 'editor@tngo.test', 'owner@tngo.test', CURRENT_TIMESTAMP
FROM slots JOIN channels channel ON channel.slug='pof-usa';
