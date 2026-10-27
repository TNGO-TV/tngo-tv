-- Academy is a platform, not a parent channel. Preserve all existing course
-- assignments; legacy record retirement awaits an owner-approved inventory.
-- Only new records are validated against the five approved channels here.
DROP TRIGGER IF EXISTS `academy_courses_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_courses_scope_insert`
BEFORE INSERT ON `academy_courses`
WHEN NOT EXISTS (
	SELECT 1
	FROM `programmes` programme
	JOIN `channels` academy_channel
		ON academy_channel.`id` = programme.`channel_id`
		AND academy_channel.`organization_id` = programme.`organization_id`
	WHERE programme.`id` = NEW.`programme_id`
		AND programme.`organization_id` = NEW.`organization_id`
		AND programme.`channel_id` = NEW.`academy_channel_id`
		AND academy_channel.`verification_status` = 'verified'
		AND academy_channel.`publishing_status` = 'active'
		AND academy_channel.`channel_type` = 'platform'
		AND academy_channel.`slug` IN ('firearms-101', 'skills-and-training', 'gunsmith', 'sport-shooting', 'advanced-skills')
)
OR (
	NEW.`instructor_channel_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1
		FROM `academy_instructor_profiles` profile
		JOIN `channels` instructor ON instructor.`id` = profile.`channel_id`
		JOIN `channel_studio_workspaces` workspace
			ON workspace.`channel_id` = instructor.`id`
			AND workspace.`organization_id` = instructor.`organization_id`
			AND workspace.`status` = 'active'
		WHERE profile.`channel_id` = NEW.`instructor_channel_id`
			AND profile.`organization_id` = NEW.`organization_id`
			AND profile.`verification_status` = 'verified'
			AND profile.`status` = 'active'
			AND instructor.`organization_id` = NEW.`organization_id`
			AND instructor.`channel_type` = 'instructor'
			AND instructor.`verification_status` = 'verified'
			AND instructor.`publishing_status` = 'active'
	)
)
OR (
	NEW.`cover_asset_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM `media_assets` asset
		WHERE asset.`id` = NEW.`cover_asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
	)
)
OR (
	NEW.`trailer_asset_id` IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM `media_assets` asset
		WHERE asset.`id` = NEW.`trailer_asset_id`
			AND asset.`organization_id` = NEW.`organization_id`
	)
)
OR (
	NOT EXISTS (
		SELECT 1 FROM `organization_memberships` owner
		WHERE owner.`organization_id` = NEW.`organization_id`
			AND owner.`user_email` = NEW.`created_by`
			AND owner.`status` = 'active'
			AND owner.`role` IN ('owner', 'platform_owner')
	)
	AND (
		NEW.`instructor_channel_id` IS NULL
		OR NOT EXISTS (
			SELECT 1 FROM `channel_memberships` member
			WHERE member.`organization_id` = NEW.`organization_id`
				AND member.`channel_id` = NEW.`instructor_channel_id`
				AND member.`user_email` = NEW.`created_by`
				AND member.`status` = 'active'
				AND member.`role` IN ('brand_admin', 'brand_editor')
		)
	)
)
OR NEW.`status` <> 'draft'
OR NEW.`automatic_publish` <> 0
OR NEW.`automatic_syndication` <> 0
BEGIN SELECT RAISE(ABORT, 'academy course tenant, hierarchy, instructor, asset, creator, or private-draft scope mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `academy_marketing_scope_insert`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `academy_marketing_scope_insert`
BEFORE INSERT ON `academy_marketing_opportunities`
WHEN NOT EXISTS (
	SELECT 1 FROM `organization_memberships` owner
	WHERE owner.`organization_id` = NEW.`organization_id`
		AND owner.`user_email` = NEW.`created_by`
		AND owner.`status` = 'active'
		AND owner.`role` IN ('owner', 'platform_owner')
)
OR NEW.`updated_by` <> NEW.`created_by`
OR NEW.`status` <> 'draft'
OR NEW.`automatic_activation` <> 0
OR NOT EXISTS (
	SELECT 1 FROM `channels` scope_channel
	WHERE scope_channel.`id` = NEW.`academy_channel_id`
		AND scope_channel.`organization_id` = NEW.`organization_id`
)
OR NEW.`scope_type` = 'academy'
OR (
 NEW.`scope_type` = 'subchannel'
 AND NOT EXISTS (
  SELECT 1 FROM `channels` channel
  WHERE channel.`id` = NEW.`academy_channel_id`
   AND channel.`organization_id` = NEW.`organization_id`
   AND channel.`channel_type` = 'platform'
   AND channel.`verification_status` = 'verified'
   AND channel.`publishing_status` = 'active'
   AND channel.`slug` IN ('firearms-101', 'skills-and-training', 'gunsmith', 'sport-shooting', 'advanced-skills')
 )
)
OR (
	NEW.`scope_type` IN ('course', 'module', 'lesson')
	AND NOT EXISTS (
		SELECT 1
		FROM `academy_courses` course
		LEFT JOIN `academy_modules` module
			ON module.`id` = NEW.`module_id`
			AND module.`course_id` = course.`programme_id`
			AND module.`organization_id` = course.`organization_id`
		LEFT JOIN `academy_lessons` lesson
			ON lesson.`episode_id` = NEW.`lesson_episode_id`
			AND lesson.`module_id` = module.`id`
			AND lesson.`course_id` = course.`programme_id`
			AND lesson.`organization_id` = course.`organization_id`
		WHERE course.`programme_id` = NEW.`course_id`
			AND course.`organization_id` = NEW.`organization_id`
			AND course.`academy_channel_id` = NEW.`academy_channel_id`
			AND (NEW.`scope_type` = 'course'
				OR (NEW.`scope_type` = 'module' AND module.`id` IS NOT NULL)
				OR (NEW.`scope_type` = 'lesson' AND lesson.`episode_id` IS NOT NULL))
	)
)
BEGIN SELECT RAISE(ABORT, 'academy marketing opportunity requires owner-controlled same-tenant Academy scope'); END;
--> statement-breakpoint
-- Add selectable channels without renaming, moving, or retiring any existing record.
INSERT OR IGNORE INTO channels
 (id, organization_id, slug, name, description, channel_type, verification_status, publishing_status, version, created_at, updated_at)
SELECT channel.id, organization.id, channel.slug, channel.name, '', 'platform', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM organizations organization
JOIN (
 SELECT 'channel_firearms_101' AS id, 'firearms-101' AS slug, 'Firearms 101' AS name
 UNION ALL SELECT 'channel_academy_skills_and_training', 'skills-and-training', 'Skills and Training'
 UNION ALL SELECT 'channel_academy_gunsmith', 'gunsmith', 'Gunsmith'
 UNION ALL SELECT 'channel_academy_sport_shooting', 'sport-shooting', 'Sport Shooting'
 UNION ALL SELECT 'channel_academy_advanced_skills', 'advanced-skills', 'Advanced Skills'
) channel
WHERE organization.id = 'org_tngo';
