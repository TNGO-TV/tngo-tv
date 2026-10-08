-- Additive candidate only. Central assigns its migration number before release.
-- Resume is private TNGo learner state, separate from monotonic completion/Odoo.
CREATE TABLE academy_lesson_resume (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  enrollment_id TEXT NOT NULL REFERENCES academy_enrollments(id) ON DELETE CASCADE,
  lesson_episode_id TEXT NOT NULL REFERENCES academy_lessons(episode_id) ON DELETE CASCADE,
  published_revision_id TEXT NOT NULL REFERENCES content_revisions(id) ON DELETE RESTRICT,
  media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  provider_asset_id TEXT NOT NULL,
  media_revision TEXT NOT NULL,
  position_ms INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT academy_lesson_resume_revision_check CHECK(length(media_revision) = 64 AND media_revision NOT GLOB '*[^0-9a-f]*'),
  CONSTRAINT academy_lesson_resume_position_check CHECK(typeof(position_ms) = 'integer' AND position_ms >= 0 AND position_ms <= 9007199254740991),
  CONSTRAINT academy_lesson_resume_version_check CHECK(typeof(version) = 'integer' AND version >= 1 AND version <= 9007199254740991)
);
--> statement-breakpoint
CREATE UNIQUE INDEX academy_lesson_resume_enrollment_media_unique
  ON academy_lesson_resume(enrollment_id, lesson_episode_id, media_revision);
--> statement-breakpoint
CREATE UNIQUE INDEX academy_lesson_resume_enrollment_identity_unique
  ON academy_lesson_resume(enrollment_id, lesson_episode_id, published_revision_id, media_asset_id, provider_asset_id);
--> statement-breakpoint
CREATE TRIGGER academy_lesson_resume_scope_insert BEFORE INSERT ON academy_lesson_resume
WHEN NOT EXISTS (
  SELECT 1 FROM academy_enrollments enrollment
  JOIN academy_lessons lesson ON lesson.course_id = enrollment.course_id
    AND lesson.organization_id = enrollment.organization_id AND lesson.lesson_type = 'video'
  JOIN content_revisions revision ON revision.id = NEW.published_revision_id
    AND revision.organization_id = enrollment.organization_id
    AND revision.subject_type = 'episode' AND revision.subject_id = lesson.episode_id
  JOIN media_assets asset ON asset.id = NEW.media_asset_id AND asset.organization_id = enrollment.organization_id
    AND asset.kind = 'video' AND asset.provider_asset_id = NEW.provider_asset_id
  WHERE enrollment.id = NEW.enrollment_id AND enrollment.organization_id = NEW.organization_id
    AND lesson.episode_id = NEW.lesson_episode_id AND lesson.video_asset_id = asset.id
)
BEGIN SELECT RAISE(ABORT, 'lesson resume requires same-tenant enrollment, lesson and media'); END;
--> statement-breakpoint
CREATE TRIGGER academy_lesson_resume_identity_guard BEFORE UPDATE ON academy_lesson_resume
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id
  OR NEW.enrollment_id IS NOT OLD.enrollment_id OR NEW.lesson_episode_id IS NOT OLD.lesson_episode_id
  OR NEW.published_revision_id IS NOT OLD.published_revision_id OR NEW.media_asset_id IS NOT OLD.media_asset_id
  OR NEW.provider_asset_id IS NOT OLD.provider_asset_id OR NEW.media_revision IS NOT OLD.media_revision
  OR NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'invalid lesson resume identity or version mutation'); END;
