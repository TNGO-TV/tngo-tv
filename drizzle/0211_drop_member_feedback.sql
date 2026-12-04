-- The member Feedback button and everything behind it were removed (owner, 30 Nov 2026).
-- Production held no rows (SELECT COUNT(*) FROM member_feedback = 0, read 30 Nov 2026).
DROP INDEX IF EXISTS member_feedback_filter;
DROP INDEX IF EXISTS member_feedback_user;
DROP TABLE IF EXISTS member_feedback;
