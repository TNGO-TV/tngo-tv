-- Synthetic dashboard media and platform bootstrap, confined to this disposable database.
INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)
VALUES('channel_tngo_originals','org_tngo','tngo-originals','Synthetic TNGO','platform','verified','active');
INSERT INTO official_channel_media(id,organization_id,channel_id,source_file_id,source_path,title,media_kind,mime_type)
SELECT 'dashboard-synthetic-film',organization_id,id,'dashboard-synthetic-film','fixtures/dashboard-film.mp4','Synthetic dashboard film','video','video/mp4'
FROM channels WHERE slug='pof-usa';
-- Synthetic reporting activity in the disposable checker database only.
INSERT INTO film_view_totals(media_key,day,audience,kind,views)
SELECT 'official:' || id, date('now','-1 day'), 'member', 'full', 12 FROM official_channel_media WHERE channel_id=(SELECT id FROM channels WHERE slug='pof-usa') ORDER BY id LIMIT 1;
INSERT INTO film_view_totals(media_key,day,audience,kind,views)
SELECT 'official:' || id, date('now','-2 day'), 'free', 'preview', 8 FROM official_channel_media WHERE channel_id=(SELECT id FROM channels WHERE slug='pof-usa') ORDER BY id LIMIT 1;
INSERT INTO film_view_totals(media_key,day,audience,kind,views)
SELECT 'official:' || id, date('now','-8 day'), 'member', 'full', 4 FROM official_channel_media WHERE channel_id=(SELECT id FROM channels WHERE slug='pof-usa') ORDER BY id LIMIT 1;
INSERT INTO watch_time_sessions(viewer_hash,session_id,film_id,started_at,last_beat_at,credited_ms)
SELECT 'synthetic_dashboard_viewer', 'synthetic_dashboard_session', id, datetime('now','-1 day'), datetime('now','-1 day'), 180000 FROM official_channel_media WHERE channel_id=(SELECT id FROM channels WHERE slug='pof-usa') ORDER BY id LIMIT 1;
