-- Private creator review packages. These tables never project into public editorial/release tables.
CREATE TABLE creator_submissions (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
 channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 media_id TEXT NOT NULL REFERENCES official_channel_media(id) ON DELETE RESTRICT,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','changes_requested','approved')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
 draft_revision INTEGER NOT NULL DEFAULT 1 CHECK(draft_revision > 0),
 submitted_revision INTEGER,
 submitted_media_fingerprint TEXT,
 submitted_at TEXT,
 reviewed_at TEXT,
 review_note TEXT NOT NULL DEFAULT '',
 created_by TEXT NOT NULL,
 updated_by TEXT NOT NULL,
 mutation_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(organization_id,channel_id,media_id),
 CHECK(submitted_revision IS NULL OR submitted_revision BETWEEN 1 AND draft_revision),
 CHECK(status = 'draft' OR (submitted_revision IS NOT NULL AND submitted_at IS NOT NULL AND submitted_media_fingerprint IS NOT NULL)),
 CHECK(status NOT IN ('submitted','approved') OR draft_revision = submitted_revision)
);
--> statement-breakpoint
CREATE INDEX creator_submissions_channel_queue_idx ON creator_submissions(organization_id,channel_id,updated_at DESC,id);
--> statement-breakpoint
CREATE TABLE creator_submission_revisions (
 submission_id TEXT NOT NULL REFERENCES creator_submissions(id) ON DELETE RESTRICT,
 revision INTEGER NOT NULL CHECK(revision > 0),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
 synopsis TEXT NOT NULL CHECK(length(synopsis) <= 4000),
 revision_notes TEXT NOT NULL CHECK(length(revision_notes) <= 2000),
 caption_status TEXT NOT NULL CHECK(caption_status IN ('missing','provided','not_required')),
 caption_text TEXT NOT NULL CHECK(length(CAST(caption_text AS BLOB)) <= 49152),
 caption_reason TEXT NOT NULL CHECK(length(caption_reason) <= 1000),
 content_sha256 TEXT NOT NULL CHECK(length(content_sha256) = 64),
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY(submission_id,revision),
 CHECK((caption_status = 'provided' AND length(caption_text) > 0 AND caption_reason = '') OR
       (caption_status = 'not_required' AND length(trim(caption_reason)) > 0 AND caption_text = '') OR
       (caption_status = 'missing' AND caption_text = '' AND caption_reason = ''))
);
--> statement-breakpoint
CREATE TABLE creator_submission_events (
 id TEXT PRIMARY KEY NOT NULL,
 submission_id TEXT NOT NULL,
 revision INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('submitted','changes_requested','approved')),
 actor_email TEXT NOT NULL,
 review_note TEXT NOT NULL DEFAULT '',
 media_fingerprint TEXT NOT NULL,
 created_at TEXT NOT NULL,
 FOREIGN KEY(submission_id,revision) REFERENCES creator_submission_revisions(submission_id,revision) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TRIGGER creator_submissions_scope_insert BEFORE INSERT ON creator_submissions
WHEN NEW.organization_id <> 'org_tngo' OR NOT EXISTS (
 SELECT 1 FROM official_channel_media media
 JOIN channel_studio_workspaces workspace ON workspace.channel_id=media.channel_id AND workspace.organization_id=media.organization_id AND workspace.status='active'
 WHERE media.id=NEW.media_id AND media.organization_id=NEW.organization_id AND media.channel_id=NEW.channel_id
   AND media.media_kind='video' AND media.automatic_publish=0 AND media.automatic_syndication=0
)
BEGIN SELECT RAISE(ABORT,'creator submission channel scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submissions_identity_immutable BEFORE UPDATE OF id,organization_id,channel_id,media_id,created_by,created_at ON creator_submissions
BEGIN SELECT RAISE(ABORT,'creator submission identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submission_revisions_no_update BEFORE UPDATE ON creator_submission_revisions
BEGIN SELECT RAISE(ABORT,'creator submission revisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submission_revisions_no_delete BEFORE DELETE ON creator_submission_revisions
BEGIN SELECT RAISE(ABORT,'creator submission revisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submission_events_no_update BEFORE UPDATE ON creator_submission_events
BEGIN SELECT RAISE(ABORT,'creator submission events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER creator_submission_events_no_delete BEFORE DELETE ON creator_submission_events
BEGIN SELECT RAISE(ABORT,'creator submission events are immutable'); END;
