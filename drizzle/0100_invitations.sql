-- Invitation grants reference the existing channel invitation for Brand access.
CREATE TABLE invitations (
 id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL CHECK(email = lower(trim(email))),
 role TEXT NOT NULL CHECK(role IN ('viewer','brand','creator','instructor')),
 channel_invitation_id TEXT REFERENCES channel_invitations(id),
 token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64),
 status TEXT NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','accepted','revoked','expired','failed')),
 expires_at TEXT NOT NULL,
 invited_by TEXT NOT NULL,
 accepted_user_id TEXT,
 accepted_at TEXT,
 claim_id TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK((role='brand' AND channel_invitation_id IS NOT NULL) OR (role<>'brand' AND channel_invitation_id IS NULL)),
 CHECK((status='accepted' AND accepted_user_id IS NOT NULL AND accepted_at IS NOT NULL AND claim_id IS NOT NULL) OR (status<>'accepted' AND accepted_user_id IS NULL AND accepted_at IS NULL AND claim_id IS NULL))
);
CREATE UNIQUE INDEX invitation_invites_open_email ON invitations(email) WHERE status IN ('invited','accepted');
CREATE UNIQUE INDEX invitation_invites_user ON invitations(accepted_user_id) WHERE accepted_user_id IS NOT NULL;
CREATE INDEX invitation_invites_status_expiry ON invitations(status,expires_at);
CREATE TABLE invitation_waitlist (
 id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL UNIQUE CHECK(email=lower(trim(email))),
 role TEXT NOT NULL CHECK(role IN ('viewer','brand','creator','instructor')),
 created_at TEXT NOT NULL,
 notified_at TEXT
);
CREATE TABLE invitation_rate_limits (
 key TEXT PRIMARY KEY NOT NULL,
 window INTEGER NOT NULL,
 count INTEGER NOT NULL
);
-- A Brand invitation grant cannot succeed unless its existing channel grant succeeds
-- in the same transaction. The existing channel membership remains authoritative.
CREATE TRIGGER invitation_brand_accept AFTER UPDATE OF status ON invitations
WHEN NEW.status='accepted' AND OLD.status='invited' AND NEW.role='brand'
BEGIN
 SELECT CASE WHEN NOT EXISTS (
   SELECT 1 FROM channel_invitations ci JOIN channel_studio_workspaces w
   ON w.channel_id=ci.channel_id AND w.organization_id=ci.organization_id AND w.status='active'
   WHERE ci.id=NEW.channel_invitation_id AND ci.organization_id='org_tngo'
   AND ci.invited_email=NEW.email AND ci.token_sha256=NEW.token_hash
   AND ci.status='pending' AND ci.expires_at>NEW.accepted_at
 ) THEN RAISE(ABORT,'CHANNEL_INVITATION_UNAVAILABLE') END;
 UPDATE channel_invitations SET status='accepted', accepted_by=NEW.email,
 accepted_at=NEW.accepted_at, updated_at=NEW.accepted_at, version=version+1
 WHERE id=NEW.channel_invitation_id;
 INSERT INTO channel_memberships
 (id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at,version,created_at,updated_at)
 SELECT 'invitation_member_'||NEW.id, organization_id,channel_id,invited_email,NEW.accepted_user_id,role,'active',id,invited_by,created_at,NEW.email,NEW.accepted_at,1,NEW.accepted_at,NEW.accepted_at
 FROM channel_invitations WHERE id=NEW.channel_invitation_id;
END;
CREATE TRIGGER invitation_brand_revoke AFTER UPDATE OF status ON invitations
WHEN NEW.status IN ('revoked','expired','failed') AND OLD.status='invited' AND NEW.role='brand'
BEGIN
 UPDATE channel_invitations SET status='revoked',revoked_by=NEW.invited_by,
 revoked_at=NEW.updated_at,updated_at=NEW.updated_at,version=version+1
 WHERE id=NEW.channel_invitation_id AND status='pending';
END;
-- Legacy acceptance must not activate a channel without consuming its invitation grant.
CREATE TRIGGER invitation_channel_accept_guard BEFORE UPDATE OF status ON channel_invitations
WHEN NEW.status='accepted' AND OLD.status='pending'
 AND EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id)
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id AND status='accepted' AND email=NEW.accepted_by)
 THEN RAISE(ABORT,'INVITATION_ACCEPTANCE_REQUIRED') END;
END;
CREATE TRIGGER invitation_channel_revoked AFTER UPDATE OF status ON channel_invitations
WHEN OLD.status='pending' AND NEW.status IN ('revoked','expired')
BEGIN
 UPDATE invitations SET status=NEW.status,updated_at=NEW.updated_at
 WHERE channel_invitation_id=NEW.id AND status='invited';
END;
