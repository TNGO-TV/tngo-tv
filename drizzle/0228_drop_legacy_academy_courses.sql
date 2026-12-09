-- Owner decision 9 Dec 2026: the old Academy course stack (academy_courses and its modules,
-- lessons, orders, entitlements, enrollments, media and Odoo links) was replaced by `courses`
-- (0120) and every reader was removed in #401 and the 9 Dec clean-up. Drop it, together with
-- tables no code has used since Stream, the old live-event destinations and the Odoo back office
-- were removed. Also remove the September 2026 test programme that only the old stack used.

-- Search: legacy 'course:' documents came from academy_courses; courses use 'd1-course:'.
DROP TRIGGER IF EXISTS tngo_search_programmes_insert;
DROP TRIGGER IF EXISTS tngo_search_programmes_update;
DROP TRIGGER IF EXISTS tngo_search_programmes_delete;
DROP TRIGGER IF EXISTS tngo_search_academy_courses_insert;
DROP TRIGGER IF EXISTS tngo_search_academy_courses_update;
DROP TRIGGER IF EXISTS tngo_search_academy_courses_delete;
DELETE FROM tngo_search_documents WHERE id LIKE 'course:%';
DROP VIEW IF EXISTS tngo_search_course_source;

-- Triggers on kept tables that read the old stack.
DROP TRIGGER IF EXISTS academy_cover_bytes_immutable;
DROP TRIGGER IF EXISTS lessons_rekey_native_additions;

-- Children before parents so foreign keys hold. A DROP TABLE fires no triggers.
DROP TABLE IF EXISTS academy_lesson_notes;
DROP TABLE IF EXISTS academy_lesson_resume;
DROP TABLE IF EXISTS academy_lesson_progress;
DROP TABLE IF EXISTS academy_marketing_opportunities;
DROP TABLE IF EXISTS academy_media_screenings;
DROP TABLE IF EXISTS academy_media_uploads;
DROP TABLE IF EXISTS academy_payment_events;
DROP TABLE IF EXISTS academy_enrollments;
DROP TABLE IF EXISTS academy_entitlements;
DROP TABLE IF EXISTS academy_checkout_orders;
DROP TABLE IF EXISTS academy_course_commerce;
DROP TABLE IF EXISTS academy_course_covers;
DROP TABLE IF EXISTS academy_odoo_links;
DROP TABLE IF EXISTS academy_odoo_annotations;
DROP TABLE IF EXISTS academy_odoo_interactions;
DROP TABLE IF EXISTS academy_odoo_view_events;
DROP TABLE IF EXISTS academy_lessons;
DROP TABLE IF EXISTS academy_modules;
DROP TABLE IF EXISTS academy_courses;

-- Unused since Stream was removed (#344), live events moved to broadcast_events (0216), and the
-- Odoo back office, editorial decisions, channel hierarchy and provider receipts lost their code.
DROP TABLE IF EXISTS stream_direct_uploads;
DROP TABLE IF EXISTS live_event_destinations;
DROP TABLE IF EXISTS provider_webhook_receipts;
DROP TABLE IF EXISTS editorial_decisions;
DROP TABLE IF EXISTS channel_hierarchy;
DROP TABLE IF EXISTS odoo_backoffice_claims;

-- The September 2026 upload test: "Private technical media acceptance September 9" (draft).
DELETE FROM programmes
WHERE id = 'programme_academy_d7d07aa2-be8c-4cfc-9cf6-7db9a116612a' AND status = 'draft'
  AND NOT EXISTS (SELECT 1 FROM episodes WHERE programme_id = programmes.id)
  AND NOT EXISTS (SELECT 1 FROM media_uploads WHERE programme_id = programmes.id);

-- Other test records in the live database: the September Academy banner template test and its
-- generated image record, and three Brand Studio upload tests from 8 Dec that never completed.
DELETE FROM academy_banners
WHERE slot = 'academy_sponsor' AND status = 'draft'
  AND asset_id = 'asset_partner_c5e7008be34ab0da33952b074b0852c1';
DELETE FROM media_assets
WHERE id = 'asset_partner_c5e7008be34ab0da33952b074b0852c1' AND kind = 'partner_banner_image'
  AND NOT EXISTS (SELECT 1 FROM academy_banners WHERE asset_id = media_assets.id)
  AND NOT EXISTS (SELECT 1 FROM partner_messages WHERE desktop_asset_id = media_assets.id);
DELETE FROM media_original_uploads
WHERE status = 'quarantined' AND id IN (
  'original_4727d823-862c-4b51-a05d-5e4f7127545b',
  'original_55c494ab-3670-4642-a8a1-bffe5b9e6f15',
  'original_f5dcd687-bfae-4236-8860-bf3865cee885')
  AND NOT EXISTS (SELECT 1 FROM media_original_parts WHERE original_id = media_original_uploads.id)
  AND NOT EXISTS (SELECT 1 FROM media_original_receipts WHERE original_id = media_original_uploads.id);
