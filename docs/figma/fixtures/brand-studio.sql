-- Disposable checker D1 only. Open the existing channel through a viewer membership.
INSERT INTO channel_invitations
  (id, organization_id, channel_id, invited_email, role, token_sha256, status, expires_at, invited_by, accepted_by, accepted_at)
SELECT 'figma_brand_invite', organization_id, id, 'viewer@tngo.test', 'brand_viewer',
       'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
       'accepted', '2099-01-01', 'owner@tngo.test', 'viewer@tngo.test', CURRENT_TIMESTAMP
FROM channels WHERE organization_id = 'org_tngo' AND slug = 'pof-usa';

INSERT INTO channel_memberships
  (id, organization_id, channel_id, user_email, account_user_id, role, status, invitation_id,
   invited_by, invited_at, activated_by, activated_at)
SELECT 'figma_brand_member', organization_id, channel_id, invited_email, 'clerk:user_figmabrandviewer', role,
       'active', id, invited_by, CURRENT_TIMESTAMP, invited_by, CURRENT_TIMESTAMP
FROM channel_invitations WHERE id = 'figma_brand_invite';
