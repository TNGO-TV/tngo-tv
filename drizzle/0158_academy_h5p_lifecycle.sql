-- Close editing sessions before collecting their private objects. Publications
-- use a separate immutable prefix and never depend on these temporary objects.
ALTER TABLE academy_h5p_drafts ADD COLUMN closed_at TEXT;
ALTER TABLE academy_h5p_drafts ADD COLUMN expires_at TEXT NOT NULL DEFAULT '1970-01-01 00:00:00';
CREATE INDEX academy_h5p_drafts_cleanup ON academy_h5p_drafts(expires_at,closed_at);
CREATE TABLE academy_h5p_publications (
 id TEXT PRIMARY KEY,
 organization_id TEXT NOT NULL,
 course_id TEXT NOT NULL,
 lesson_id TEXT NOT NULL,
 release_id TEXT NOT NULL CHECK(length(release_id)=64 AND release_id NOT GLOB '*[^0-9a-f]*'),
 manifest_sha256 TEXT NOT NULL CHECK(length(manifest_sha256)=64),
 object_prefix TEXT NOT NULL UNIQUE,
 draft_id TEXT NOT NULL REFERENCES academy_h5p_drafts(id),
 reviewed_by TEXT NOT NULL,
 reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(course_id,organization_id) REFERENCES courses(id,organization_id),
 FOREIGN KEY(lesson_id,course_id) REFERENCES lessons(id,course_id)
);
CREATE TRIGGER academy_h5p_publications_immutable_update BEFORE UPDATE ON academy_h5p_publications
 BEGIN SELECT RAISE(ABORT,'Reviewed publications are immutable'); END;
CREATE TRIGGER academy_h5p_publications_immutable_delete BEFORE DELETE ON academy_h5p_publications
 BEGIN SELECT RAISE(ABORT,'Reviewed publications are immutable'); END;
ALTER TABLE lessons ADD COLUMN h5p_publication_id TEXT REFERENCES academy_h5p_publications(id);
ALTER TABLE lessons ADD COLUMN h5p_enabled INTEGER NOT NULL DEFAULT 0 CHECK(h5p_enabled IN(0,1));
ALTER TABLE quiz_attempts ADD COLUMN h5p_publication_id TEXT REFERENCES academy_h5p_publications(id);
ALTER TABLE academy_h5p_drafts ADD COLUMN last_cleaned_at TEXT;
ALTER TABLE academy_h5p_drafts ADD COLUMN cleanup_cursor TEXT;
ALTER TABLE academy_h5p_drafts ADD COLUMN submitted_at TEXT;
ALTER TABLE academy_h5p_drafts ADD COLUMN submitted_etag TEXT;
