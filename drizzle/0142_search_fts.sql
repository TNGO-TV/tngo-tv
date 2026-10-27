-- T5 full-text candidates. Every result is re-authorized against its source at read time.
CREATE TABLE tngo_search_documents(id TEXT PRIMARY KEY,kind TEXT NOT NULL,target_id TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL);
CREATE INDEX tngo_search_kind ON tngo_search_documents(kind,id);
CREATE VIRTUAL TABLE tngo_search_fts USING fts5(title,body,content='tngo_search_documents',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER tngo_search_document_insert AFTER INSERT ON tngo_search_documents BEGIN
 INSERT INTO tngo_search_fts(rowid,title,body) VALUES(NEW.rowid,NEW.title,NEW.body);
END;
CREATE TRIGGER tngo_search_document_delete AFTER DELETE ON tngo_search_documents BEGIN
 INSERT INTO tngo_search_fts(tngo_search_fts,rowid,title,body) VALUES('delete',OLD.rowid,OLD.title,OLD.body);
END;
CREATE TRIGGER tngo_search_document_update AFTER UPDATE ON tngo_search_documents BEGIN
 INSERT INTO tngo_search_fts(tngo_search_fts,rowid,title,body) VALUES('delete',OLD.rowid,OLD.title,OLD.body);
 INSERT INTO tngo_search_fts(rowid,title,body) VALUES(NEW.rowid,NEW.title,NEW.body);
END;
CREATE VIEW tngo_search_source AS
SELECT 'brand:'||c.id id,'brands' kind,c.id target_id,c.name title,'' body FROM channels c WHERE c.organization_id='org_tngo' AND c.channel_type='manufacturer' AND c.verification_status='verified' AND c.publishing_status='active'
UNION ALL
SELECT 'official:'||m.id,CASE WHEN COALESCE(v.video_format,'film')='short_form' THEN 'stories' ELSE 'films' END,m.id,e.curated_title,e.curated_synopsis FROM official_channel_media m JOIN channels c ON c.id=m.channel_id AND c.organization_id=m.organization_id JOIN official_channel_media_editorial_versions e ON e.media_id=m.id AND e.status='approved' AND e.version=(SELECT max(x.version) FROM official_channel_media_editorial_versions x WHERE x.media_id=m.id AND x.status='approved') LEFT JOIN official_channel_video_details v ON v.media_id=m.id WHERE m.organization_id='org_tngo' AND c.channel_type='manufacturer' AND m.inclusion_status='included_public' AND m.release_status='public_preview' AND m.public_approved_at IS NOT NULL
UNION ALL
SELECT 'creator:'||p.media_id,CASE WHEN p.video_format='short_form' THEN 'stories' ELSE 'films' END,p.media_id,r.title,r.synopsis FROM creator_media_publications p JOIN creator_submission_revisions r ON r.submission_id=p.submission_id AND r.revision=p.submission_revision WHERE p.organization_id='org_tngo' AND p.status='published'
UNION ALL
SELECT 'flare:'||f.id,'flares',f.id,f.caption,f.tags_json FROM social_flares f JOIN social_profiles p ON p.id=f.profile_id WHERE f.status='published' AND p.status='active' AND p.privacy IN ('public','followers')
UNION ALL
SELECT 'story:'||s.id,'stories',s.id,s.caption,'' FROM social_stories s JOIN social_profiles p ON p.id=s.profile_id WHERE s.status='published' AND p.status='active' AND p.privacy IN ('public','followers')
UNION ALL
SELECT 'person:'||p.id,'people',p.id,p.name,p.bio FROM social_profiles p WHERE p.status='active' AND p.privacy IN ('public','followers')
UNION ALL
SELECT 'brand-flare:'||f.id,'flares',f.id,f.body,f.image_alt FROM brand_flares f JOIN channels c ON c.id=f.channel_id AND c.organization_id=f.organization_id WHERE f.organization_id='org_tngo' AND f.status='live' AND c.publishing_status='active' AND c.verification_status='verified' AND c.channel_type IN ('manufacturer','creator')
UNION ALL
SELECT 'news:'||n.slug,'news',n.slug,n.headline,n.blurb FROM news_articles n
UNION ALL
SELECT 'course:'||c.programme_id,'courses',c.programme_id,p.title,c.short_description FROM academy_courses c JOIN programmes p ON p.id=c.programme_id AND p.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND c.status='published' AND p.status='published' AND p.rights_confirmed=1;
INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source;
CREATE TRIGGER tngo_search_channels_insert AFTER INSERT ON channels BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'brand:'||NEW.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=NEW.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=NEW.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'brand:'||NEW.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=NEW.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=NEW.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=NEW.id);
END;
CREATE TRIGGER tngo_search_channels_update AFTER UPDATE ON channels BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'brand:'||OLD.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=OLD.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=OLD.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=OLD.id UNION SELECT 'brand:'||NEW.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=NEW.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=NEW.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'brand:'||OLD.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=OLD.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=OLD.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=OLD.id UNION SELECT 'brand:'||NEW.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=NEW.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=NEW.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=NEW.id);
END;
CREATE TRIGGER tngo_search_channels_delete AFTER DELETE ON channels BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'brand:'||OLD.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=OLD.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=OLD.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'brand:'||OLD.id UNION SELECT 'official:'||id FROM official_channel_media WHERE channel_id=OLD.id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE channel_id=OLD.id UNION SELECT 'brand-flare:'||id FROM brand_flares WHERE channel_id=OLD.id);
END;
CREATE TRIGGER tngo_search_official_channel_media_insert AFTER INSERT ON official_channel_media BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||NEW.id UNION SELECT 'creator:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||NEW.id UNION SELECT 'creator:'||NEW.id);
END;
CREATE TRIGGER tngo_search_official_channel_media_update AFTER UPDATE ON official_channel_media BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||OLD.id UNION SELECT 'creator:'||OLD.id UNION SELECT 'official:'||NEW.id UNION SELECT 'creator:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||OLD.id UNION SELECT 'creator:'||OLD.id UNION SELECT 'official:'||NEW.id UNION SELECT 'creator:'||NEW.id);
END;
CREATE TRIGGER tngo_search_official_channel_media_delete AFTER DELETE ON official_channel_media BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||OLD.id UNION SELECT 'creator:'||OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||OLD.id UNION SELECT 'creator:'||OLD.id);
END;
CREATE TRIGGER tngo_search_official_channel_media_editorial_versions_insert AFTER INSERT ON official_channel_media_editorial_versions BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||NEW.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||NEW.media_id);
END;
CREATE TRIGGER tngo_search_official_channel_media_editorial_versions_update AFTER UPDATE ON official_channel_media_editorial_versions BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||OLD.media_id UNION SELECT 'official:'||NEW.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||OLD.media_id UNION SELECT 'official:'||NEW.media_id);
END;
CREATE TRIGGER tngo_search_official_channel_media_editorial_versions_delete AFTER DELETE ON official_channel_media_editorial_versions BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||OLD.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||OLD.media_id);
END;
CREATE TRIGGER tngo_search_official_channel_video_details_insert AFTER INSERT ON official_channel_video_details BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||NEW.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||NEW.media_id);
END;
CREATE TRIGGER tngo_search_official_channel_video_details_update AFTER UPDATE ON official_channel_video_details BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||OLD.media_id UNION SELECT 'official:'||NEW.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||OLD.media_id UNION SELECT 'official:'||NEW.media_id);
END;
CREATE TRIGGER tngo_search_official_channel_video_details_delete AFTER DELETE ON official_channel_video_details BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'official:'||OLD.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'official:'||OLD.media_id);
END;
CREATE TRIGGER tngo_search_creator_media_publications_insert AFTER INSERT ON creator_media_publications BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'creator:'||NEW.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'creator:'||NEW.media_id);
END;
CREATE TRIGGER tngo_search_creator_media_publications_update AFTER UPDATE ON creator_media_publications BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'creator:'||OLD.media_id UNION SELECT 'creator:'||NEW.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'creator:'||OLD.media_id UNION SELECT 'creator:'||NEW.media_id);
END;
CREATE TRIGGER tngo_search_creator_media_publications_delete AFTER DELETE ON creator_media_publications BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'creator:'||OLD.media_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'creator:'||OLD.media_id);
END;
CREATE TRIGGER tngo_search_creator_submission_revisions_insert AFTER INSERT ON creator_submission_revisions BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=NEW.submission_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=NEW.submission_id);
END;
CREATE TRIGGER tngo_search_creator_submission_revisions_update AFTER UPDATE ON creator_submission_revisions BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=OLD.submission_id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=NEW.submission_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=OLD.submission_id UNION SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=NEW.submission_id);
END;
CREATE TRIGGER tngo_search_creator_submission_revisions_delete AFTER DELETE ON creator_submission_revisions BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=OLD.submission_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'creator:'||media_id FROM creator_media_publications WHERE submission_id=OLD.submission_id);
END;
CREATE TRIGGER tngo_search_social_flares_insert AFTER INSERT ON social_flares BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'flare:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'flare:'||NEW.id);
END;
CREATE TRIGGER tngo_search_social_flares_update AFTER UPDATE ON social_flares BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'flare:'||OLD.id UNION SELECT 'flare:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'flare:'||OLD.id UNION SELECT 'flare:'||NEW.id);
END;
CREATE TRIGGER tngo_search_social_flares_delete AFTER DELETE ON social_flares BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'flare:'||OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'flare:'||OLD.id);
END;
CREATE TRIGGER tngo_search_social_stories_insert AFTER INSERT ON social_stories BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'story:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'story:'||NEW.id);
END;
CREATE TRIGGER tngo_search_social_stories_update AFTER UPDATE ON social_stories BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'story:'||OLD.id UNION SELECT 'story:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'story:'||OLD.id UNION SELECT 'story:'||NEW.id);
END;
CREATE TRIGGER tngo_search_social_stories_delete AFTER DELETE ON social_stories BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'story:'||OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'story:'||OLD.id);
END;
CREATE TRIGGER tngo_search_social_profiles_insert AFTER INSERT ON social_profiles BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'person:'||NEW.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=NEW.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'person:'||NEW.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=NEW.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=NEW.id);
END;
CREATE TRIGGER tngo_search_social_profiles_update AFTER UPDATE ON social_profiles BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'person:'||OLD.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=OLD.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=OLD.id UNION SELECT 'person:'||NEW.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=NEW.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'person:'||OLD.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=OLD.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=OLD.id UNION SELECT 'person:'||NEW.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=NEW.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=NEW.id);
END;
CREATE TRIGGER tngo_search_social_profiles_delete AFTER DELETE ON social_profiles BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'person:'||OLD.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=OLD.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'person:'||OLD.id UNION SELECT 'flare:'||id FROM social_flares WHERE profile_id=OLD.id UNION SELECT 'story:'||id FROM social_stories WHERE profile_id=OLD.id);
END;
CREATE TRIGGER tngo_search_brand_flares_insert AFTER INSERT ON brand_flares BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'brand-flare:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'brand-flare:'||NEW.id);
END;
CREATE TRIGGER tngo_search_brand_flares_update AFTER UPDATE ON brand_flares BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'brand-flare:'||OLD.id UNION SELECT 'brand-flare:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'brand-flare:'||OLD.id UNION SELECT 'brand-flare:'||NEW.id);
END;
CREATE TRIGGER tngo_search_brand_flares_delete AFTER DELETE ON brand_flares BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'brand-flare:'||OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'brand-flare:'||OLD.id);
END;
CREATE TRIGGER tngo_search_news_articles_insert AFTER INSERT ON news_articles BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'news:'||NEW.slug);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'news:'||NEW.slug);
END;
CREATE TRIGGER tngo_search_news_articles_update AFTER UPDATE ON news_articles BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'news:'||OLD.slug UNION SELECT 'news:'||NEW.slug);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'news:'||OLD.slug UNION SELECT 'news:'||NEW.slug);
END;
CREATE TRIGGER tngo_search_news_articles_delete AFTER DELETE ON news_articles BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'news:'||OLD.slug);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'news:'||OLD.slug);
END;
CREATE TRIGGER tngo_search_academy_courses_insert AFTER INSERT ON academy_courses BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'course:'||NEW.programme_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'course:'||NEW.programme_id);
END;
CREATE TRIGGER tngo_search_academy_courses_update AFTER UPDATE ON academy_courses BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'course:'||OLD.programme_id UNION SELECT 'course:'||NEW.programme_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'course:'||OLD.programme_id UNION SELECT 'course:'||NEW.programme_id);
END;
CREATE TRIGGER tngo_search_academy_courses_delete AFTER DELETE ON academy_courses BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'course:'||OLD.programme_id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'course:'||OLD.programme_id);
END;
CREATE TRIGGER tngo_search_programmes_insert AFTER INSERT ON programmes BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'course:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'course:'||NEW.id);
END;
CREATE TRIGGER tngo_search_programmes_update AFTER UPDATE ON programmes BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'course:'||OLD.id UNION SELECT 'course:'||NEW.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'course:'||OLD.id UNION SELECT 'course:'||NEW.id);
END;
CREATE TRIGGER tngo_search_programmes_delete AFTER DELETE ON programmes BEGIN
 DELETE FROM tngo_search_documents WHERE id IN (SELECT 'course:'||OLD.id);
 INSERT INTO tngo_search_documents SELECT * FROM tngo_search_source WHERE id IN (SELECT 'course:'||OLD.id);
END;
CREATE TABLE tngo_search_limits(viewer_hash TEXT PRIMARY KEY,window INTEGER NOT NULL,count INTEGER NOT NULL);
