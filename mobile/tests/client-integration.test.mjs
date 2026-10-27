// Synthetic responses stay in unit tests. They are not catalogue or native-journey evidence.
import test from "node:test";
import assert from "node:assert/strict";
import { createTransport, allowedPath } from "../src/transport.ts";
import { createFilmActions, parseFilmActions } from "../src/film-actions.ts";
import { loadLearnerCourse, loadLesson, completeLesson, parseLessonManifest } from "../src/learning.ts";
import { parseNews } from "../src/site-data.ts";

const origin = "https://tngotv.com";
const signal = () => new AbortController().signal;
function ownedCourse() {
  return { course: { id: "odoo_1", title: "Course", modules: [{ id: "odoo_section_1", title: "Section", lessons: [
    { id: "odoo_slide_1", title: "Lesson", lessonType: "video", durationMs: 60000, playback: { status: "request_required" }, progress: { status: "not_started" } },
    { id: "odoo_slide_2", title: "Assessment", lessonType: "quiz", playback: null, progress: { status: "not_started" } },
  ] }] }, enrollment: { id: "odoo_enroll_1", status: "active", progressPercent: 0 } };
}
test("film actions persist independently and never invent browser-origin identity", async () => {
  let state = { reaction: "hit", bunker: false, flipped: false };
  const writes = [];
  const api = createTransport(origin, async () => "unit-token", async (url, options) => {
    assert.equal(url.pathname, "/api/v1/watch/official_media_1/actions");
    assert.equal(options.headers.Origin, undefined);
    assert.equal(options.headers["sec-fetch-site"], undefined);
    assert.equal(options.headers["oai-authenticated-user-email"], undefined);
    assert.equal(options.credentials, "omit");
    if (options.method === "PUT") {
      const action = JSON.parse(options.body); writes.push(action);
      state = action.kind === "bunker" ? { ...state, bunker: action.active } : { ...state, reaction: action.active ? action.kind : null };
    }
    return Response.json(state);
  });
  const store = createFilmActions(api, "official_media_1");
  await store.load(); await store.change("bunker");
  assert.deepEqual(store.snapshot().value, { reaction: "hit", bunker: true, flipped: false });
  await store.change("miss"); await store.change("miss");
  assert.deepEqual(writes, [{ kind: "bunker", active: true }, { kind: "miss", active: true }, { kind: "miss", active: false }]);
  assert.deepEqual(store.snapshot().value, { reaction: null, bunker: true, flipped: false });
  store.dispose();
});
test("rapid taps coalesce; rejected write is not retried or presented as saved", async () => {
  let release, writes = 0;
  const api = createTransport(origin, async () => "unit-token", async (_, options) => {
    if (options.method === "GET") return Response.json({ reaction: null, bunker: false, flipped: false });
    writes++; return new Promise((resolve) => { release = resolve; });
  });
  const store = createFilmActions(api, "film_1"); await store.load();
  const pending = store.change("hit"); await store.change("miss");
  await new Promise(setImmediate);
  assert.equal(writes, 1); assert.equal(store.snapshot().value.reaction, null);
  release(Response.json({ error: "private provider detail" }, { status: 403 })); await pending;
  assert.equal(store.snapshot().value, undefined); assert.equal(store.snapshot().error.code, "FORBIDDEN");
  await store.change("hit"); assert.equal(writes, 1);
  await store.load(); assert.equal(store.snapshot().value.reaction, null);
  store.dispose();
});
test("leaving film or changing accounts discards a late private action response", async () => {
  let release;
  const api = createTransport(origin, async () => "unit-token", () => new Promise((resolve) => { release = resolve; }));
  const store = createFilmActions(api, "film_1"); const pending = store.load();
  await new Promise(setImmediate); store.dispose(); api.clear();
  release(Response.json({ reaction: "hit", bunker: true, flipped: false })); await pending;
  assert.equal(store.snapshot().value, undefined);
});
test("invalid server action state and unsupported verbs fail closed", async () => {
  for (const value of [{}, { reaction: "bunker", bunker: false, flipped: false }, { reaction: null, bunker: 1, flipped: false }])
    assert.throws(() => parseFilmActions(value));
  assert.equal(allowedPath("/api/v1/watch/a/actions", true, "POST"), false);
  assert.equal(allowedPath("/api/v1/watch/a/actions", true, "PUT"), true);
  assert.equal(allowedPath("/api/academy/odoo/progress", true, "PUT"), false);
  const api = createTransport(origin, async () => null, async () => { throw Error("must not send"); });
  await assert.rejects(loadLearnerCourse(api, "odoo_1", signal()), { code: "AUTH_REQUIRED" });
});
test("lesson access revalidates enrollment before requesting a signed manifest", async () => {
  const calls = [];
  const api = createTransport(origin, async () => "unit-token", async (url) => {
    calls.push(url.pathname);
    return Response.json(url.pathname.endsWith("/playback") ? { manifestUrl: "https://stream.mux.com/unit.m3u8?token=unit" } : ownedCourse());
  });
  const result = await loadLesson(api, "odoo_1", "odoo_slide_1", signal());
  assert.equal(result.lesson.id, "odoo_slide_1");
  assert.deepEqual(calls, ["/api/academy/learner/courses/odoo_1", "/api/academy/learner/courses/odoo_1/lessons/odoo_slide_1/playback"]);
  calls.length = 0;
  await assert.rejects(loadLesson(api, "odoo_1", "unknown", signal()), { code: "NOT_FOUND" });
  const quiz = await loadLesson(api, "odoo_1", "odoo_slide_2", signal());
  assert.equal(quiz.lesson.available, true); assert.equal(quiz.manifest, null);
  assert.equal(calls.filter((path) => path.endsWith("/playback")).length, 0);
});
test("revoked enrollment, wrong course and unsigned manifests cannot play", async () => {
  for (const status of [401, 403, 404]) {
    let calls = 0;
    const api = createTransport(origin, async () => "unit-token", async () => { calls++; return Response.json({}, { status }); });
    await assert.rejects(loadLesson(api, "odoo_1", "odoo_slide_1", signal())); assert.equal(calls, 1);
  }
  const api = createTransport(origin, async () => "unit-token", async () => Response.json(ownedCourse()));
  await assert.rejects(loadLearnerCourse(api, "odoo_2", signal()), { code: "INVALID_RESPONSE" });
  for (const manifestUrl of ["https://stream.mux.com/unsigned.m3u8", "https://evil.invalid/a.m3u8?token=x", "file:///saved.m3u8"])
    assert.throws(() => parseLessonManifest({ manifestUrl }));
});
test("completion reloads Odoo progress and never completes quizzes or failed writes locally", async () => {
  let writes = 0, deny = false;
  const api = createTransport(origin, async () => "unit-token", async (url, options) => {
    if (url.pathname === "/api/academy/odoo/progress") {
      writes++; assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), { courseId: "odoo_1", lessonId: "odoo_slide_1" });
      return Response.json({ ok: true }, { status: deny ? 403 : 200 });
    }
    return Response.json(ownedCourse());
  });
  const course = await loadLearnerCourse(api, "odoo_1", signal());
  const next = await completeLesson(api, course, "odoo_slide_1", signal());
  assert.equal(next.modules[0].lessons[0].completed, false); // Server has not confirmed completion.
  await assert.rejects(completeLesson(api, course, "odoo_slide_2", signal()), { code: "FORBIDDEN" });
  assert.equal(writes, 1); deny = true;
  await assert.rejects(completeLesson(api, course, "odoo_slide_1", signal()), { code: "FORBIDDEN" });
  assert.equal(writes, 2); assert.equal(course.enrollment.percent, 0);
});
test("News uses editorial Section even when legacy Series disagrees", () => {
  const [sport, missing] = parseNews([
    { slug: "article-one", headline: "Article", section: "Sport", series: "monday-muse" },
    { slug: "article-two", headline: "Article", series: "sport" },
  ]);
  assert.equal(sport.section, "sport"); assert.equal(missing.section, "feature");
});

test("film actions require a fresh read after suspension and cannot revive a late prior lease", async () => {
 let resolveOld,calls=0;
 const api=createTransport(origin,async()=>"unit-token",async()=>{calls++;return calls===1?new Promise(resolve=>{resolveOld=resolve;}):Response.json({reaction:null,bunker:false,flipped:false});});
 const store=createFilmActions(api,"film_1");const old=store.load();await new Promise(setImmediate);
 store.suspend();await store.change("hit");assert.equal(calls,1);assert.equal(store.snapshot().value,undefined);
 await store.load();assert.equal(calls,2);resolveOld(Response.json({reaction:"hit",bunker:true,flipped:true}));await old;
 assert.deepEqual(store.snapshot().value,{reaction:null,bunker:false,flipped:false});store.dispose();
 await store.load();assert.equal(calls,2,"terminal disposal cannot resume");
});

test("brand phone banners use only the explicit mobile image rather than cropping desktop artwork", async()=>{
 const {parseChannels}=await import('../src/site-data.ts');
 const base={slug:'tngo',name:'TNGO',hero:{image:'/desktop.webp',mobileImage:'/phone.webp',alt:'TNGO'}};
 const channel=parseChannels({channels:[base]})[0];assert.equal(channel.mobileBanner,origin+'/phone.webp');assert.equal(channel.mobileBannerAlt,'TNGO');
 assert.equal(parseChannels({channels:[{...base,hero:{image:'/desktop.webp'}}]})[0].mobileBanner,null);
 assert.equal(parseChannels({channels:[{...base,hero:{mobileImage:'file:///private'}}]})[0].mobileBanner,null);
});
