CREATE INDEX official_media_public_release_page_idx ON official_channel_media(organization_id,inclusion_status,release_status,public_approved_at DESC,id DESC);
--> statement-breakpoint
CREATE INDEX channel_video_format_idx ON official_channel_video_details(video_format,media_id);
