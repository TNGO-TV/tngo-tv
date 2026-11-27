-- Card artwork is a publication input alongside the media and rights tables in 0077.
CREATE TRIGGER watch_revision_media_presentation_insert AFTER INSERT ON official_channel_media_presentation
BEGIN UPDATE watch_public_revision SET version = version + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER watch_revision_media_presentation_update AFTER UPDATE ON official_channel_media_presentation
BEGIN UPDATE watch_public_revision SET version = version + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER watch_revision_media_presentation_delete AFTER DELETE ON official_channel_media_presentation
BEGIN UPDATE watch_public_revision SET version = version + 1 WHERE id = 1; END;
