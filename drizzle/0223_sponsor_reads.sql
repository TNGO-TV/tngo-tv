-- In-video sponsor reads (owner decision 7 Dec 2026). Each creator submission revision records
-- the reads its creator marked, and whether the creator answered the question at all ("this video
-- has no sponsor reads" is an answer). Revisions stay immutable; old revisions read as unanswered.
ALTER TABLE creator_submission_revisions ADD COLUMN sponsor_reads TEXT NOT NULL DEFAULT '[]'
 CHECK(json_valid(sponsor_reads) AND json_type(sponsor_reads)='array' AND json_array_length(sponsor_reads)<=10);
ALTER TABLE creator_submission_revisions ADD COLUMN sponsor_reads_declared INTEGER NOT NULL DEFAULT 0
 CHECK(sponsor_reads_declared IN (0,1));
