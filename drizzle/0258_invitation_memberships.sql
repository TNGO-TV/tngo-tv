-- A decision never changes the invitation role, paid subscription or verification.
CREATE TABLE invitation_membership_decisions (
  revision INTEGER PRIMARY KEY AUTOINCREMENT,
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('grant','revoke')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER CHECK(expires_at IS NULL OR (decision='grant' AND expires_at>created_at))
);
CREATE INDEX invitation_membership_latest ON invitation_membership_decisions(invitation_id,revision DESC);
