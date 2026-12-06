-- Disposable checker D1 only. Open the existing channel through a viewer membership.
INSERT INTO channel_invitations
  (id, organization_id, channel_id, invited_email, role, token_sha256, status, expires_at, invited_by, accepted_by, accepted_at)
SELECT 'fixture_brand_invite', organization_id, id, 'viewer@tngo.test', 'brand_viewer',
       'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
       'accepted', '2099-01-01', 'owner@tngo.test', 'viewer@tngo.test', CURRENT_TIMESTAMP
FROM channels WHERE organization_id = 'org_tngo' AND slug = 'pof-usa';

INSERT INTO channel_memberships
  (id, organization_id, channel_id, user_email, account_user_id, role, status, invitation_id,
   invited_by, invited_at, activated_by, activated_at)
SELECT 'fixture_brand_member', organization_id, channel_id, invited_email, 'clerk:user_fixturebrandviewer', role,
       'active', id, invited_by, CURRENT_TIMESTAMP, invited_by, CURRENT_TIMESTAMP
FROM channel_invitations WHERE id = 'fixture_brand_invite';

-- A second authorized workspace exercises the switch-off overview on the same local identity.
INSERT INTO channels(id,organization_id,slug,name,description,channel_type,verification_status,publishing_status,created_at,updated_at)
SELECT 'local-other-brand',organization_id,'local-other-brand','Local brand','',channel_type,verification_status,publishing_status,created_at,updated_at FROM channels WHERE slug='pof-usa';
INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by)
SELECT 'local-other-brand',organization_id,'active',terms_version,created_by,updated_by FROM channel_studio_workspaces WHERE channel_id=(SELECT id FROM channels WHERE slug='pof-usa');
-- Disposable checker D1 only. Open the existing channel through a viewer membership.
INSERT INTO channel_invitations
  (id, organization_id, channel_id, invited_email, role, token_sha256, status, expires_at, invited_by, accepted_by, accepted_at)
SELECT 'fixture_other_invite', organization_id, id, 'viewer@tngo.test', 'brand_viewer',
       'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
       'accepted', '2099-01-01', 'owner@tngo.test', 'viewer@tngo.test', CURRENT_TIMESTAMP
FROM channels WHERE organization_id = 'org_tngo' AND slug = 'local-other-brand';

INSERT INTO channel_memberships
  (id, organization_id, channel_id, user_email, account_user_id, role, status, invitation_id,
   invited_by, invited_at, activated_by, activated_at)
SELECT 'fixture_other_member', organization_id, channel_id, invited_email, 'clerk:user_fixturebrandviewer', role,
       'active', id, invited_by, CURRENT_TIMESTAMP, invited_by, CURRENT_TIMESTAMP
FROM channel_invitations WHERE id = 'fixture_other_invite';

-- The Overview frames show the editor for an existing draft. Version zero opens
-- manufacturer setup instead. Give both local workspaces a valid private draft.
INSERT INTO channel_public_profiles
  (channel_id, organization_id, draft_json, updated_by, created_at, updated_at)
SELECT id, organization_id,
       '{"description":"Local profile description","officialContactUrl":"https://contact.example/office","recipients":[{"id":"office","label":"Office","email":"office@contact.example"}]}',
       'owner@tngo.test', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM channels WHERE organization_id = 'org_tngo' AND slug IN ('pof-usa', 'local-other-brand');
