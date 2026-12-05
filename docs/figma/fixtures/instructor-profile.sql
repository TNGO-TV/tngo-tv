-- An eligible public teaching identity in the disposable checker database.
INSERT INTO channels(id, organization_id, slug, name, channel_type, verification_status, publishing_status)
VALUES ('figma_public_instructor', 'org_tngo', 'figma-review-instructor', 'Review instructor', 'instructor', 'verified', 'active');
INSERT INTO channel_studio_workspaces(channel_id, organization_id, status, terms_version, created_by, updated_by)
VALUES ('figma_public_instructor', 'org_tngo', 'active', 'channel_media_terms_v1', 'owner@tngo.test', 'owner@tngo.test');
INSERT INTO academy_instructor_profiles(channel_id, organization_id, display_name, created_by, updated_by)
VALUES ('figma_public_instructor', 'org_tngo', 'Review instructor', 'owner@tngo.test', 'owner@tngo.test');
UPDATE academy_instructor_profiles
SET verification_status = 'verified', verification_evidence_json = '{}',
    verification_evidence_sha256 = '1111111111111111111111111111111111111111111111111111111111111111',
    verified_by = 'owner@tngo.test', verified_at = CURRENT_TIMESTAMP, status = 'active', version = 2
WHERE channel_id = 'figma_public_instructor';
