-- Existing unbound private sessions cannot be reopened by the editor.
-- No publication, learner or payment records are changed.
ALTER TABLE academy_h5p_drafts ADD COLUMN release_id TEXT
  CHECK(release_id IS NULL OR (length(release_id)=64 AND release_id NOT GLOB '*[^0-9a-f]*'));
