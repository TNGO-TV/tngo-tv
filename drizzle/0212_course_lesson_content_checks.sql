CREATE TABLE course_lesson_content_checks (
  draft_id TEXT NOT NULL REFERENCES academy_h5p_drafts(id),
  submitted_etag TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('cleared','removed_illegal')),
  publication_id TEXT REFERENCES academy_h5p_publications(id) DEFERRABLE INITIALLY DEFERRED,
  checked_by TEXT NOT NULL,
  checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (draft_id, submitted_etag)
);
