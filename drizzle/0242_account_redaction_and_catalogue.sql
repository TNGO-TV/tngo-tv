-- Privacy-only changes require a due deletion with acknowledged identity-provider deletion.
-- No financial terms, content, rights, tenant, status or relation keys may change in this exception.
ALTER TABLE account_deletions ADD COLUMN redaction_user_id TEXT;
ALTER TABLE account_deletions ADD COLUMN redaction_email TEXT;

DROP TRIGGER `channel_invitations_transition_guard`;
CREATE TRIGGER `channel_invitations_transition_guard`
BEFORE UPDATE ON `channel_invitations`
WHEN (NEW.`id` IS NOT OLD.`id`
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
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT, 'invalid invitation mutation or transition'); END;

DROP TRIGGER `channel_invitations_tenant_update`;
CREATE TRIGGER `channel_invitations_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id` ON `channel_invitations`
WHEN (NOT EXISTS (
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
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT, 'channel invitation tenant or workspace mismatch'); END;

DROP TRIGGER `invitation_channel_accept_guard`;
CREATE TRIGGER invitation_channel_accept_guard BEFORE UPDATE OF status ON channel_invitations
WHEN (NEW.status='accepted' AND OLD.status='pending'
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
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invitations WHERE channel_invitation_id=NEW.id AND status='accepted' AND email=NEW.accepted_by)
 THEN RAISE(ABORT,'INVITATION_ACCEPTANCE_REQUIRED') END;
END;

DROP TRIGGER `channel_memberships_transition_guard`;
CREATE TRIGGER `channel_memberships_transition_guard`
BEFORE UPDATE ON `channel_memberships`
WHEN (NEW.`id` IS NOT OLD.`id` OR NEW.`organization_id` IS NOT OLD.`organization_id` OR NEW.`channel_id` IS NOT OLD.`channel_id`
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
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT, 'invalid channel membership mutation or transition'); END;

DROP TRIGGER `channel_memberships_tenant_update`;
CREATE TRIGGER `channel_memberships_tenant_update`
BEFORE UPDATE OF `organization_id`,`channel_id`,`invitation_id`,`user_email`,`role`,`status` ON `channel_memberships`
WHEN (NOT EXISTS (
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
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT, 'channel membership tenant, workspace, or invitation mismatch'); END;

DROP TRIGGER `channel_memberships_active_brand_update`;
CREATE TRIGGER `channel_memberships_active_brand_update`
BEFORE UPDATE OF `status`,`channel_id`,`organization_id` ON `channel_memberships`
WHEN (NEW.`status` = 'active' AND NOT EXISTS (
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
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT, 'active membership requires an active channel studio workspace'); END;

DROP TRIGGER `channel_public_profiles_version_update`;
CREATE TRIGGER channel_public_profiles_version_update BEFORE UPDATE ON channel_public_profiles
WHEN (NEW.channel_id IS NOT OLD.channel_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.created_at IS NOT OLD.created_at OR NEW.version <> OLD.version + 1) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`updated_by` IS NOT OLD.`updated_by` OR NEW.`published_by` IS NOT OLD.`published_by`)
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`draft_json` IS OLD.`draft_json`
 AND NEW.`published_json` IS OLD.`published_json`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`publication_token` IS OLD.`publication_token`
 AND NEW.`published_at` IS OLD.`published_at`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END
 AND NEW.`published_by` IS CASE WHEN OLD.`published_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`published_by`=d.email THEN d.redaction_email ELSE OLD.`published_by` END))
BEGIN SELECT RAISE(ABORT,'invalid public profile identity or version'); END;

DROP TRIGGER `channel_studio_workspaces_transition_guard`;
CREATE TRIGGER `channel_studio_workspaces_transition_guard`
BEFORE UPDATE ON `channel_studio_workspaces`
WHEN (NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`created_by` IS NOT OLD.`created_by`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`template_key` IS NOT OLD.`template_key`
	OR NEW.`template_version` < OLD.`template_version`
	OR NEW.`version` <> OLD.`version` + 1
	OR (NEW.`status` IS NOT OLD.`status` AND NOT (
		(OLD.`status` = 'provisioning' AND NEW.`status` IN ('active', 'suspended', 'retired'))
		OR (OLD.`status` = 'active' AND NEW.`status` IN ('suspended', 'retired'))
		OR (OLD.`status` = 'suspended' AND NEW.`status` IN ('active', 'retired'))
	))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`template_key` IS OLD.`template_key`
 AND NEW.`template_version` IS OLD.`template_version`
 AND NEW.`terms_version` IS OLD.`terms_version`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT, 'invalid channel studio workspace mutation or transition'); END;

DROP TRIGGER `channel_studio_workspaces_tenant_update`;
CREATE TRIGGER channel_studio_workspaces_tenant_update BEFORE UPDATE OF organization_id,channel_id ON channel_studio_workspaces
WHEN (NOT EXISTS (SELECT 1 FROM channels WHERE id=NEW.channel_id AND organization_id=NEW.organization_id
 AND channel_type IN ('manufacturer','creator','range','instructor','business'))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`template_key` IS OLD.`template_key`
 AND NEW.`template_version` IS OLD.`template_version`
 AND NEW.`terms_version` IS OLD.`terms_version`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT,'channel studio workspace tenant mismatch'); END;

DROP TRIGGER `channel_artwork_assets_tenant_update`;
CREATE TRIGGER `channel_artwork_assets_tenant_update`
BEFORE UPDATE ON `channel_artwork_assets`
WHEN (NEW.`id` IS NOT OLD.`id`
	OR NEW.`organization_id` IS NOT OLD.`organization_id`
	OR NEW.`channel_id` IS NOT OLD.`channel_id`
	OR NEW.`slot` IS NOT OLD.`slot`
	OR NEW.`created_at` IS NOT OLD.`created_at`
	OR NEW.`version` <> OLD.`version` + 1
	OR NOT EXISTS (
		SELECT 1
		FROM `channels` channel
		JOIN `channel_studio_workspaces` workspace
			ON workspace.`channel_id` = channel.`id`
			AND workspace.`organization_id` = channel.`organization_id`
			AND workspace.`status` = 'active'
		JOIN `media_assets` asset
			ON asset.`id` = NEW.`asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
			AND asset.`kind` = 'channel_artwork'
			AND asset.`status` = 'ready'
			AND asset.`archive_provider` = 'r2_owned'
			AND asset.`storage_key` IS NOT NULL
		WHERE channel.`id` = NEW.`channel_id`
			AND channel.`organization_id` = NEW.`organization_id`
	)
	OR (
		NEW.`asset_id` IS NOT OLD.`asset_id`
		AND (
			NEW.`status` <> 'pending_review'
			OR NEW.`reviewed_by` IS NOT NULL
			OR NEW.`reviewed_at` IS NOT NULL
		)
	)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`submitted_by` IS NOT OLD.`submitted_by` OR NEW.`reviewed_by` IS NOT OLD.`reviewed_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`slot` IS OLD.`slot`
 AND NEW.`asset_id` IS OLD.`asset_id`
 AND NEW.`width` IS OLD.`width`
 AND NEW.`height` IS OLD.`height`
 AND NEW.`alt_text` IS OLD.`alt_text`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`reviewed_at` IS OLD.`reviewed_at`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`submitted_by` IS CASE WHEN OLD.`submitted_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`submitted_by`=d.email THEN d.redaction_email ELSE OLD.`submitted_by` END
 AND NEW.`reviewed_by` IS CASE WHEN OLD.`reviewed_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by` END))
BEGIN SELECT RAISE(ABORT, 'invalid channel artwork mutation'); END;

DROP TRIGGER `channel_artwork_approved_versions_no_update`;
CREATE TRIGGER channel_artwork_approved_versions_no_update
BEFORE UPDATE ON channel_artwork_approved_versions
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`reviewed_by` IS NOT OLD.`reviewed_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`slot` IS OLD.`slot`
 AND NEW.`asset_id` IS OLD.`asset_id`
 AND NEW.`alt_text` IS OLD.`alt_text`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`reviewed_at` IS OLD.`reviewed_at`
 AND NEW.`reviewed_by` IS CASE WHEN OLD.`reviewed_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by` END))
BEGIN SELECT RAISE(ABORT,'approved artwork revisions are immutable'); END;

DROP TRIGGER `channel_artwork_revocations_no_update`;
CREATE TRIGGER channel_artwork_revocations_no_update
BEFORE UPDATE ON channel_artwork_revocations
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`revoked_by` IS NOT OLD.`revoked_by`)
 AND NEW.`artwork_id` IS OLD.`artwork_id`
 AND NEW.`artwork_version` IS OLD.`artwork_version`
 AND NEW.`revoked_at` IS OLD.`revoked_at`
 AND NEW.`revoked_by` IS CASE WHEN OLD.`revoked_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`revoked_by`=d.email THEN d.redaction_email ELSE OLD.`revoked_by` END))
BEGIN SELECT RAISE(ABORT,'artwork revocations are immutable'); END;

DROP TRIGGER `channel_relationship_disclosures_no_update`;
CREATE TRIGGER `channel_relationship_disclosures_no_update`
BEFORE UPDATE ON `channel_relationship_disclosures`
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`recorded_by` IS NOT OLD.`recorded_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`disclosure_kind` IS OLD.`disclosure_kind`
 AND NEW.`disclosure_text` IS OLD.`disclosure_text`
 AND NEW.`legal_entity_name` IS OLD.`legal_entity_name`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`effective_from` IS OLD.`effective_from`
 AND NEW.`effective_to` IS OLD.`effective_to`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`recorded_by` IS CASE WHEN OLD.`recorded_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`recorded_by`=d.email THEN d.redaction_email ELSE OLD.`recorded_by` END))
BEGIN
	SELECT RAISE(ABORT, 'channel_relationship_disclosures are versioned records');
END;

DROP TRIGGER `channel_audit_events_no_update`;
CREATE TRIGGER `channel_audit_events_no_update`
BEFORE UPDATE ON `channel_audit_events`
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`actor_email` IS NOT OLD.`actor_email`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`actor_role` IS OLD.`actor_role`
 AND NEW.`action` IS OLD.`action`
 AND NEW.`entity_type` IS OLD.`entity_type`
 AND NEW.`entity_id` IS OLD.`entity_id`
 AND NEW.`request_id` IS OLD.`request_id`
 AND NEW.`payload_json` IS OLD.`payload_json`
 AND NEW.`payload_sha256` IS OLD.`payload_sha256`
 AND NEW.`occurred_at` IS OLD.`occurred_at`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`actor_email` IS CASE WHEN OLD.`actor_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`actor_email`=d.email THEN d.redaction_email ELSE OLD.`actor_email` END))
BEGIN SELECT RAISE(ABORT, 'channel audit events are immutable'); END;

DROP TRIGGER `creator_submissions_identity_immutable`;
CREATE TRIGGER creator_submissions_identity_immutable BEFORE UPDATE OF id,organization_id,channel_id,media_id,created_by,created_at ON creator_submissions
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`media_id` IS OLD.`media_id`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`draft_revision` IS OLD.`draft_revision`
 AND NEW.`submitted_revision` IS OLD.`submitted_revision`
 AND NEW.`submitted_media_fingerprint` IS OLD.`submitted_media_fingerprint`
 AND NEW.`submitted_at` IS OLD.`submitted_at`
 AND NEW.`reviewed_at` IS OLD.`reviewed_at`
 AND NEW.`review_note` IS OLD.`review_note`
 AND NEW.`mutation_id` IS OLD.`mutation_id`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT,'creator submission identity is immutable'); END;

DROP TRIGGER `creator_submission_revisions_no_update`;
CREATE TRIGGER creator_submission_revisions_no_update BEFORE UPDATE ON creator_submission_revisions
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`created_by` IS NOT OLD.`created_by`)
 AND NEW.`submission_id` IS OLD.`submission_id`
 AND NEW.`revision` IS OLD.`revision`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`synopsis` IS OLD.`synopsis`
 AND NEW.`revision_notes` IS OLD.`revision_notes`
 AND NEW.`caption_status` IS OLD.`caption_status`
 AND NEW.`caption_text` IS OLD.`caption_text`
 AND NEW.`caption_reason` IS OLD.`caption_reason`
 AND NEW.`content_sha256` IS OLD.`content_sha256`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`sponsor_reads` IS OLD.`sponsor_reads`
 AND NEW.`sponsor_reads_declared` IS OLD.`sponsor_reads_declared`
 AND NEW.`created_by` IS CASE WHEN OLD.`created_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`created_by`=d.email THEN d.redaction_email ELSE OLD.`created_by` END))
BEGIN SELECT RAISE(ABORT,'creator submission revisions are immutable'); END;

DROP TRIGGER `creator_submission_events_no_update`;
CREATE TRIGGER creator_submission_events_no_update BEFORE UPDATE ON creator_submission_events
WHEN NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`actor_email` IS NOT OLD.`actor_email`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`submission_id` IS OLD.`submission_id`
 AND NEW.`revision` IS OLD.`revision`
 AND NEW.`action` IS OLD.`action`
 AND NEW.`review_note` IS OLD.`review_note`
 AND NEW.`media_fingerprint` IS OLD.`media_fingerprint`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`actor_email` IS CASE WHEN OLD.`actor_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`actor_email`=d.email THEN d.redaction_email ELSE OLD.`actor_email` END))
BEGIN SELECT RAISE(ABORT,'creator submission events are immutable'); END;

DROP TRIGGER `creator_media_publications_identity_update`;
CREATE TRIGGER creator_media_publications_identity_update BEFORE UPDATE ON creator_media_publications
WHEN (NEW.media_id IS NOT OLD.media_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.channel_id IS NOT OLD.channel_id
 OR NEW.submission_id IS NOT OLD.submission_id OR NEW.version<>OLD.version+1
 OR NOT EXISTS(SELECT 1 FROM creator_submission_revisions r WHERE r.submission_id=NEW.submission_id AND r.revision=NEW.submission_revision AND r.content_sha256=NEW.content_sha256)) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`published_by` IS NOT OLD.`published_by` OR NEW.`updated_by` IS NOT OLD.`updated_by`)
 AND NEW.`media_id` IS OLD.`media_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`submission_id` IS OLD.`submission_id`
 AND NEW.`submission_revision` IS OLD.`submission_revision`
 AND NEW.`content_sha256` IS OLD.`content_sha256`
 AND NEW.`media_fingerprint` IS OLD.`media_fingerprint`
 AND NEW.`media_release_version` IS OLD.`media_release_version`
 AND NEW.`series_title` IS OLD.`series_title`
 AND NEW.`video_format` IS OLD.`video_format`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`publication_token` IS OLD.`publication_token`
 AND NEW.`published_at` IS OLD.`published_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`published_by` IS CASE WHEN OLD.`published_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`published_by`=d.email THEN d.redaction_email ELSE OLD.`published_by` END
 AND NEW.`updated_by` IS CASE WHEN OLD.`updated_by`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by`=d.email THEN d.redaction_email ELSE OLD.`updated_by` END))
BEGIN SELECT RAISE(ABORT,'Creator publication identity or version mismatch'); END;

DROP TRIGGER `billing_order_terms_immutable`;
CREATE TRIGGER billing_order_terms_immutable BEFORE UPDATE ON billing_orders
 WHEN (NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.account_user_id<>OLD.account_user_id OR NEW.beneficiary_account_user_id IS NOT OLD.beneficiary_account_user_id OR NEW.slot_id IS NOT OLD.slot_id OR NEW.title<>OLD.title OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency OR NEW.mode<>OLD.mode) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`beneficiary_account_user_id` IS NOT OLD.`beneficiary_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`kind` IS OLD.`kind`
 AND NEW.`slot_id` IS OLD.`slot_id`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`amount_minor` IS OLD.`amount_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`stripe_session_id` IS OLD.`stripe_session_id`
 AND NEW.`stripe_invoice_id` IS OLD.`stripe_invoice_id`
 AND NEW.`stripe_payment_intent_id` IS OLD.`stripe_payment_intent_id`
 AND NEW.`payment_url` IS OLD.`payment_url`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`beneficiary_account_user_id` IS CASE WHEN OLD.`beneficiary_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`beneficiary_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`beneficiary_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Immutable order terms'); END;

DROP TRIGGER `billing_slot_terms_immutable`;
CREATE TRIGGER billing_slot_terms_immutable BEFORE UPDATE ON billing_availability
 WHEN (NEW.id<>OLD.id OR NEW.instructor_account_user_id<>OLD.instructor_account_user_id OR NEW.title<>OLD.title OR NEW.starts_at<>OLD.starts_at OR NEW.ends_at<>OLD.ends_at OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`instructor_account_user_id` IS NOT OLD.`instructor_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`title` IS OLD.`title`
 AND NEW.`starts_at` IS OLD.`starts_at`
 AND NEW.`ends_at` IS OLD.`ends_at`
 AND NEW.`amount_minor` IS OLD.`amount_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`active` IS OLD.`active`
 AND NEW.`instructor_account_user_id` IS CASE WHEN OLD.`instructor_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`instructor_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`instructor_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Immutable availability terms'); END;

DROP TRIGGER `creator_subscription_immutable_scope`;
CREATE TRIGGER creator_subscription_immutable_scope BEFORE UPDATE ON creator_subscriptions
WHEN (NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.company_id<>OLD.company_id OR NEW.website_id<>OLD.website_id
 OR NEW.channel_id<>OLD.channel_id OR NEW.account_user_id<>OLD.account_user_id OR NEW.user_email<>OLD.user_email
 OR NEW.provider<>OLD.provider OR NEW.mode<>OLD.mode OR NEW.plan_id<>OLD.plan_id OR NEW.price_minor<>OLD.price_minor
 OR NEW.currency<>OLD.currency OR NEW.interval<>OLD.interval OR NEW.accepted_terms_at<>OLD.accepted_terms_at
 OR NEW.create_idempotency_key<>OLD.create_idempotency_key OR NEW.create_request_sha256<>OLD.create_request_sha256
 OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR NEW.last_event_created<OLD.last_event_created
 OR (OLD.stripe_checkout_session_id IS NOT NULL AND NEW.stripe_checkout_session_id IS NOT OLD.stripe_checkout_session_id)
 OR (OLD.stripe_subscription_id IS NOT NULL AND NEW.stripe_subscription_id IS NOT OLD.stripe_subscription_id)
 OR (OLD.stripe_customer_id IS NOT NULL AND NEW.stripe_customer_id IS NOT OLD.stripe_customer_id)
 OR (OLD.status IN ('canceled','incomplete_expired','checkout_expired') AND NEW.status<>OLD.status)
 OR (OLD.current_period_end IS NOT NULL AND (NEW.current_period_end IS NULL OR NEW.current_period_end<OLD.current_period_end))
 OR (OLD.cancel_at_period_end=1 AND NEW.cancel_at_period_end=0 AND NEW.status<>'canceled')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`user_email` IS NOT OLD.`user_email`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`channel_id` IS OLD.`channel_id`
 AND NEW.`provider` IS OLD.`provider`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`plan_id` IS OLD.`plan_id`
 AND NEW.`price_minor` IS OLD.`price_minor`
 AND NEW.`currency` IS OLD.`currency`
 AND NEW.`interval` IS OLD.`interval`
 AND NEW.`accepted_terms_at` IS OLD.`accepted_terms_at`
 AND NEW.`create_idempotency_key` IS OLD.`create_idempotency_key`
 AND NEW.`create_request_sha256` IS OLD.`create_request_sha256`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`stripe_checkout_session_id` IS OLD.`stripe_checkout_session_id`
 AND NEW.`checkout_url` IS OLD.`checkout_url`
 AND NEW.`stripe_subscription_id` IS OLD.`stripe_subscription_id`
 AND NEW.`stripe_customer_id` IS OLD.`stripe_customer_id`
 AND NEW.`latest_invoice_id` IS OLD.`latest_invoice_id`
 AND NEW.`current_period_start` IS OLD.`current_period_start`
 AND NEW.`current_period_end` IS OLD.`current_period_end`
 AND NEW.`cancel_at_period_end` IS OLD.`cancel_at_period_end`
 AND NEW.`last_event_created` IS OLD.`last_event_created`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`user_email` IS CASE WHEN OLD.`user_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`user_email`=d.email THEN d.redaction_email ELSE OLD.`user_email` END))
BEGIN SELECT RAISE(ABORT,'Creator subscription evidence cannot change identity or regress'); END;

DROP TRIGGER `creator_command_immutable`;
CREATE TRIGGER creator_command_immutable BEFORE UPDATE ON creator_subscription_commands
WHEN (NEW.id<>OLD.id OR NEW.subscription_id<>OLD.subscription_id OR NEW.account_user_id<>OLD.account_user_id
 OR NEW.action<>OLD.action OR NEW.created_at<>OLD.created_at OR OLD.status='confirmed' OR NEW.status<>'confirmed' OR NEW.confirmed_at IS NULL) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`subscription_id` IS OLD.`subscription_id`
 AND NEW.`action` IS OLD.`action`
 AND NEW.`status` IS OLD.`status`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`confirmed_at` IS OLD.`confirmed_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Creator cancellation evidence cannot change identity or regress'); END;

DROP TRIGGER `merchandise_shipping_update_scope`;
CREATE TRIGGER merchandise_shipping_update_scope BEFORE UPDATE ON merchandise_shipping
WHEN (NEW.order_id!=OLD.order_id OR NEW.organization_id!=OLD.organization_id OR NEW.company_id!=OLD.company_id OR NEW.website_id!=OLD.website_id OR NEW.account_user_id!=OLD.account_user_id OR NOT EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=NEW.order_id AND o.organization_id=NEW.organization_id AND o.company_id=NEW.company_id AND o.website_id=NEW.website_id AND o.account_user_id=NEW.account_user_id AND o.mode='test' AND o.status IN ('preparing','outcome_unknown','quoted'))) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id`)
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`state` IS OLD.`state`
 AND NEW.`draft_json` IS OLD.`draft_json`
 AND NEW.`selection_json` IS OLD.`selection_json`
 AND NEW.`operation_token` IS OLD.`operation_token`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Shipping order scope changed'); END;

DROP TRIGGER `merchandise_payment_operations_immutable`;
CREATE TRIGGER merchandise_payment_operations_immutable BEFORE UPDATE ON merchandise_payment_operations
WHEN (NEW.id!=OLD.id OR NEW.organization_id!=OLD.organization_id OR NEW.company_id!=OLD.company_id OR NEW.website_id!=OLD.website_id
 OR NEW.mode!=OLD.mode OR NEW.order_id!=OLD.order_id OR NEW.account_user_id!=OLD.account_user_id
 OR NEW.source_order_version!=OLD.source_order_version OR NEW.source_json!=OLD.source_json OR NEW.source_sha256!=OLD.source_sha256
 OR NEW.preparation_json!=OLD.preparation_json OR NEW.preparation_sha256!=OLD.preparation_sha256 OR NEW.binding_json!=OLD.binding_json OR NEW.binding_sha256!=OLD.binding_sha256
 OR NEW.created_at!=OLD.created_at OR NEW.version!=OLD.version+1
 OR (OLD.native_transaction_id IS NOT NULL AND NEW.native_transaction_id IS NOT OLD.native_transaction_id)
 OR (OLD.payment_intent_id IS NOT NULL AND NEW.payment_intent_id IS NOT OLD.payment_intent_id)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='accepted' AND NEW.phase='native_prepared' OR OLD.phase='native_prepared' AND NEW.phase='claimed' OR OLD.phase='claimed' AND NEW.phase='processed')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`source_order_version` IS OLD.`source_order_version`
 AND NEW.`source_json` IS OLD.`source_json`
 AND NEW.`source_sha256` IS OLD.`source_sha256`
 AND NEW.`preparation_json` IS OLD.`preparation_json`
 AND NEW.`preparation_sha256` IS OLD.`preparation_sha256`
 AND NEW.`binding_json` IS OLD.`binding_json`
 AND NEW.`binding_sha256` IS OLD.`binding_sha256`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`phase` IS OLD.`phase`
 AND NEW.`native_transaction_id` IS OLD.`native_transaction_id`
 AND NEW.`payment_intent_id` IS OLD.`payment_intent_id`
 AND NEW.`lease_token` IS OLD.`lease_token`
 AND NEW.`lease_until` IS OLD.`lease_until`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Merchandise payment identity or progression changed'); END;

DROP TRIGGER `merchandise_refund_operations_immutable`;
CREATE TRIGGER merchandise_refund_operations_immutable BEFORE UPDATE ON merchandise_refund_operations
WHEN (NEW.id IS NOT OLD.id
 OR NEW.organization_id IS NOT OLD.organization_id
 OR NEW.company_id IS NOT OLD.company_id
 OR NEW.website_id IS NOT OLD.website_id
 OR NEW.mode IS NOT OLD.mode
 OR NEW.order_id IS NOT OLD.order_id
 OR NEW.account_user_id IS NOT OLD.account_user_id
 OR NEW.source_order_version IS NOT OLD.source_order_version
 OR NEW.review_json IS NOT OLD.review_json
 OR NEW.review_sha256 IS NOT OLD.review_sha256
 OR NEW.source_json IS NOT OLD.source_json
 OR NEW.source_sha256 IS NOT OLD.source_sha256
 OR NEW.binding_json IS NOT OLD.binding_json
 OR NEW.binding_sha256 IS NOT OLD.binding_sha256
 OR NEW.request_json IS NOT OLD.request_json
 OR NEW.request_sha256 IS NOT OLD.request_sha256
 OR NEW.evidence_json IS NOT OLD.evidence_json
 OR NEW.evidence_sha256 IS NOT OLD.evidence_sha256
 OR NEW.reviewed_by_email IS NOT OLD.reviewed_by_email
 OR NEW.reviewed_by_account_user_id IS NOT OLD.reviewed_by_account_user_id
 OR NEW.created_at IS NOT OLD.created_at
 OR NEW.version<>OLD.version+1
 OR (OLD.native_refund_transaction_id IS NOT NULL AND NEW.native_refund_transaction_id IS NOT OLD.native_refund_transaction_id)
 OR (OLD.provider_refund_id IS NOT NULL AND NEW.provider_refund_id IS NOT OLD.provider_refund_id)
 OR (OLD.credit_request_json IS NOT NULL AND (NEW.credit_request_json IS NOT OLD.credit_request_json OR NEW.credit_request_sha256 IS NOT OLD.credit_request_sha256))
 OR (OLD.credit_note_id IS NOT NULL AND NEW.credit_note_id IS NOT OLD.credit_note_id)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='reviewed' AND NEW.phase='native_claimed' OR OLD.phase='native_claimed' AND NEW.phase='provider_observed' OR OLD.phase='provider_observed' AND NEW.phase='accounting_verified')
 OR (NEW.phase='accounting_verified' AND OLD.phase<>'accounting_verified' AND NEW.provider_status<>'succeeded')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`reviewed_by_email` IS NOT OLD.`reviewed_by_email` OR NEW.`reviewed_by_account_user_id` IS NOT OLD.`reviewed_by_account_user_id` OR NEW.`updated_by_email` IS NOT OLD.`updated_by_email` OR NEW.`updated_by_account_user_id` IS NOT OLD.`updated_by_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`source_order_version` IS OLD.`source_order_version`
 AND NEW.`review_json` IS OLD.`review_json`
 AND NEW.`review_sha256` IS OLD.`review_sha256`
 AND NEW.`source_json` IS OLD.`source_json`
 AND NEW.`source_sha256` IS OLD.`source_sha256`
 AND NEW.`binding_json` IS OLD.`binding_json`
 AND NEW.`binding_sha256` IS OLD.`binding_sha256`
 AND NEW.`request_json` IS OLD.`request_json`
 AND NEW.`request_sha256` IS OLD.`request_sha256`
 AND NEW.`evidence_json` IS OLD.`evidence_json`
 AND NEW.`evidence_sha256` IS OLD.`evidence_sha256`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`phase` IS OLD.`phase`
 AND NEW.`native_refund_transaction_id` IS OLD.`native_refund_transaction_id`
 AND NEW.`provider_refund_id` IS OLD.`provider_refund_id`
 AND NEW.`provider_status` IS OLD.`provider_status`
 AND NEW.`observation_json` IS OLD.`observation_json`
 AND NEW.`credit_request_json` IS OLD.`credit_request_json`
 AND NEW.`credit_request_sha256` IS OLD.`credit_request_sha256`
 AND NEW.`credit_note_id` IS OLD.`credit_note_id`
 AND NEW.`lease_token` IS OLD.`lease_token`
 AND NEW.`lease_until` IS OLD.`lease_until`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`reviewed_by_email` IS CASE WHEN OLD.`reviewed_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by_email`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by_email` END
 AND NEW.`reviewed_by_account_user_id` IS CASE WHEN OLD.`reviewed_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`reviewed_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`reviewed_by_account_user_id` END
 AND NEW.`updated_by_email` IS CASE WHEN OLD.`updated_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_email`=d.email THEN d.redaction_email ELSE OLD.`updated_by_email` END
 AND NEW.`updated_by_account_user_id` IS CASE WHEN OLD.`updated_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`updated_by_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Refund intent identity or progression changed'); END;

DROP TRIGGER `merchandise_refund_credit_operations_immutable`;
CREATE TRIGGER merchandise_refund_credit_operations_immutable BEFORE UPDATE ON merchandise_refund_credit_operations
WHEN (NEW.id IS NOT OLD.id
 OR NEW.organization_id IS NOT OLD.organization_id
 OR NEW.company_id IS NOT OLD.company_id
 OR NEW.website_id IS NOT OLD.website_id
 OR NEW.mode IS NOT OLD.mode
 OR NEW.refund_operation_id IS NOT OLD.refund_operation_id
 OR NEW.order_id IS NOT OLD.order_id
 OR NEW.account_user_id IS NOT OLD.account_user_id
 OR NEW.source_refund_version IS NOT OLD.source_refund_version
 OR NEW.request_review_json IS NOT OLD.request_review_json
 OR NEW.request_review_sha256 IS NOT OLD.request_review_sha256
 OR NEW.source_json IS NOT OLD.source_json
 OR NEW.source_sha256 IS NOT OLD.source_sha256
 OR NEW.request_json IS NOT OLD.request_json
 OR NEW.request_sha256 IS NOT OLD.request_sha256
 OR NEW.requested_by_email IS NOT OLD.requested_by_email
 OR NEW.requested_by_account_user_id IS NOT OLD.requested_by_account_user_id
 OR NEW.created_at IS NOT OLD.created_at
 OR NEW.version<>OLD.version+1 OR NEW.updated_at<OLD.updated_at
 OR (OLD.native_credit_id IS NOT NULL AND NEW.native_credit_id IS NOT OLD.native_credit_id)
 OR (OLD.snapshot_json IS NOT NULL AND NEW.snapshot_json IS NOT OLD.snapshot_json)
 OR (OLD.snapshot_sha256 IS NOT NULL AND NEW.snapshot_sha256 IS NOT OLD.snapshot_sha256)
 OR (OLD.approval_json IS NOT NULL AND NEW.approval_json IS NOT OLD.approval_json)
 OR (OLD.approval_sha256 IS NOT NULL AND NEW.approval_sha256 IS NOT OLD.approval_sha256)
 OR (OLD.approved_by_email IS NOT NULL AND NEW.approved_by_email IS NOT OLD.approved_by_email)
 OR (OLD.approved_by_account_user_id IS NOT NULL AND NEW.approved_by_account_user_id IS NOT OLD.approved_by_account_user_id)
 OR (OLD.applied_result_json IS NOT NULL AND NEW.applied_result_json IS NOT OLD.applied_result_json)
 OR (OLD.applied_result_sha256 IS NOT NULL AND NEW.applied_result_sha256 IS NOT OLD.applied_result_sha256)
 OR NOT (NEW.phase=OLD.phase OR OLD.phase='request_retained' AND NEW.phase='draft_claimed' OR OLD.phase='draft_claimed' AND NEW.phase='review_approved' OR OLD.phase='review_approved' AND NEW.phase='applied')) AND NOT (EXISTS (SELECT 1 FROM account_deletions d WHERE d.clerk_deleted_at IS NOT NULL AND d.purged_at IS NULL AND julianday(d.purge_after)<=julianday('now') AND d.redaction_user_id GLOB 'clerk:user_deleted_*' AND d.redaction_email=d.redaction_user_id||'@deleted.invalid'
 AND (NEW.`account_user_id` IS NOT OLD.`account_user_id` OR NEW.`requested_by_email` IS NOT OLD.`requested_by_email` OR NEW.`requested_by_account_user_id` IS NOT OLD.`requested_by_account_user_id` OR NEW.`updated_by_email` IS NOT OLD.`updated_by_email` OR NEW.`updated_by_account_user_id` IS NOT OLD.`updated_by_account_user_id` OR NEW.`approved_by_email` IS NOT OLD.`approved_by_email` OR NEW.`approved_by_account_user_id` IS NOT OLD.`approved_by_account_user_id`)
 AND NEW.`id` IS OLD.`id`
 AND NEW.`organization_id` IS OLD.`organization_id`
 AND NEW.`company_id` IS OLD.`company_id`
 AND NEW.`website_id` IS OLD.`website_id`
 AND NEW.`mode` IS OLD.`mode`
 AND NEW.`refund_operation_id` IS OLD.`refund_operation_id`
 AND NEW.`order_id` IS OLD.`order_id`
 AND NEW.`source_refund_version` IS OLD.`source_refund_version`
 AND NEW.`request_review_json` IS OLD.`request_review_json`
 AND NEW.`request_review_sha256` IS OLD.`request_review_sha256`
 AND NEW.`source_json` IS OLD.`source_json`
 AND NEW.`source_sha256` IS OLD.`source_sha256`
 AND NEW.`request_json` IS OLD.`request_json`
 AND NEW.`request_sha256` IS OLD.`request_sha256`
 AND NEW.`version` IS OLD.`version`
 AND NEW.`phase` IS OLD.`phase`
 AND NEW.`native_credit_id` IS OLD.`native_credit_id`
 AND NEW.`snapshot_json` IS OLD.`snapshot_json`
 AND NEW.`snapshot_sha256` IS OLD.`snapshot_sha256`
 AND NEW.`approval_json` IS OLD.`approval_json`
 AND NEW.`approval_sha256` IS OLD.`approval_sha256`
 AND NEW.`applied_result_json` IS OLD.`applied_result_json`
 AND NEW.`applied_result_sha256` IS OLD.`applied_result_sha256`
 AND NEW.`lease_token` IS OLD.`lease_token`
 AND NEW.`lease_until` IS OLD.`lease_until`
 AND NEW.`created_at` IS OLD.`created_at`
 AND NEW.`updated_at` IS OLD.`updated_at`
 AND NEW.`account_user_id` IS CASE WHEN OLD.`account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`account_user_id`=d.email THEN d.redaction_email ELSE OLD.`account_user_id` END
 AND NEW.`requested_by_email` IS CASE WHEN OLD.`requested_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`requested_by_email`=d.email THEN d.redaction_email ELSE OLD.`requested_by_email` END
 AND NEW.`requested_by_account_user_id` IS CASE WHEN OLD.`requested_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`requested_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`requested_by_account_user_id` END
 AND NEW.`updated_by_email` IS CASE WHEN OLD.`updated_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_email`=d.email THEN d.redaction_email ELSE OLD.`updated_by_email` END
 AND NEW.`updated_by_account_user_id` IS CASE WHEN OLD.`updated_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`updated_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`updated_by_account_user_id` END
 AND NEW.`approved_by_email` IS CASE WHEN OLD.`approved_by_email`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`approved_by_email`=d.email THEN d.redaction_email ELSE OLD.`approved_by_email` END
 AND NEW.`approved_by_account_user_id` IS CASE WHEN OLD.`approved_by_account_user_id`=d.account_user_id THEN d.redaction_user_id WHEN OLD.`approved_by_account_user_id`=d.email THEN d.redaction_email ELSE OLD.`approved_by_account_user_id` END))
BEGIN SELECT RAISE(ABORT,'Credit request, review or native identity changed'); END;

CREATE INDEX shop_catalogue_featured_order ON shop_products(status,COALESCE(featured,0) DESC,id);
CREATE INDEX shop_catalogue_price_asc_order ON shop_products(status,price_minor ASC,COALESCE(featured,0) DESC,id);
CREATE INDEX shop_catalogue_price_desc_order ON shop_products(status,price_minor DESC,COALESCE(featured,0) DESC,id);
CREATE INDEX news_public_cursor_order ON news_articles(published_at DESC,slug);
CREATE INDEX comments_flare_cursor_order ON social_comments(flare_id,created_at,id);
CREATE INDEX comments_story_cursor_order ON social_comments(story_id,created_at,id);
CREATE INDEX creator_submissions_cursor_order ON creator_submissions(organization_id,channel_id,updated_at DESC,id DESC);
CREATE INDEX studio_caption_media_cursor_order ON official_channel_media(organization_id,channel_id,media_kind,created_at DESC,id DESC);
CREATE INDEX billing_orders_cursor_order ON billing_orders(created_at DESC,id);
CREATE INDEX billing_orders_account_cursor_order ON billing_orders(account_user_id,created_at DESC,id);
