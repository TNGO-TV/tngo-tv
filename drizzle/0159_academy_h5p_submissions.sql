-- One completion can produce several xAPI verbs or a retried HTTP request.
-- Only a new submission may consume another authoritative native attempt.
ALTER TABLE quiz_attempts ADD COLUMN h5p_submission_id TEXT
 CHECK(h5p_submission_id IS NULL OR length(h5p_submission_id)=36);
CREATE UNIQUE INDEX quiz_attempts_h5p_submission
 ON quiz_attempts(enrolment_id,h5p_publication_id,h5p_submission_id);
