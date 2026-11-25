-- Proposed additive migration. Central assigns the migration number and applies it
-- before releasing the learner notes route. Never copies notes to Odoo or audit logs.
CREATE TABLE academy_lesson_notes (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  enrollment_id TEXT NOT NULL REFERENCES academy_enrollments(id) ON DELETE CASCADE,
  lesson_episode_id TEXT NOT NULL REFERENCES academy_lessons(episode_id) ON DELETE CASCADE,
  note_text TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT academy_lesson_notes_text_check CHECK(length(note_text) <= 10000 AND instr(note_text, char(0)) = 0),
  CONSTRAINT academy_lesson_notes_version_check CHECK(version >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX academy_lesson_notes_enrollment_lesson_unique
  ON academy_lesson_notes(enrollment_id, lesson_episode_id);
--> statement-breakpoint
CREATE TRIGGER academy_lesson_notes_scope_insert
BEFORE INSERT ON academy_lesson_notes
WHEN NOT EXISTS (
  SELECT 1 FROM academy_enrollments enrollment
  JOIN academy_lessons lesson ON lesson.course_id = enrollment.course_id
    AND lesson.organization_id = enrollment.organization_id
  WHERE enrollment.id = NEW.enrollment_id AND enrollment.organization_id = NEW.organization_id
    AND lesson.episode_id = NEW.lesson_episode_id
)
BEGIN SELECT RAISE(ABORT, 'lesson notes require a same-tenant enrollment and course lesson'); END;
--> statement-breakpoint
CREATE TRIGGER academy_lesson_notes_identity_guard
BEFORE UPDATE ON academy_lesson_notes
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id
  OR NEW.enrollment_id IS NOT OLD.enrollment_id OR NEW.lesson_episode_id IS NOT OLD.lesson_episode_id
  OR NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'invalid lesson note identity or version mutation'); END;
