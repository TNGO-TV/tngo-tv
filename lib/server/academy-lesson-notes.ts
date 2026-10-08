import { getD1 } from "../../db";
import { academyEnrollmentAccessPredicate } from "./academy-access";
import { AcademyLearnerInputError, type AcademyLearnerPrincipal } from "./academy-learner";

export type AcademyLessonNote = { text: string; version: number; updatedAt: string | null };
type NoteRow = { text: string | null; version: number | null; updatedAt: string | null };

// Keep the native enrollment, instructor, publication and revision gate inside
// each statement, including writes: an earlier read cannot authorize a later save.
const accessibleLesson = `
  FROM academy_enrollments enrollment
  JOIN academy_courses course ON course.programme_id = enrollment.course_id
    AND course.organization_id = enrollment.organization_id
  JOIN programmes programme ON programme.id = course.programme_id
    AND programme.organization_id = course.organization_id
  JOIN channels academy_channel ON academy_channel.id = course.academy_channel_id
    AND academy_channel.organization_id = course.organization_id
  JOIN channels instructor ON instructor.id = course.instructor_channel_id
    AND instructor.organization_id = course.organization_id
  JOIN academy_instructor_profiles profile ON profile.channel_id = instructor.id
    AND profile.organization_id = instructor.organization_id
  JOIN academy_lessons lesson ON lesson.course_id = course.programme_id
    AND lesson.organization_id = course.organization_id
  JOIN academy_modules module ON module.id = lesson.module_id
    AND module.course_id = lesson.course_id AND module.organization_id = lesson.organization_id
  JOIN episodes episode ON episode.id = lesson.episode_id
    AND episode.organization_id = lesson.organization_id AND episode.programme_id = lesson.course_id
  JOIN content_revisions revision ON revision.id = episode.published_revision_id
    AND revision.organization_id = episode.organization_id
    AND revision.subject_type = 'episode' AND revision.subject_id = episode.id
    AND revision.status = 'approved'
  LEFT JOIN academy_lesson_notes note ON note.enrollment_id = enrollment.id
    AND note.organization_id = enrollment.organization_id AND note.lesson_episode_id = lesson.episode_id
  WHERE enrollment.organization_id = ? AND enrollment.course_id = ? AND lesson.episode_id = ?
    AND enrollment.account_user_id = ? AND enrollment.user_email = ?
    AND enrollment.status IN ('active', 'completed')
    AND course.status = 'published' AND course.published_at IS NOT NULL
    AND course.automatic_publish = 0 AND course.automatic_syndication = 0
    AND ${academyEnrollmentAccessPredicate}
    AND programme.status = 'published' AND programme.rights_confirmed = 1
    AND instructor.channel_type = 'instructor' AND instructor.verification_status = 'verified'
    AND instructor.publishing_status = 'active'
    AND profile.verification_status = 'verified' AND profile.status = 'active'
    AND module.status = 'published' AND lesson.status = 'published' AND episode.status = 'published'
`;

function scope(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string) {
  return [principal.organizationId, courseId, lessonId, principal.accountUserId, principal.actor];
}

export async function getAcademyLessonNote(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string): Promise<AcademyLessonNote> {
  const row = await getD1().prepare(`SELECT note.note_text AS text, note.version, note.updated_at AS updatedAt ${accessibleLesson}`)
    .bind(...scope(principal, courseId, lessonId)).first<NoteRow>();
  if (!row) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
  return { text: row.text ?? "", version: Number(row.version ?? 0), updatedAt: row.updatedAt };
}

export async function saveAcademyLessonNote(principal: AcademyLearnerPrincipal, courseId: string, lessonId: string, input: unknown): Promise<AcademyLessonNote> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AcademyLearnerInputError("ACADEMY_NOTE_INVALID", "Enter a lesson note and its saved version.");
  }
  if (Object.keys(input).some((key) => key !== "text" && key !== "expectedVersion")) {
    throw new AcademyLearnerInputError("ACADEMY_NOTE_FIELDS_INVALID", "Only note text and its saved version may be submitted.");
  }
  const { text, expectedVersion } = input as { text?: unknown; expectedVersion?: unknown };
  if (typeof text !== "string" || text.length > 10_000 || text.includes("\0")) {
    throw new AcademyLearnerInputError("ACADEMY_NOTE_TEXT_INVALID", "Lesson notes must be plain text of at most 10,000 characters.");
  }
  if (typeof expectedVersion !== "number" || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
    throw new AcademyLearnerInputError("ACADEMY_NOTE_VERSION_REQUIRED", "Reload your saved note before trying again.", 409);
  }
  const db = getD1();
  const updatedAt = new Date().toISOString();
  const bindings = scope(principal, courseId, lessonId);
  const result = expectedVersion === 0
    ? await db.prepare(`INSERT INTO academy_lesson_notes
        (id, organization_id, enrollment_id, lesson_episode_id, note_text, version, updated_at)
        SELECT ?, enrollment.organization_id, enrollment.id, lesson.episode_id, ?, 1, ? ${accessibleLesson}
        ON CONFLICT(enrollment_id, lesson_episode_id) DO NOTHING`)
      .bind(`academy_note_${crypto.randomUUID()}`, text, updatedAt, ...bindings).run()
    : await db.prepare(`UPDATE academy_lesson_notes SET note_text = ?, version = version + 1, updated_at = ?
        WHERE id IN (SELECT note.id ${accessibleLesson}) AND version = ?`)
      .bind(text, updatedAt, ...bindings, expectedVersion).run();
  if (result.meta.changes !== 1) {
    // Distinguish revoked access from another tab's edit without returning any
    // other account's note or replacing the caller's unsaved text.
    await getAcademyLessonNote(principal, courseId, lessonId);
    throw new AcademyLearnerInputError("ACADEMY_NOTE_CONFLICT", "Your note changed in another window. Reload the saved note before trying again.", 409);
  }
  return { text, version: expectedVersion + 1, updatedAt };
}
