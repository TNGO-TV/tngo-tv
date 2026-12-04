-- Disposable checker database only. The checked-in playback clip supplies the film.
INSERT INTO media_assets
  (id, organization_id, kind, status, filename, mime_type, created_by, video_provider, provider_asset_id, stream_access_policy)
VALUES ('checker-film-asset','org_tngo','video','ready','film-1920x1080.mp4','video/mp4','checker@tngo.test','mux','CheckerAsset01','signed_required');

INSERT INTO official_channel_media
  (id, organization_id, channel_id, source_file_id, source_path, title, media_kind, mime_type, archive_asset_id,
   inclusion_status, release_status, public_approved_at, public_approved_by, duration_ms)
SELECT 'zinzan-isolated-fixture','org_tngo',id,'checker-film','fixtures/film-1920x1080.mp4','film-1920x1080.mp4','video','video/mp4',
       'checker-film-asset','included_public','public_preview',CURRENT_TIMESTAMP,'checker@tngo.test',10000
FROM channels WHERE slug='pof-usa';

INSERT INTO official_channel_media_editorial_versions
  (id, media_id, version, curated_title, curated_synopsis, channel_section, display_order, card_artwork_path,
   artwork_disclosure, status, created_by, approved_by, approved_at)
VALUES ('checker-film-review','zinzan-isolated-fixture',1,'Checker film','Ordinary merchandise','Meet the line up',1,
        '/brands/pof/media/pof-rifle-lakeside.webp','Brand-supplied channel artwork','approved','checker@tngo.test','checker@tngo.test',CURRENT_TIMESTAMP);

INSERT INTO media_uploads
  (id,organization_id,channel_id,asset_id,target_media_id,initiated_by,idempotency_key,initiation_request_sha256,
   manufacturer_name,title,content_category,rights_owner,rights_confirmed,music_rights_status,public_release_confirmed,
   filename,mime_type,byte_size,client_fingerprint_sha256,part_size,total_parts,storage_key,provider_upload_id,expires_at)
SELECT 'checker-upload',organization_id,channel_id,archive_asset_id,id,'checker@tngo.test','checker-upload',hex(zeroblob(32)),
       'Checker','Checker film','film','Checker',1,'none',1,'film-1920x1080.mp4','video/mp4',11815,'873574dba22633978f9de63f1f9844eebe13e327daa6422794f419d06d2b15ab',11815,1,
       'checker/film','checker-upload','2099-01-01' FROM official_channel_media WHERE id='zinzan-isolated-fixture';

INSERT INTO official_channel_media_playback(media_id,playback_status,source_kind)
VALUES ('zinzan-isolated-fixture','stream_ready','mux');
INSERT INTO media_asset_mux_playback(asset_id,mux_asset_id,playback_id,status)
VALUES ('checker-film-asset','CheckerAsset01','CheckerFilm01','ready');

INSERT INTO studio_media_captions(media_id, channel_id, asset_id, status, source, vtt, generation_key, updated_by, updated_at)
SELECT id, channel_id, archive_asset_id, 'ready', 'upload', 'WEBVTT' || char(10,10) ||
       '00:00:00.000 --> 00:00:02.000' || char(10) || 'Checker film' || char(10),
       'checker-film-captions', 'checker@tngo.test', CURRENT_TIMESTAMP
FROM official_channel_media WHERE id='zinzan-isolated-fixture';

INSERT INTO media_asset_video_metadata(asset_id, organization_id, provider_asset_id, width, height, duration_ms, verified_at)
VALUES ('checker-film-asset','org_tngo','CheckerAsset01',1920,1080,10000,CURRENT_TIMESTAMP);
