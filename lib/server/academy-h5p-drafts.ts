import { getD1 } from '../../db';
import { studioScope } from './academy-d1-studio';
import { AcademyStudioInputError, type AcademyStudioPrincipal } from './academy-studio';
import { H5pR2ContentStorage } from './academy-h5p-content-storage';
import { H5pR2TemporaryStorage } from './academy-h5p-temporary-storage';

const formats: Record<string, string> = { slides: 'H5P.CoursePresentation', quiz: 'H5P.QuestionSet', video: 'H5P.InteractiveVideo' };
const denied = (): never => { throw new AcademyStudioInputError('ACADEMY_H5P_UNAVAILABLE', 'Lesson access required.', 404); };
type Draft = { id: string; organization_id: string; course_id: string; lesson_id: string; created_by: string; main_library: string; release_id: string | null };

/** A fresh private revision per editing session avoids overwriting another editor's work. */
export async function createH5pDraft(principal: AcademyStudioPrincipal, courseId: string, lessonId: string, releaseId: string) {
  if (!/^[a-f0-9]{64}$/.test(releaseId)) throw new AcademyStudioInputError('ACADEMY_H5P_RELEASE_INVALID', 'Lesson editor unavailable.', 503);
  const course = await studioScope(principal, courseId);
  if (course.status === 'archived') return denied();
  const lesson = await getD1().prepare("SELECT kind FROM lessons WHERE id=? AND course_id=? AND status<>'archived'").bind(lessonId, courseId).first<{ kind: string }>();
  const mainLibrary = lesson && formats[lesson.kind];
  if (!mainLibrary) return denied();
  const id = `draft_${crypto.randomUUID()}`;
  await getD1().prepare('INSERT INTO academy_h5p_drafts(id,organization_id,course_id,lesson_id,created_by,main_library,release_id) VALUES(?,?,?,?,?,?,?)')
    .bind(id, principal.organizationId, courseId, lessonId, principal.accountUserId, mainLibrary, releaseId).run();
  return { id, courseId, lessonId, mainLibrary, releaseId };
}

/** Re-check current membership/ownership before returning any authoring storage. */
export async function authorizeH5pDraft(principal: AcademyStudioPrincipal, revisionId: string, releaseId?: string) {
  if (!/^draft_[A-Za-z0-9_-]{1,100}$/.test(revisionId)) return denied();
  const draft = await getD1().prepare('SELECT * FROM academy_h5p_drafts WHERE id=? AND organization_id=? AND created_by=?')
    .bind(revisionId, principal.organizationId, principal.accountUserId).first<Draft>();
  if (!draft) return denied();
  const course = await studioScope(principal, draft.course_id);
  if (course.status === 'archived') return denied();
  const lesson = await getD1().prepare("SELECT kind FROM lessons WHERE id=? AND course_id=? AND status<>'archived'").bind(draft.lesson_id, draft.course_id).first<{ kind: string }>();
  if (!lesson || formats[lesson.kind] !== draft.main_library) return denied();
  if (releaseId !== undefined && (!/^[a-f0-9]{64}$/.test(releaseId) || draft.release_id !== releaseId)) {
    throw new AcademyStudioInputError('ACADEMY_H5P_RELEASE_CHANGED', 'Lesson editor version changed.', 409);
  }
  return draft;
}

export async function h5pDraftStorage(bucket: R2Bucket, principal: AcademyStudioPrincipal, revisionId: string) {
  const draft = await authorizeH5pDraft(principal, revisionId);
  return new H5pR2ContentStorage(bucket, { organizationId: draft.organization_id, courseId: draft.course_id,
    lessonId: draft.lesson_id, revisionId: draft.id, userId: principal.accountUserId, mainLibrary: draft.main_library });
}

export async function h5pDraftTemporaryStorage(bucket: R2Bucket, principal: AcademyStudioPrincipal, revisionId: string) {
  const draft = await authorizeH5pDraft(principal, revisionId);
  return new H5pR2TemporaryStorage(bucket, { organizationId: draft.organization_id, courseId: draft.course_id,
    lessonId: draft.lesson_id, revisionId: draft.id, userId: principal.accountUserId, mainLibrary: draft.main_library });
}
