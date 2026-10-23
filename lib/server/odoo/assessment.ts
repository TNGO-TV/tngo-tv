import { odooTestCopy, assertOdooTestCopyDb } from '../odoo-test-copy';
import { getAcademyOdooConfig } from './config';
import { AcademyLearnerInputError } from '../academy-learner';
import { isQuizDefinition, type QuizDefinition, type QuizResult } from '../../domain/academy-assessment';
const moduleName = 'tngo_academy_assessment';
function unavailable(): never { throw new AcademyLearnerInputError('ACADEMY_ASSESSMENT_UNAVAILABLE', 'Native assessment is unavailable.', 503); }
export async function assessmentAvailable() {
  if (getAcademyOdooConfig().target !== 'test') return false;
  const modules = await odooTestCopy<Array<{ id: number }>>('ir.module.module', 'search_read', { domain: [['name', '=', moduleName], ['state', '=', 'installed']], fields: ['id'], limit: 1 });
  return modules.length === 1;
}
async function native(method: string, slideId: number, args: Record<string, unknown>) {
  if (!Number.isSafeInteger(slideId) || slideId <= 0 || !await assessmentAvailable()) unavailable();
  await assertOdooTestCopyDb();
  try { return await odooTestCopy<unknown>('slide.slide', method, { ids: [slideId], ...args }); }
  catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = /QUIZ_(ATTEMPTS_EXHAUSTED|REVISION_CHANGED|KEY_CONFLICT|ANSWERS_INVALID|POINT_INVALID|DEFINITION_INVALID|NATIVE_LEARNER_IDENTITY_REQUIRED)/.exec(message)?.[0];
    if (known) throw new AcademyLearnerInputError(known, known === 'QUIZ_ATTEMPTS_EXHAUSTED' ? 'Attempt limit reached.' : known === 'QUIZ_REVISION_CHANGED' ? 'Assessment changed. Reload the lesson.' : known === 'QUIZ_NATIVE_LEARNER_IDENTITY_REQUIRED' ? 'Native learner identity is unavailable.' : 'Assessment could not be accepted.', 409);
    unavailable();
  } // Never fall back to unsafe remote read/modify/write or expose provider internals.
}
export async function nativeQuiz(slideId: number, partnerId: number | null, instructor = false): Promise<QuizDefinition> {
  const result = await native('tngo_quiz_read', slideId, { partner_id: partnerId, instructor });
  if (!isQuizDefinition(result)) unavailable();
  return result;
}
export async function nativeQuizSubmit(slideId: number, partnerId: number | null, input: unknown): Promise<QuizResult> {
  if (!input || typeof input !== 'object') throw new AcademyLearnerInputError('ACADEMY_QUIZ_INVALID', 'Invalid assessment.', 400);
  const { answers, revision, requestKey } = input as Record<string, unknown>;
  if (!Array.isArray(answers) || answers.length > 100 || typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision) || (partnerId !== null && (typeof requestKey !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestKey)))) throw new AcademyLearnerInputError('ACADEMY_QUIZ_INVALID', 'Invalid assessment.', 400);
  const result = await native(partnerId === null ? 'tngo_quiz_preview' : 'tngo_quiz_submit', slideId, { answers, revision, ...(partnerId !== null ? { partner_id: partnerId, request_key: requestKey } : {}) }) as QuizResult;
  if (!result || typeof result.passed !== 'boolean' || typeof result.completed !== 'boolean' || typeof result.canRetry !== 'boolean' || !Number.isFinite(result.score) || result.score < 0 || result.score > 100 || !Number.isInteger(result.attempts) || result.attempts < 0 || !Number.isFinite(result.passMark) || result.passMark <= 0 || result.passMark > 100 || !Number.isInteger(result.pointsAwarded)) unavailable();
  return result;
}
export async function nativeQuizSave(slideId: number, actor: string, definition: unknown) {
  if (!isQuizDefinition(definition)) throw new AcademyLearnerInputError('ACADEMY_QUIZ_INVALID', 'Invalid assessment.', 400);
  return native('tngo_quiz_save', slideId, { instructor_email: actor, definition });
}
