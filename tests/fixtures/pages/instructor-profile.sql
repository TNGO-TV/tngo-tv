-- An eligible public teaching identity in the disposable checker database.
INSERT OR IGNORE INTO organization_memberships(id, organization_id, user_email, role, status, account_user_id)
VALUES ('fixture_profile_fixture_owner', 'org_tngo', 'profile-fixture-owner@tngo.test', 'owner', 'active', 'clerk:fixture-profile-owner');
INSERT INTO channels(id, organization_id, slug, name, channel_type, verification_status, publishing_status)
VALUES ('fixture_public_instructor', 'org_tngo', 'fixture-review-instructor', 'Review instructor', 'instructor', 'verified', 'active');
INSERT INTO channel_studio_workspaces(channel_id, organization_id, status, terms_version, created_by, updated_by)
VALUES ('fixture_public_instructor', 'org_tngo', 'active', 'channel_media_terms_v1', 'profile-fixture-owner@tngo.test', 'profile-fixture-owner@tngo.test');
INSERT INTO academy_instructor_profiles(channel_id, organization_id, display_name, created_by, updated_by, actor_account_user_id)
VALUES ('fixture_public_instructor', 'org_tngo', 'Review instructor', 'profile-fixture-owner@tngo.test', 'profile-fixture-owner@tngo.test', 'clerk:fixture-profile-owner');
UPDATE academy_instructor_profiles
SET verification_status = 'verified', verification_evidence_json = '{}',
    verification_evidence_sha256 = '1111111111111111111111111111111111111111111111111111111111111111',
    verified_by = 'profile-fixture-owner@tngo.test', verified_at = CURRENT_TIMESTAMP, status = 'active', version = 2
WHERE channel_id = 'fixture_public_instructor';
