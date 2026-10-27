import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLibrary, parsePublicCourse, coursePath } from '../src/academy-read.ts';
import { loadLesson, completeLesson } from '../src/learning.ts';
import { createTransport, allowedPath, isLessonFilePath } from '../src/transport.ts';
import { lessonBase, parseLessonContent } from '../src/lesson-tools.ts';
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const courseId = `course_${uuid(1)}`, lessonId = `lesson_${uuid(2)}`, enrollmentId = `enrol_${uuid(3)}`;
const summary = { id: courseId, slug: 'fundamentals', title: 'Published course', shortDescription: '', description: '', level: '', accessModel: 'free', priceMinor: 0, currency: 'USD', estimatedDurationMinutes: 1, lessonCount: 1, instructorName: null, academyChannelName: 'Firearms 101', academyChannelSlug: 'firearms-101', coverUrl: '/api/academy/covers/fundamentals', testCheckoutAvailable: false };
const lesson = { id: lessonId, title: 'Published lesson', description: '', lessonType: 'document', durationMs: 0, previewAvailable: true, isIntro: false, requiresSignIn: false, position: 0 };
const detail = () => ({ ...summary, outcomes: [], audience: '', prerequisites: '', essentials: '', recommendedTools: '', reviews: [], faq: [], modules: [{ id: `outline_${courseId}`, title: 'Course content', position: -1, lessons: [{ ...lesson }] }] });

test('D1 public course, default outline and owned library use the new server identities', () => {
  assert.equal(coursePath(courseId), `/api/academy/courses/${courseId}`);
  const course = parsePublicCourse({ course: detail() });
  assert.equal(course.modules[0].position, -1);
  assert.equal(course.modules[0].lessons[0].id, lessonId);
  assert.equal(course.cover, 'https://tngotv.com/api/academy/covers/fundamentals');
  const library = parseLibrary({ courses: [{ ...summary, enrollmentId, enrollmentStatus: 'active', progressPercent: 10 }] });
  assert.equal(library[0].enrollmentId, enrollmentId);
  const wrong = detail(); wrong.modules[0].id = `outline_course_${uuid(9)}`;
  assert.throws(() => parsePublicCourse({ course: wrong }), { code: 'INVALID_RESPONSE' });
  assert.throws(() => coursePath('odoo_9007199254740992'), { code: 'INVALID_RESPONSE' });
  assert.throws(() => coursePath('../course'), { code: 'INVALID_RESPONSE' });
  assert.equal(parsePublicCourse({ course: { ...detail(), coverUrl: '/api/academy/covers/other-course' } }).cover, null);
});

test('D1 lesson routes stay exact and resource files stay bound to the authorized lesson', () => {
  const base = lessonBase(courseId, lessonId), path = `${base}/file?resource=resource_${uuid(5)}`;
  assert.equal(isLessonFilePath(path), true);
  assert.equal(allowedPath(`${base}/content`), true);
  assert.equal(allowedPath(`${base}/content`, true, 'POST'), true);
  assert.equal(allowedPath(`${base}/file`, true, 'POST'), false);
  assert.equal(allowedPath(`/api/academy/courses/${courseId}/preview/${lessonId}`), true);
  assert.equal(isLessonFilePath(`${base}/file?resource=../private`), false);
  assert.equal(isLessonFilePath(`${base}/file?resource=0`), false);
  assert.throws(() => lessonBase(courseId, 'odoo_slide_1'), { code: 'INVALID_RESPONSE' });
  const content = { article: null, resources: [{ id: `resource_${uuid(5)}`, name: 'Course notes', href: path }], assessment: null, interactions: [] };
  assert.equal(parseLessonContent(content, courseId, lessonId).resources[0].id, `resource_${uuid(5)}`);
  assert.throws(() => parseLessonContent({ ...content, resources: [{ ...content.resources[0], href: path.replace(lessonId, `lesson_${uuid(6)}`) }] }, courseId, lessonId), { code: 'INVALID_RESPONSE' });
});

test('owned D1 document completion re-reads server progress; mismatched courses never become owned', async () => {
  const calls = []; let completed = false;
  const learner = () => ({ course: { ...detail(), modules: detail().modules.map(m => ({ ...m, lessons: m.lessons.map(l => ({ ...l, playback: null, progress: { status: completed ? 'completed' : 'not_started', percent: completed ? 100 : 0, version: 1 } })) })) }, enrollment: { id: enrollmentId, status: 'active', progressPercent: completed ? 100 : 0 } });
  const api = createTransport('https://tngotv.com', async () => 'local-session', async (url, options) => {
    calls.push({ path: url.pathname, options });
    if (options.method === 'POST') {
      completed = true;
      return Response.json({ progress: { status: 'completed', percent: 100, version: 1 }, enrollmentStatus: 'active', replayed: false });
    }
    return Response.json(learner());
  });
  const owned = await loadLesson(api, courseId, lessonId, new AbortController().signal);
  assert.equal(owned.lesson.available, true); assert.equal(owned.manifest, null);
  const result = await completeLesson(api, owned.course, lessonId, new AbortController().signal);
  assert.equal(result.modules[0].lessons[0].completed, true);
  assert.deepEqual(calls.map(c => c.options.method), ['GET', 'POST', 'GET']);
  assert.equal(calls[1].options.headers.Origin, undefined);
  await assert.rejects(loadLesson(api, `course_${uuid(8)}`, lessonId, new AbortController().signal), { code: 'INVALID_RESPONSE' });
});
