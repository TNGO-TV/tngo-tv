-- Publication changes make all earlier edge keys unreachable immediately.
CREATE TABLE watch_public_revision (id INTEGER PRIMARY KEY NOT NULL CHECK(id=1),version INTEGER NOT NULL);
INSERT INTO watch_public_revision VALUES(1,1);
CREATE TRIGGER watch_revision_channels_insert AFTER INSERT ON channels
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channels_update AFTER UPDATE ON channels
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channels_delete AFTER DELETE ON channels
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_relationship_disclosures_insert AFTER INSERT ON channel_relationship_disclosures
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_relationship_disclosures_update AFTER UPDATE ON channel_relationship_disclosures
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_relationship_disclosures_delete AFTER DELETE ON channel_relationship_disclosures
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_public_profiles_insert AFTER INSERT ON channel_public_profiles
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_public_profiles_update AFTER UPDATE ON channel_public_profiles
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_public_profiles_delete AFTER DELETE ON channel_public_profiles
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_studio_workspaces_insert AFTER INSERT ON channel_studio_workspaces
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_studio_workspaces_update AFTER UPDATE ON channel_studio_workspaces
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_studio_workspaces_delete AFTER DELETE ON channel_studio_workspaces
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_assets_insert AFTER INSERT ON channel_artwork_assets
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_assets_update AFTER UPDATE ON channel_artwork_assets
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_assets_delete AFTER DELETE ON channel_artwork_assets
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_approved_versions_insert AFTER INSERT ON channel_artwork_approved_versions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_approved_versions_update AFTER UPDATE ON channel_artwork_approved_versions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_approved_versions_delete AFTER DELETE ON channel_artwork_approved_versions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_revocations_insert AFTER INSERT ON channel_artwork_revocations
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_revocations_update AFTER UPDATE ON channel_artwork_revocations
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_channel_artwork_revocations_delete AFTER DELETE ON channel_artwork_revocations
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_insert AFTER INSERT ON official_channel_media
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_update AFTER UPDATE ON official_channel_media
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_delete AFTER DELETE ON official_channel_media
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_editorial_versions_insert AFTER INSERT ON official_channel_media_editorial_versions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_editorial_versions_update AFTER UPDATE ON official_channel_media_editorial_versions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_editorial_versions_delete AFTER DELETE ON official_channel_media_editorial_versions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_playback_insert AFTER INSERT ON official_channel_media_playback
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_playback_update AFTER UPDATE ON official_channel_media_playback
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_media_playback_delete AFTER DELETE ON official_channel_media_playback
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_video_details_insert AFTER INSERT ON official_channel_video_details
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_video_details_update AFTER UPDATE ON official_channel_video_details
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_official_channel_video_details_delete AFTER DELETE ON official_channel_video_details
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_assets_insert AFTER INSERT ON media_assets
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_assets_update AFTER UPDATE ON media_assets
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_assets_delete AFTER DELETE ON media_assets
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_uploads_insert AFTER INSERT ON media_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_uploads_update AFTER UPDATE ON media_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_uploads_delete AFTER DELETE ON media_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_asset_video_metadata_insert AFTER INSERT ON media_asset_video_metadata
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_asset_video_metadata_update AFTER UPDATE ON media_asset_video_metadata
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_asset_video_metadata_delete AFTER DELETE ON media_asset_video_metadata
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_asset_mux_playback_insert AFTER INSERT ON media_asset_mux_playback
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_asset_mux_playback_update AFTER UPDATE ON media_asset_mux_playback
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_asset_mux_playback_delete AFTER DELETE ON media_asset_mux_playback
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_processing_jobs_insert AFTER INSERT ON media_processing_jobs
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_processing_jobs_update AFTER UPDATE ON media_processing_jobs
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_processing_jobs_delete AFTER DELETE ON media_processing_jobs
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_stream_direct_uploads_insert AFTER INSERT ON stream_direct_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_stream_direct_uploads_update AFTER UPDATE ON stream_direct_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_stream_direct_uploads_delete AFTER DELETE ON stream_direct_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_creator_media_publications_insert AFTER INSERT ON creator_media_publications
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_creator_media_publications_update AFTER UPDATE ON creator_media_publications
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_creator_media_publications_delete AFTER DELETE ON creator_media_publications
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_creator_submission_revisions_insert AFTER INSERT ON creator_submission_revisions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_creator_submission_revisions_update AFTER UPDATE ON creator_submission_revisions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_creator_submission_revisions_delete AFTER DELETE ON creator_submission_revisions
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_deliveries_insert AFTER INSERT ON media_original_deliveries
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_deliveries_update AFTER UPDATE ON media_original_deliveries
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_deliveries_delete AFTER DELETE ON media_original_deliveries
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_receipts_insert AFTER INSERT ON media_original_receipts
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_receipts_update AFTER UPDATE ON media_original_receipts
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_receipts_delete AFTER DELETE ON media_original_receipts
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_uploads_insert AFTER INSERT ON media_original_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_uploads_update AFTER UPDATE ON media_original_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_original_uploads_delete AFTER DELETE ON media_original_uploads
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_rights_declarations_insert AFTER INSERT ON media_rights_declarations
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_rights_declarations_update AFTER UPDATE ON media_rights_declarations
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_media_rights_declarations_delete AFTER DELETE ON media_rights_declarations
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_brand_flares_insert AFTER INSERT ON brand_flares
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_brand_flares_update AFTER UPDATE ON brand_flares
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER watch_revision_brand_flares_delete AFTER DELETE ON brand_flares
BEGIN UPDATE watch_public_revision SET version=version+1 WHERE id=1; END;
