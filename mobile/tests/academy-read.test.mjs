// Isolated contract responses; never exported to the app or used as device acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import { createTransport, allowedPath } from "../src/transport.ts";
import { coursePath, parseLibrary, parsePublicCourse, loadPublicCourse, nextOwnedLesson, loadPreview, loadPreviewContent, coursePrice } from "../src/academy-read.ts";
import { previewBase, lessonBase, fetchLessonFile, parseLessonContent, submitAssessment } from "../src/lesson-tools.ts";
const signal = () => new AbortController().signal;
const apiWith = (send, bearer = null) => createTransport("https://tngo.tv", async () => bearer, send);
const summary = () => ({ id: "course_00000000-0000-4000-8000-000000000001", slug: "course", title: "Course", shortDescription: "", description: "", level: "", accessModel: "paid", priceMinor: 12500, currency: "ZAR", estimatedDurationMinutes: null, lessonCount: 2, instructorName: null, academyChannelName: "Firearms 101", academyChannelSlug: "firearms-101", coverUrl: "/api/academy/covers/course", testCheckoutAvailable: true });
const lesson = (id, position, extra = {}) => ({ id: `lesson_00000000-0000-4000-8000-${String(100 + id).padStart(12, '0')}`, title: `Lesson ${id}`, lessonType: "video", durationMs: null, previewAvailable: true, isIntro: true, requiresSignIn: false, position, ...extra });
const detail = () => ({ course: { ...summary(), outcomes: [], audience: "", prerequisites: "", essentials: "", recommendedTools: "", hasTrailer: false, reviews: [], faq: [], modules: [{ id: "section_00000000-0000-4000-8000-000000000050", title: "Section", position: 0, lessons: [lesson(2, 2), lesson(1, 1)] }] } });
const membership = () => ({ ...summary(), enrollmentId: "enrol_00000000-0000-4000-8000-000000000009", enrollmentStatus: "active", progressPercent: 25, enrolledAt: "2026-10-24 00:00:00" });
const base = previewBase("course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101");
const content = (extra = {}) => ({ article: null, resources: [], assessment: null, interactions: [], ...extra });

test("library and public-detail covers preserve the actual course endpoint", async () => {
  const expected = "https://tngo.tv/api/academy/covers/course";
  assert.equal(parseLibrary({ courses: [membership()] })[0].cover, expected);
  const calls = [], api = apiWith(async (url) => { calls.push(url.pathname); return Response.json(detail()); });
  assert.equal((await loadPublicCourse(api, "course_00000000-0000-4000-8000-000000000001", signal())).cover, expected);
  assert.deepEqual(calls, ["/api/academy/courses/course_00000000-0000-4000-8000-000000000001"]);
  for (const coverUrl of [null, "", "/api/academy/covers/other-course", "/api/academy/covers/course?email=x", "https://other.invalid/cover"]) {
    const payload = detail(); payload.course.coverUrl = coverUrl;
    assert.equal(parsePublicCourse(payload).cover, null); // No invented slug or alternate-course fallback.
  }
});

test("library collection requires authentication and never takes client identity selectors", async () => {
  let calls = 0;
  const unauthenticated = apiWith(async () => { calls++; return Response.json({ courses: [] }); });
  await assert.rejects(unauthenticated.request("/api/academy/learner/courses", parseLibrary), { code: "AUTH_REQUIRED" });
  assert.equal(calls, 0);
  const api = apiWith(async (_, options) => { calls++; assert.equal(options.headers.Authorization, "Bearer contract-token"); assert.equal(options.headers.Origin, undefined); return Response.json({ courses: [membership()] }); }, "contract-token");
  assert.equal((await api.request("/api/academy/learner/courses", parseLibrary))[0].percent, 25);
  for (const path of ["/api/academy/learner/courses?email=x", "/api/academy/learner/courses?partnerId=1"]) await assert.rejects(api.request(path, parseLibrary), { code: "FORBIDDEN" });
  assert.equal(calls, 1); assert.equal(allowedPath("/api/academy/learner/courses", true), false);
});
test("library accepts bounded empty collections but rejects pending purchases and invalid progress", async () => {
  assert.deepEqual(parseLibrary({ courses: [] }), []);
  for (const change of [{ enrollmentStatus: "pending" }, { enrollmentId: "order_1" }, { progressPercent: 101 }, { progressPercent: NaN }]) assert.throws(() => parseLibrary({ courses: [{ ...membership(), ...change }] }));
  assert.throws(() => parseLibrary({ courses: [membership(), membership()] }));
  await assert.rejects(apiWith(async () => Response.json({}, { status: 503 }), "contract-token").request("/api/academy/learner/courses", parseLibrary), { code: "UNAVAILABLE" });
  assert.equal(parseLibrary({ courses: [membership()] }).total, undefined);
});
test("public detail exposes only metadata and validates course identity and lesson ordering", async () => {
  const payload = detail(); payload.course.rawMuxId = "private"; payload.course.modules[0].lessons[0].answerKey = [1];
  const parsed = parsePublicCourse(payload);
  assert.equal(parsed.rawMuxId, undefined); assert.equal(parsed.modules[0].lessons[1].answerKey, undefined);
  assert.deepEqual(parsed.modules[0].lessons.map((l) => l.id), ["lesson_00000000-0000-4000-8000-000000000101", "lesson_00000000-0000-4000-8000-000000000102"]);
  assert.equal(parsed.cover, "https://tngo.tv/api/academy/covers/course");
  for (const id of ["course", "course_0", "course_00000000-0000-4000-8000-000000000001/..", "course_00000000-0000-4000-8000-000000000001?email=x"]) assert.throws(() => coursePath(id));
  await assert.rejects(loadPublicCourse(apiWith(async () => Response.json(detail())), "course_00000000-0000-4000-8000-000000000002", signal()), { code: "INVALID_RESPONSE" });
  await assert.rejects(loadPublicCourse(apiWith(async () => Response.json({}, { status: 404 })), "course_00000000-0000-4000-8000-000000000001", signal()), { code: "NOT_FOUND" });
  assert.equal(coursePrice({ ...parsed, accessModel: "free" }), "Free");
  assert.equal(coursePrice({ ...parsed, currency: null }), null);
  assert.match(coursePrice(parsed), /125/); // Display projection, never an order/enrollment.
});
test("Continue revalidates individual enrollment and chooses the first available unfinished lesson", async () => {
  const calls = [];
  const api = apiWith(async (url) => { calls.push(url.pathname); return Response.json({ course: { id: "course_00000000-0000-4000-8000-000000000001", title: "Course", modules: [{ id: "section_00000000-0000-4000-8000-000000000050", title: "Section", lessons: [
    { id: "lesson_00000000-0000-4000-8000-000000000101", title: "Lesson 1", lessonType: "article", progress: { status: "completed" } },
    { id: "lesson_00000000-0000-4000-8000-000000000102", title: "Lesson 2", lessonType: "quiz", progress: { status: "not_started" } }
  ] }] }, enrollment: { id: "enrol_00000000-0000-4000-8000-000000000009", status: "active", progressPercent: 50 } }); }, "contract-token");
  assert.equal(await nextOwnedLesson(api, "course_00000000-0000-4000-8000-000000000001", signal()), "lesson_00000000-0000-4000-8000-000000000102");
  assert.deepEqual(calls, ["/api/academy/learner/courses/course_00000000-0000-4000-8000-000000000001"]);
  await assert.rejects(nextOwnedLesson(apiWith(async () => Response.json({}, { status: 403 }), "contract-token"), "course_00000000-0000-4000-8000-000000000001", signal()), { code: "FORBIDDEN" });
});
test("preview flags never replace endpoint authorization or signed Mux validation", async () => {
  const calls = [], payload = detail(); payload.course.modules[0].lessons[1].previewAvailable = false;
  const deniedMetadata = apiWith(async (url) => { calls.push(url.pathname); return Response.json(payload); });
  await assert.rejects(loadPreview(deniedMetadata, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101", signal()), { code: "NOT_FOUND" }); assert.equal(calls.length, 1);
  for (const status of [401, 403]) {
    const api = apiWith(async (url) => url.pathname.endsWith("/course_00000000-0000-4000-8000-000000000001") ? Response.json(detail()) : Response.json({}, { status }));
    await assert.rejects(loadPreview(api, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101", signal()), { code: status === 401 ? "AUTH_REQUIRED" : "FORBIDDEN" });
  }
  for (const manifestUrl of ["https://stream.mux.com/id.m3u8", "https://other.invalid/id.m3u8?token=value"]) {
    const api = apiWith(async (url) => Response.json(url.pathname.endsWith("/course_00000000-0000-4000-8000-000000000001") ? detail() : { manifestUrl }));
    await assert.rejects(loadPreview(api, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101", signal()), { code: "INVALID_RESPONSE" });
  }
  const api = apiWith(async (url, options) => { assert.equal(options.headers.Authorization, undefined); return Response.json(url.pathname.endsWith("/course_00000000-0000-4000-8000-000000000001") ? detail() : { manifestUrl: "https://stream.mux.com/id.m3u8?token=contract-only" }); });
  assert.match((await loadPreview(api, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101", signal())).manifest, /stream.mux.com/);
});
test("preview content/files use preview scope; private content cannot be downgraded", async () => {
  const api = apiWith(async (url, options) => {
    assert.equal(options.headers.Authorization, undefined);
    if (url.pathname.endsWith("/file")) return new Response("%PDF-1.7", { headers: { "content-type": "application/pdf" } });
    return Response.json(content({ article: "Published article", resources: [{ id: 1, name: "Resource", href: `${base}/file?resource=1` }] }));
  });
  assert.equal((await loadPreviewContent(api, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101", signal())).resources[0].file, true);
  assert.equal((await fetchLessonFile(api, `${base}/file?resource=1`, signal())).mime, "application/pdf");
  await assert.rejects(fetchLessonFile(api, `${lessonBase("course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101")}/file`, signal()), { code: "AUTH_REQUIRED" });
  const wrong = content({ resources: [{ id: 1, name: "Resource", href: `${lessonBase("course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101")}/file?resource=1` }] });
  assert.throws(() => parseLessonContent(wrong, "course_00000000-0000-4000-8000-000000000001", "lesson_00000000-0000-4000-8000-000000000101", true));
  for (const path of [`${base}/notes`, `${base}/forum`, `${base}/file?resource=1&email=x`]) assert.equal(allowedPath(path), false);
});
test("preview assessment submission preserves server outcome without enrollment/progress writes", async () => {
  const calls = [], body = { revision: "a".repeat(64), requestKey: "53c7dc24-9f1b-4ce5-8a4a-8b59ae36d163", answers: [{ questionId: 1, answerIds: [2] }] };
  const api = apiWith(async (url, options) => { calls.push(url.pathname); assert.deepEqual(JSON.parse(options.body), body); assert.equal(options.headers.Origin, undefined); return Response.json({ passed: true, completed: false, canRetry: true, score: 100, passMark: 75, attempts: 0, points: 1, totalPoints: 1, pointsAwarded: 0 }); });
  const result = await submitAssessment(api, base, body, signal());
  assert.equal(result.completed, false); assert.equal(result.pointsAwarded, 0); assert.deepEqual(calls, [`${base}/content`]);
});
