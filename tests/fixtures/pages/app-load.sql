-- Load rehearsal only (scripts/load/app-stress.mjs, disposable local D1): enough records to make
-- the app's screens work through real queries, sorting and paging.
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<400)
INSERT INTO social_profiles(id,account_user_id,type,name,bio,privacy,onboarded,created_at,updated_at)
SELECT 'load_p'||i, 'load_account_'||i, 'viewer', 'Load profile '||i, 'Synthetic', 'public', 1,
       '2026-11-01T08:00:00Z', '2026-11-01T08:00:00Z' FROM n;

WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM n WHERE i<19)
INSERT INTO social_profiles(id,account_user_id,type,name,bio,privacy,onboarded,created_at,updated_at)
SELECT 'load_viewer_'||char(97+i), 'clerk:user_fixtureload'||char(97+i), 'viewer', 'Load viewer '||char(65+i),
       'Synthetic', 'public', 1, '2026-11-01T08:00:00Z', '2026-11-01T08:00:00Z' FROM n;

WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<6000)
INSERT INTO social_flares(id,profile_id,caption,status,visibility,created_at,updated_at)
SELECT 'load_flare_'||i, 'load_p'||(1+i%400), 'Synthetic flare '||i, 'published', 'public',
       strftime('%Y-%m-%dT%H:%M:%SZ','2026-12-01','-'||i||' minutes'),
       strftime('%Y-%m-%dT%H:%M:%SZ','2026-12-01','-'||i||' minutes') FROM n;

INSERT INTO social_follows(follower_id,following_id,created_at)
SELECT v.id, p.id, '2026-11-02T08:00:00Z' FROM social_profiles v JOIN social_profiles p
 ON p.id LIKE 'load_p%' WHERE v.id LIKE 'load_viewer_%';

WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5000)
INSERT INTO social_comments(id,profile_id,flare_id,parent_id,body,created_at,updated_at)
SELECT 'load_comment_'||i, 'load_p'||(1+(i*7)%400), 'load_flare_'||(1+i%50), NULL, 'Synthetic comment '||i,
       '2026-12-02T07:00:00Z', '2026-12-02T07:00:00Z' FROM n;

WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<600)
INSERT INTO news_articles (slug,series,headline,blurb,lead_story,edition_date,image_alt,image_credit,story_ids_json,flare_ids_json,section,sub_category,published_at,updated_at,body_json,source_row_id)
SELECT 'load-article-'||i, 'monday-muse', 'Synthetic article '||i, 'Synthetic', 'Synthetic', date('2026-12-01','-'||i||' days'),
       '', '', '[]', '[]', 'feature', '', date('2026-12-01','-'||i||' days')||'T10:00:00.000Z',
       date('2026-12-01','-'||i||' days')||'T10:00:00.000Z', '[{"type":"p","spans":[{"t":"Synthetic."}]}]', 'load-row-'||i FROM n;

WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<800)
INSERT INTO events (id,date,name,discipline,location,image,link,published,version,updated_at,updated_by)
SELECT 'load-event-'||i, date('2026-12-01','+'||(i%365)||' days'), 'Synthetic match '||i, 'PRS', 'Range', '',
       'https://tngo.tv/calendar', 1, 1, '2026-11-24T10:00:00Z', 'fixture' FROM n;
