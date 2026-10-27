// Synthetic contract responses only: these tests are not real native/learner acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import { createTransport, allowedPath, readLessonFile } from "../src/transport.ts";
import { loadLesson, completeLesson } from "../src/learning.ts";
import { lessonBase, parseLessonContent, resourceHref, fetchLessonContent, fetchLessonFile, parseNotes, saveAnnotation, parseCues, parseForum, postQuestion, answerComplete, quizSubmission, submitAssessment, parseQuizResult } from "../src/lesson-tools.ts";
const origin = "https://tngo.tv", base = lessonBase("course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102");
const signal = () => new AbortController().signal;
const key = "53c7dc24-9f1b-4ce5-8a4a-8b59ae36d163";
const note = { id: key, kind: "note", timestampMs: 12500, body: "Private note", version: 0 };
const apiWith = (send, token = async () => "unit-token") => createTransport(origin, token, send);
const course = (type) => ({ course: { id: "course_00000000-0000-4000-8000-000000000001", title: "Course", modules: [{ id: "module_1", title: "Section", lessons: [{ id: "lesson_00000000-0000-4000-8000-000000000102", title: "Lesson", lessonType: type, playback: null, progress: { status: "not_started" } }] }] }, enrollment: { id: "enrollment_1", status: "active", progressPercent: 0 } });
const definition = () => ({ version: 1, revision: "a".repeat(64), policy: { passMark: 75, maxAttempts: 3 }, questions: [{ id: 1, title: "Question", kind: "single", points: 1, answers: [{ id: 1, title: "First" }, { id: 2, title: "Second" }] }] });
const content = (overrides = {}) => ({ article: null, resources: [], assessment: null, interactions: [], ...overrides });
const outcome = { passed: false, completed: false, canRetry: true, score: 0, passMark: 75, attempts: 1, points: 0, totalPoints: 1, pointsAwarded: 0 };

test("every supported non-video type revalidates membership without requesting streaming", async () => {
  for (const type of ["article", "document", "slides", "infographic", "quiz", "file", "download"]) {
    const calls = [], api = apiWith(async (url) => { calls.push(url.pathname); return Response.json(course(type)); });
    const data = await loadLesson(api, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102", signal());
    assert.equal(data.lesson.available, true); assert.equal(data.manifest, null);
    assert.deepEqual(calls, ["/api/academy/learner/courses/course_00000000-0000-4000-8000-000000000001"]);
  }
  await assert.rejects(loadLesson(apiWith(async () => Response.json(course("unknown"))), "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102", signal()), { code: "NOT_FOUND" });
});
test("article completion uses server readback; quiz completion cannot use generic progress", async () => {
  const calls = [], api = apiWith(async (url, options) => { calls.push(options.method); return Response.json(url.pathname.endsWith("/progress") ? { progress: { status: "completed", percent: 100, version: 1 }, enrollmentStatus: "active" } : course("article")); });
  const data = await loadLesson(api, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102", signal());
  const confirmed = await completeLesson(api, data.course, "lesson_00000000-0000-4000-8000-000000000102", signal());
  assert.equal(confirmed.enrollment.percent, 0); assert.equal(confirmed.modules[0].lessons[0].completed, false);
  assert.deepEqual(calls, ["GET", "POST", "GET"]);
});
test("tool route allowlist rejects cross-origin, other verbs and arbitrary file queries", () => {
  for (const tool of ["content", "notes", "forum"]) { assert.equal(allowedPath(`${base}/${tool}`, true), true); assert.equal(allowedPath(`${base}/${tool}`, true, "PUT"), false); }
  assert.equal(allowedPath(`${base}/captions`), true); assert.equal(allowedPath(`${base}/captions`, true), false);
  for (const path of [`${base}/file?resource=0`, `${base}/file?url=https://other.invalid`, `${base}/file?resource=1&token=x`, `${base}/file#x`, `${base}/../file`, `https://other.invalid${base}/file`]) assert.equal(allowedPath(path), false);
  assert.equal(allowedPath(`${base}/file?resource=12`), true); assert.equal(allowedPath(`${base}/file`, true), false);
});
test("content preserves real article/chapters and scopes protected resources to this lesson", async () => {
  const response = content({ article: "Article body", resources: [{ id: 1, name: "Document", href: `${base}/file?resource=1` }, { id: 2, name: "Source", href: "https://publisher.invalid/resource" }], interactions: [{ id: "chapter-1", kind: "chapter", startMs: 12500, payload: { title: "Chapter" } }, { kind: "hotspot" }] });
  const result = await fetchLessonContent(apiWith(async (_, options) => { assert.equal(options.headers.Authorization, "Bearer unit-token"); return Response.json(response); }), "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102", signal());
  assert.equal(result.article, response.article); assert.deepEqual(result.chapters, [{ id: "chapter-1", title: "Chapter", seconds: 12.5 }]);
  assert.equal(result.resources[0].file, true); assert.equal(result.resources[1].file, false);
  for (const href of ["javascript:alert(1)", "http://publisher.invalid/file", "//publisher.invalid/file", "https://user:pass@publisher.invalid/file", `${origin}/other`, base.replace("000000000102", "000000000103") + "/file?resource=1"]) assert.throws(() => resourceHref(href, base));
  assert.throws(() => lessonBase("course_00000000-0000-4000-8000-000000000001/..", "lesson_00000000-0000-4000-8000-000000000102"));
});
test("protected files use Bearer without browser identity and never forward it to resource hosts", async () => {
  let calls = 0;
  const api = apiWith(async (url, options) => {
    calls++; assert.equal(url.origin, origin); assert.equal(url.pathname, `${base}/file`);
    assert.equal(options.headers.Authorization, "Bearer unit-token"); assert.equal(options.redirect, "error"); assert.equal(options.credentials, "omit"); assert.equal(options.headers.Origin, undefined);
    return new Response("%PDF-1.7\n", { headers: { "content-type": "application/pdf" } });
  });
  const file = await fetchLessonFile(api, `${base}/file?resource=1`, signal()); assert.equal(file.mime, "application/pdf");
  await assert.rejects(fetchLessonFile(api, "https://publisher.invalid/file", signal()), { code: "FORBIDDEN" }); assert.equal(calls, 1);
  await assert.rejects(fetchLessonFile(apiWith(async () => { throw Error("must not fetch"); }, async () => null), `${base}/file`, signal()), { code: "AUTH_REQUIRED" });
  await assert.rejects(api.request(`${base}/file`, (data) => data, { response: "file", auth: "optional" }), { code: "FORBIDDEN" });
});
test("file responses reject HTML, false MIME signatures, declared and streamed oversize", async () => {
  for (const [mime, body] of [["text/html", "<html>"], ["application/pdf", "not-pdf"], ["image/png", "not-png"], ["image/jpeg", "not-jpeg"], ["application/octet-stream", ""]])
    await assert.rejects(readLessonFile(new Response(body, { headers: { "content-type": mime } })), { code: "INVALID_RESPONSE" });
  await assert.rejects(readLessonFile(new Response("%PDF-", { headers: { "content-type": "application/pdf", "content-length": "24000001" } })), { code: "INVALID_RESPONSE" });
  let cancelled = false;
  const stream = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(12_000_001)); }, cancel() { cancelled = true; } });
  await assert.rejects(readLessonFile(new Response(stream, { headers: { "content-type": "application/octet-stream" } })), { code: "INVALID_RESPONSE" }); assert.equal(cancelled, true);
});
test("account changes discard late private bytes and protected resource errors are not retried", async () => {
  let release, calls = 0;
  const api = apiWith(async () => { calls++; return new Promise((resolve) => { release = resolve; }); });
  const pending = fetchLessonFile(api, `${base}/file`, signal()); await new Promise(setImmediate); api.clear();
  release(new Response("%PDF-1.7", { headers: { "content-type": "application/pdf" } }));
  await assert.rejects(pending, { code: "CANCELLED" }); assert.equal(calls, 1);
  let denied = 0;
  await assert.rejects(fetchLessonFile(apiWith(async () => { denied++; return Response.json({ secret: "not surfaced" }, { status: 403 }); }), `${base}/file`, signal()), { code: "FORBIDDEN" });
  assert.equal(denied, 1);
});
test("notes preserve server versions, require confirmed response and do not retry conflicts", async () => {
  let calls = 0;
  const api = apiWith(async (_, options) => { calls++; assert.deepEqual(JSON.parse(options.body), note); assert.equal(options.headers["Idempotency-Key"], key); return Response.json({ notes: [{ ...note, version: 1 }] }); });
  assert.equal((await saveAnnotation(api, base, note, signal()))[0].version, 1); assert.equal(calls, 1);
  let denied = 0;
  await assert.rejects(saveAnnotation(apiWith(async () => { denied++; return Response.json({}, { status: 409 }); }), base, { ...note, version: 1 }, signal()), { code: "CONFLICT" }); assert.equal(denied, 1);
  for (const invalid of [{ ...note, version: -1 }, { ...note, timestampMs: NaN }, { ...note, id: "not-uuid" }]) assert.throws(() => saveAnnotation(api, base, invalid, signal()));
  assert.throws(() => parseNotes({ notes: [{ ...note, version: "1" }] }));
});
test("captions preserve fractional timings and forum uses only server moderation state", async () => {
  assert.deepEqual(parseCues({ cues: [{ start: 1.5, end: 3.75, text: "Spoken words" }] }), [{ start: 1.5, end: 3.75, text: "Spoken words" }]);
  assert.throws(() => parseCues({ cues: [{ start: 3, end: 2, text: "Invalid" }] }));
  assert.deepEqual(parseForum({ available: false, posts: [] }), { available: false, submitted: false, posts: [] });
  const api = apiWith(async (_, options) => { assert.deepEqual(JSON.parse(options.body), { question: "Question", timestampMs: 12000 }); return Response.json({ available: true, submitted: true, posts: [] }); });
  const result = await postQuestion(api, base, " Question ", 12000, key, signal());
  assert.equal(result.submitted, true); assert.deepEqual(result.posts, []); // A pending question is not invented as a published post.
});
test("assessment parsing scopes image/video endpoints and strips answer keys", () => {
  const value = definition(); value.questions[0].correct = [1];
  const parsed = parseLessonContent(content({ assessment: value }), "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102").assessment;
  assert.equal(parsed.questions[0].correct, undefined);
  for (const changes of [{ imageUrl: "/api/academy/learner/courses/course_00000000-0000-4000-8000-000000000002/lessons/lesson_00000000-0000-4000-8000-000000000101/file" }, { videoEndpoint: "/api/academy/learner/courses/course_00000000-0000-4000-8000-000000000002/lessons/lesson_00000000-0000-4000-8000-000000000101/playback" }]) {
    const bad = definition(); Object.assign(bad.questions[0], changes); assert.throws(() => parseLessonContent(content({ assessment: bad }), "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102"));
  }
});
test("all six assessment inputs validate completeness without grading", () => {
  const q = definition().questions[0];
  for (const kind of ["single", "true_false", "checkpoint"]) { assert.equal(answerComplete({ ...q, kind }, { questionId: 1, answerIds: [2] }), true); assert.equal(answerComplete({ ...q, kind }, { questionId: 1, answerIds: [1, 2] }), false); }
  assert.equal(answerComplete({ ...q, kind: "multiple" }, { questionId: 1, answerIds: [1, 2] }), true);
  assert.equal(answerComplete({ ...q, kind: "multiple" }, { questionId: 1, answerIds: [1, 1] }), false);
  assert.equal(answerComplete({ ...q, kind: "ordering" }, { questionId: 1, answerIds: [2, 1] }), true);
  assert.equal(answerComplete({ ...q, kind: "ordering" }, { questionId: 1, answerIds: [2] }), false);
  assert.equal(answerComplete({ ...q, kind: "tap_image" }, { questionId: 1, point: { x: .25, y: .8 } }), true);
  assert.equal(answerComplete({ ...q, kind: "tap_image" }, { questionId: 1, point: { x: NaN, y: 1.1 } }), false);
});
test("uncertain quiz submission retries the identical versioned body, never local grading", async () => {
  const assessment = parseLessonContent(content({ assessment: definition() }), "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000102").assessment;
  const answers = { 1: { questionId: 1, answerIds: [1] } }, submission = quizSubmission(assessment, answers, key);
  answers[1].answerIds[0] = 2;
  const bodies = [], api = apiWith(async (_, options) => { bodies.push(JSON.parse(options.body)); if (bodies.length === 1) throw Error("unknown outcome"); return Response.json(outcome); });
  await assert.rejects(submitAssessment(api, base, submission, signal()), { code: "UNAVAILABLE" }); assert.equal(bodies.length, 1);
  const result = await submitAssessment(api, base, submission, signal());
  assert.deepEqual(bodies[0], { revision: "a".repeat(64), requestKey: key, answers: [{ questionId: 1, answerIds: [1] }] }); assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(result.passed, false); assert.equal(result.completed, false);
  assert.throws(() => quizSubmission(assessment, {}, key)); assert.throws(() => parseQuizResult({ ...outcome, passed: "true" }));
});
