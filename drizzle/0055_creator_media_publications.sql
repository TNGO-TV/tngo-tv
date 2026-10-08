-- Explicit Creator releases bind an immutable approved submission to the exact media release.
CREATE TABLE creator_media_publications (
 media_id TEXT PRIMARY KEY NOT NULL REFERENCES official_channel_media(id) ON DELETE RESTRICT,
 organization_id TEXT NOT NULL CHECK(organization_id='org_tngo') REFERENCES organizations(id) ON DELETE RESTRICT,
 channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 submission_id TEXT NOT NULL REFERENCES creator_submissions(id) ON DELETE RESTRICT,
 submission_revision INTEGER NOT NULL CHECK(submission_revision>0),
 content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64),
 media_fingerprint TEXT NOT NULL CHECK(json_valid(media_fingerprint)),
 media_release_version INTEGER NOT NULL CHECK(media_release_version>0),
 series_title TEXT NOT NULL DEFAULT '' CHECK(length(series_title)<=100),
 video_format TEXT NOT NULL CHECK(video_format IN ('film','short_form')),
 status TEXT NOT NULL CHECK(status IN ('published','withdrawn')),
 version INTEGER NOT NULL CHECK(version>0),
 publication_token TEXT NOT NULL,
 published_by TEXT NOT NULL,
 published_at TEXT NOT NULL,
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 FOREIGN KEY(submission_id,submission_revision) REFERENCES creator_submission_revisions(submission_id,revision) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX creator_media_publications_channel_idx ON creator_media_publications(organization_id,channel_id,status,published_at DESC,media_id);
--> statement-breakpoint
CREATE TRIGGER creator_media_publications_scope_insert BEFORE INSERT ON creator_media_publications
WHEN NOT EXISTS (
 SELECT 1 FROM creator_submissions s JOIN creator_submission_revisions r ON r.submission_id=s.id AND r.revision=NEW.submission_revision
 JOIN channels c ON c.id=s.channel_id AND c.organization_id=s.organization_id
 WHERE s.id=NEW.submission_id AND s.media_id=NEW.media_id AND s.channel_id=NEW.channel_id
 AND s.organization_id=NEW.organization_id AND c.channel_type='creator' AND r.content_sha256=NEW.content_sha256
)
BEGIN SELECT RAISE(ABORT,'Creator publication snapshot scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER creator_media_publications_identity_update BEFORE UPDATE ON creator_media_publications
WHEN NEW.media_id IS NOT OLD.media_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.channel_id IS NOT OLD.channel_id
 OR NEW.submission_id IS NOT OLD.submission_id OR NEW.version<>OLD.version+1
 OR NOT EXISTS(SELECT 1 FROM creator_submission_revisions r WHERE r.submission_id=NEW.submission_id AND r.revision=NEW.submission_revision AND r.content_sha256=NEW.content_sha256)
BEGIN SELECT RAISE(ABORT,'Creator publication identity or version mismatch'); END;

--> statement-breakpoint
CREATE TRIGGER creator_media_publications_no_delete BEFORE DELETE ON creator_media_publications
BEGIN SELECT RAISE(ABORT,'Creator publication records must be withdrawn, not deleted'); END;
