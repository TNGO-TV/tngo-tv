CREATE INDEX invitation_delivery_normalized_email ON invitation_delivery_queue(lower(email));
CREATE TRIGGER invitation_delivery_unique_recipient BEFORE INSERT ON invitation_delivery_queue
WHEN EXISTS (SELECT 1 FROM invitation_delivery_queue WHERE lower(email)=lower(NEW.email))
BEGIN
  SELECT RAISE(ABORT,'Recipient already queued');
END;
CREATE TABLE invitation_feedback_pending (
  message_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('Bounce','Complaint')),
  received_at TEXT NOT NULL
);
CREATE TRIGGER invitation_delivery_apply_feedback AFTER UPDATE OF message_id ON invitation_delivery_queue
WHEN EXISTS (SELECT 1 FROM invitation_feedback_pending WHERE message_id=NEW.message_id)
BEGIN
  UPDATE invitations SET status='failed',updated_at=NEW.updated_at WHERE id=NEW.invite_id AND status='invited';
  UPDATE invitation_delivery_queue SET state='failed',failure=(SELECT kind FROM invitation_feedback_pending WHERE message_id=NEW.message_id) WHERE id=NEW.id;
  DELETE FROM invitation_feedback_pending WHERE message_id=NEW.message_id;
END;
