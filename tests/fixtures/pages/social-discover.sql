-- Discover's default viewer sees the five shared candidate profiles and two published Flares.
-- A private profile keeps this checker identity out of other viewers' discovery results.
INSERT INTO social_profiles (id, account_user_id, type, name, privacy, onboarded, created_at, updated_at)
VALUES ('fixture_discover', 'clerk:user_fixturediscover', 'viewer', 'Range Day', 'private', 1,
        '2026-11-01T08:00:00Z', '2026-11-01T08:00:00Z');

-- Exclude the other checker identity from the candidate list when both sessions share D1.
INSERT INTO social_blocks (blocker_id, blocked_id, created_at)
VALUES ('fixture_discover', 'fixture_me', '2026-11-01T08:00:00Z');
