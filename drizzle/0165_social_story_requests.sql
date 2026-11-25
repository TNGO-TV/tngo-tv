ALTER TABLE social_stories ADD COLUMN request_key TEXT;
--> statement-breakpoint
ALTER TABLE social_stories ADD COLUMN source_sha256 TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX social_story_request ON social_stories(profile_id,request_key) WHERE request_key IS NOT NULL;
