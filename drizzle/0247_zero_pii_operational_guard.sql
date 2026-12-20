-- Operational contact scrub after 0246 account-ID keying. Replay-safe.
-- Apply only after reviewed account bindings and compatible application release.
-- No identity is inferred from an email and no role/status/payment is changed.
-- Pending invitations/delivery and immutable financial/legal history require their
-- separately coordinated retention contract. This is not a Time Travel/backups erase.
-- Run through the migration runner's atomic transaction/batch, never statement-by-statement.

DROP TRIGGER IF EXISTS `channel_invitations_transition_guard`;
--> statement-breakpoint

CREATE TRIGGER `channel_invitations_transition_guard`
BEFORE UPDATE ON `channel_invitations`
WHEN ((NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`invited_email` IS NOT OLD.`invited_email`
	OR NEW.`role` IS NOT OLD.`role`
	OR NEW.`token_sha256` IS NOT OLD.`token_sha256`
	OR NEW.`expires_at` IS NOT OLD.`expires_at`
	OR NEW.`invited_by` IS NOT OLD.`invited_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (OLD.`status` = 'pending' AND NEW.`status` IN ('accepted', 'revoked', 'expired')))
	OR (NEW.`status` = 'accepted' AND julianday(NEW.`expires_at`) <= julianday('now'))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`invited_email` IS NOT OLD.`invited_email` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`accepted_by` IS NOT OLD.`accepted_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`invited_email` IS CASE WHEN OLD.`invited_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_email`=d.email THEN d.redaction_email ELSE OLD.`invited_email` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`accepted_by` IS CASE WHEN OLD.`accepted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`accepted_by`=d.email THEN d.redaction_email ELSE OLD.`accepted_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('accepted','revoked','expired') AND OLD.invited_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`invited_email` IS ''
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`accepted_by` IS CASE WHEN OLD.accepted_by IS NULL THEN NULL ELSE '' END
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'invalid invitation mutation or transition'); END;
--> statement-breakpoint

DROP TRIGGER IF EXISTS `channel_invitations_tenant_update`;
--> statement-breakpoint

CREATE TRIGGER `channel_invitations_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_invitations`
WHEN ((NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`invited_email` IS NOT OLD.`invited_email` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`accepted_by` IS NOT OLD.`accepted_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`invited_email` IS CASE WHEN OLD.`invited_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_email`=d.email THEN d.redaction_email ELSE OLD.`invited_email` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`accepted_by` IS CASE WHEN OLD.`accepted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`accepted_by`=d.email THEN d.redaction_email ELSE OLD.`accepted_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('accepted','revoked','expired') AND OLD.invited_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`invited_email` IS ''
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`accepted_by` IS CASE WHEN OLD.accepted_by IS NULL THEN NULL ELSE '' END
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant or workspace mismatch'); END;
--> statement-breakpoint

DROP TRIGGER IF EXISTS `invitation_channel_accept_guard`;
--> statement-breakpoint

CREATE TRIGGER invitation_channel_accept_guard BEFORE UPDATE OF status ON channel_invitations
WHEN ((NEW.status='accepted' AND OLD.status='pending'
 AND EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`invited_email` IS NOT OLD.`invited_email` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`accepted_by` IS NOT OLD.`accepted_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`invited_email` IS CASE WHEN OLD.`invited_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_email`=d.email THEN d.redaction_email ELSE OLD.`invited_email` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`accepted_by` IS CASE WHEN OLD.`accepted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`accepted_by`=d.email THEN d.redaction_email ELSE OLD.`accepted_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('accepted','revoked','expired') AND OLD.invited_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`invited_email` IS ''
 AND NEW.`role` IS OLD.`role`
 AND NEW.`token_sha256` IS OLD.`token_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`expires_at` IS OLD.`expires_at`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`accepted_by` IS CASE WHEN OLD.accepted_by IS NULL THEN NULL ELSE '' END
 AND NEW.`accepted_at` IS OLD.`accepted_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id AND status='accepted' AND email=NEW.accepted_by)
 THEN RAISE(ABORT,'INVITATION_ACCEPTANCE_REQUIRED') END;
END;
--> statement-breakpoint

DROP TRIGGER IF EXISTS `channel_memberships_transition_guard`;
--> statement-breakpoint

CREATE TRIGGER `channel_memberships_transition_guard`
BEFORE UPDATE ON `channel_memberships`
WHEN ((NEW.`id` IS NOT OLD.`id` OR NEW.`organization_id` IS NOT OLD.`organization_id` OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`invitation_id` IS NOT OLD.`invitation_id`
	OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`invited_at` IS NOT OLD.`invited_at` OR NEW.`created_at` IS NOT OLD.`created_at`
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'invited' AND NEW.`status` IN ('active', 'revoked'))
		OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'revoked'))
		OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'revoked'))
	))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'invalid channel membership mutation or transition'); END;
--> statement-breakpoint

DROP TRIGGER IF EXISTS `channel_memberships_tenant_update`;
--> statement-breakpoint

CREATE TRIGGER `channel_memberships_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`invitation_id`,`user_email`,`role`,`status` ON `channel_memberships`
WHEN ((NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
)
	OR NOT EXISTS (
		SELECT 1 FROM `channel_invitations`
		WHERE `id` = NEW.`invitation_id` AND `organization_id` = NEW.`organization_id`
			AND `channel_id` = NEW.`channel_id` AND `invited_email` = NEW.`user_email`
			AND `role` = NEW.`role`
			AND ((NEW.`status` = 'invited' AND `status` = 'pending')
				OR (NEW.`status` IN ('active', 'suspended', 'revoked') AND `status` = 'accepted'))
	)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;
--> statement-breakpoint

DROP TRIGGER IF EXISTS `channel_memberships_active_brand_update`;
--> statement-breakpoint

CREATE TRIGGER `channel_memberships_active_brand_update`
BEFORE UPDATE OF `status`,`channel_id`,`organization_id` ON `channel_memberships`
WHEN ((NEW.`status` = 'active' AND NOT EXISTS (
	SELECT 1 FROM `channel_studio_workspaces`
	WHERE `channel_id` = NEW.`channel_id` AND `organization_id` = NEW.`organization_id`
		AND `status` = 'active'
)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`user_email` IS NOT OLD.`user_email` OR NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`invited_by` IS NOT OLD.`invited_by` OR NEW.`activated_by` IS NOT OLD.`activated_by` OR NEW.`suspended_by` IS NOT OLD.`suspended_by` OR NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`invited_by` IS CASE WHEN OLD.`invited_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`invited_by`=d.email THEN d.redaction_email ELSE OLD.`invited_by` END
 AND NEW.`activated_by` IS CASE WHEN OLD.`activated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`activated_by`=d.email THEN d.redaction_email ELSE OLD.`activated_by` END
 AND NEW.`suspended_by` IS CASE WHEN OLD.`suspended_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`suspended_by`=d.email THEN d.redaction_email ELSE OLD.`suspended_by` END
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))) AND NOT (
 OLD.status IN ('active','suspended','revoked') AND OLD.user_email<>''
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`user_email` IS ''
 AND NEW.`account_user_id` IS OLD.`account_user_id`
 AND NEW.`role` IS OLD.`role`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`invitation_id` IS OLD.`invitation_id`
 AND NEW.`invited_by` IS OLD.`invited_by`
 AND NEW.`invited_at` IS OLD.`invited_at`
 AND NEW.`activated_by` IS OLD.`activated_by`
 AND NEW.`activated_at` IS OLD.`activated_at`
 AND NEW.`suspended_by` IS OLD.`suspended_by`
 AND NEW.`suspended_at` IS OLD.`suspended_at`
 AND NEW.`revoked_by` IS OLD.`revoked_by`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revocation_reason` IS OLD.`revocation_reason`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
)
BEGIN SELECT RAISE(ABORT, 'active membership requires an active channel studio workspace'); END;
--> statement-breakpoint

DROP INDEX IF EXISTS channel_memberships_open_user_unique;
--> statement-breakpoint

CREATE UNIQUE INDEX channel_memberships_open_user_unique ON channel_memberships(channel_id,user_email) WHERE status IN ('invited','active','suspended') AND user_email<>'';
--> statement-breakpoint

DROP INDEX IF EXISTS invitation_invites_open_email;
--> statement-breakpoint

CREATE UNIQUE INDEX invitation_invites_open_email ON invitations(email) WHERE status IN ('invited','accepted') AND email<>'';
--> statement-breakpoint

UPDATE organization_memberships SET user_email='' WHERE user_email<>'';
--> statement-breakpoint

UPDATE devices SET user_email='' WHERE user_email<>'';
--> statement-breakpoint

UPDATE playback_progress SET user_email='' WHERE user_email<>'';
--> statement-breakpoint

UPDATE playback_progress_events SET user_email='' WHERE user_email<>'';
--> statement-breakpoint

UPDATE playback_sessions SET user_email='' WHERE user_email<>'';
--> statement-breakpoint

UPDATE newsletter_preferences SET email='' WHERE email<>'';
--> statement-breakpoint

UPDATE course_leads SET email='' WHERE email<>'';
--> statement-breakpoint

UPDATE channel_invitations SET invited_email='',accepted_by=CASE WHEN accepted_by IS NULL THEN NULL ELSE '' END WHERE status IN ('accepted','revoked','expired') AND invited_email<>'';
--> statement-breakpoint

UPDATE channel_memberships SET user_email='' WHERE status IN ('active','suspended','revoked') AND user_email<>'';
--> statement-breakpoint

UPDATE invitations SET email='' WHERE status='accepted' AND accepted_user_id IS NOT NULL AND email<>'';
--> statement-breakpoint

-- Project only existing operational review fields; unknown/alternate contact
-- keys are discarded rather than maintaining an incomplete contact-name denylist.
-- Preserve scalar/array/boolean JSON types, subject bindings and attachment evidence.
UPDATE academy_instructor_applications_d1
SET payload_json=COALESCE((
 SELECT json_group_object(key,json(CASE type
   WHEN 'text' THEN json_quote(value)
   WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null'
   ELSE value END))
 FROM json_each(academy_instructor_applications_d1.payload_json)
 WHERE key IN ('name','country','channels','experience','credentials','certificationLinks',
   'sampleVideoUrl','socialLinks','agreed','commsTermsVersion','consentedAt')
),'{}')
WHERE EXISTS (
 SELECT 1 FROM json_each(academy_instructor_applications_d1.payload_json)
 WHERE key NOT IN ('name','country','channels','experience','credentials','certificationLinks',
   'sampleVideoUrl','socialLinks','agreed','commsTermsVersion','consentedAt')
);
--> statement-breakpoint
