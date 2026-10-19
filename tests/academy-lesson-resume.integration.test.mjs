import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";
import { seedPublishedPaidCourseWithCommerce } from "./support/academy-commerce-fixture.mjs";
import { odooD1Stubs } from "./helpers/odoo-d1-stubs.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier))
    .map(node => node.getFullText(ast)).join("\n");
  const key = `__lesson_resume_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); }
  finally { delete globalThis[key]; }
}

function videoSeed(lessonSeconds, assetMs) {
  return `INSERT INTO media_assets
      (id,organization_id,kind,status,video_provider,provider_asset_id,stream_access_policy,filename,mime_type,duration_ms,created_by)
      VALUES ('resume_asset','org_tngo','video','ready','cloudflare_stream','resume_provider','signed_required','fixture.mp4','video/mp4',${assetMs ?? "NULL"},'owner@tngo.test');
    UPDATE academy_lessons SET lesson_type='video',video_asset_id='resume_asset',duration_seconds=${lessonSeconds},
      status='ready',version=2,updated_by='owner@tngo.test' WHERE episode_id='stripe_lesson';
    INSERT INTO academy_media_uploads
      (id,organization_id,course_id,lesson_id,purpose,asset_id,account_user_id,created_by,idempotency_key,request_sha256,
       filename,byte_size,mime_type,rights_owner,music_rights,provider_asset_id,expires_at,status)
      VALUES ('resume_upload','org_tngo','stripe_paid_course','stripe_lesson','lesson','resume_asset','owner-account','owner@tngo.test',
       'resume-upload','${"a".repeat(64)}','fixture.mp4',1024,'video/mp4','Fixture owner','none','resume_provider','2099-01-01','uploading');
    UPDATE academy_media_uploads SET status='quarantined',version=2 WHERE id='resume_upload';
    UPDATE academy_media_screenings SET status='manual_required' WHERE upload_id='resume_upload';
    UPDATE academy_media_screenings SET decision='approve',decided_by='owner@tngo.test',decision_notes='Fixture review of exact private video',
      decided_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE upload_id='resume_upload';
    UPDATE academy_media_uploads SET status='approved',version=3,reviewed_by='owner@tngo.test',reviewed_at=CURRENT_TIMESTAMP,
      review_notes='Fixture review of exact private video' WHERE id='resume_upload';`;
}

async function fixture(t, { article = false, lessonSeconds = 120, assetMs = 90_000 } = {}) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url))).filter(name => /^\d.*\.sql$/.test(name)).sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  // Reuse the native commerce lifecycle, inserting screened video while the
  // course is still a draft. All production schema triggers remain enabled.
  seedPublishedPaidCourseWithCommerce({ exec(sql) {
    const articleSeed = /UPDATE academy_lessons\s+SET article_body = 'Reviewed paid lesson', status = 'ready', updated_by = '[^']+', version = 2\s+WHERE episode_id = 'stripe_lesson';/;
    assert.ok(articleSeed.test(sql));
    raw.exec(article ? sql : sql.replace(articleSeed, videoSeed(lessonSeconds, assetMs)));
  } });
  raw.exec("UPDATE academy_courses SET paywall_enabled=0,version=version+1,updated_by='owner@tngo.test' WHERE programme_id='stripe_paid_course'");
  let beforeWrite;
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    intercept() {
      if (beforeWrite && /^INSERT INTO academy_lesson_resume/.test(this.sql.trim())) {
        const callback = beforeWrite; beforeWrite = undefined; callback();
      }
    }
    async first() { this.intercept(); return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { results: raw.prepare(this.sql).all(...this.args), success: true }; }
    async run() { this.intercept(); return { success: true, meta: raw.prepare(this.sql).run(...this.args) }; }
  }
  const db = { prepare: sql => new Statement(sql), async batch(statements) {
    raw.exec("BEGIN");
    try { const results = []; for (const statement of statements) results.push(await statement.run()); raw.exec("COMMIT"); return results; }
    catch (error) { raw.exec("ROLLBACK"); throw error; }
  } };
  let user = { email: "learner@example.test", accountUserId: "resume-learner" };
  const requestHelpers = await load("lib/server/request.ts");
  const bounded = await load("lib/server/brand-studio.ts");
  const learner = await load("lib/server/academy-learner.ts", { ...requestHelpers,
    BrandStudioInputError: bounded.BrandStudioInputError, readBoundedJson: bounded.readBoundedJson,
    getCustomerContext: () => ({ user }) });
  const access = await load("lib/server/academy-access.ts");
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const shared = { getD1: () => db, ...requestHelpers, ...learner, ...access, ...cryptoHelpers };
  const service = await load("lib/server/academy-lesson-resume.ts", shared);
  const route = await load("app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/resume/route.ts", { ...shared, ...service });
  const enroll = await load("app/api/academy/courses/[courseId]/enroll/route.ts", { ...shared, ...odooD1Stubs });
  const progress = await load("app/api/academy/learner/courses/[courseId]/progress/route.ts", shared);
  const playback = await load("lib/server/academy-playback.ts", { ...shared, ...service,
    issueRecordedVideoPlayback: async () => ({ url: "https://stream.example/signed-fixture.m3u8", expiresAt: "2099-01-01" }) });
  const request = (method, input, headers = {}) => new Request("https://tngotv.com/api/academy/learner/courses/stripe_paid_course/lessons/stripe_lesson/resume", {
    method, headers: { origin: "https://tngotv.com", "content-type": "application/json", ...headers },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const context = (params = {}) => ({ params: Promise.resolve({ courseId: "stripe_paid_course", lessonId: "stripe_lesson", ...params }) });
  const join = () => enroll.POST(request("POST"), context());
  const replaceRevision = () => raw.exec(`INSERT INTO content_revisions
    (id,organization_id,subject_type,subject_id,revision_number,snapshot_json,snapshot_sha256,status,created_by,submitted_at)
    VALUES ('replacement_revision','org_tngo','episode','stripe_lesson',2,'{}','${"b".repeat(64)}','approved','owner@tngo.test',CURRENT_TIMESTAMP);
    UPDATE episodes SET published_revision_id='replacement_revision',version=version+1 WHERE id='stripe_lesson';`);
  return { raw, service, join, user: value => { user = value; }, beforeWrite: callback => { beforeWrite = callback; }, replaceRevision,
    get: (params, headers) => route.GET(request("GET", undefined, headers), context(params)),
    put: (input, params, headers) => route.PUT(request("PUT", input, headers), context(params)),
    playback: () => playback.academyPlaybackResponse("stripe_paid_course", "stripe_lesson"),
    complete: () => progress.POST(request("POST", { lessonId: "stripe_lesson", eventId: "resume-completion-event", progressPercent: 100, expectedVersion: 0 }), context()),
  };
}

async function body(response, status = 200) {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
}
async function initial(f) {
  await body(await f.join(), 201);
  return (await body(await f.get())).resume;
}
function input(resume, positionMs) {
  return { resumeScope: resume.resumeScope, mediaRevision: resume.mediaRevision, positionMs, expectedVersion: resume.version };
}

test("private resume persists exact milliseconds, permits rewind and never reduces completion", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  assert.match(first.resumeScope, /^[a-f0-9]{64}$/);
  assert.match(first.mediaRevision, /^[a-f0-9]{64}$/);
  assert.deepEqual({ ...first, resumeScope: "scope", mediaRevision: "opaque" }, { resumeScope: "scope", mediaRevision: "opaque", positionMs: 0, version: 0, updatedAt: null });
  assert.equal((await f.get()).headers.get("cache-control"), "private, no-store");
  const saved = (await body(await f.put(input(first, 32_145)))).resume;
  assert.equal(saved.positionMs, 32_145); assert.equal(saved.version, 1); assert.ok(saved.updatedAt);
  assert.deepEqual((await body(await f.get())).resume, saved);
  await body(await f.complete());
  assert.equal(f.raw.prepare("SELECT status FROM academy_enrollments").get().status, "completed");
  const rewound = (await body(await f.put(input(saved, 1_002)))).resume;
  assert.equal(rewound.positionMs, 1_002); assert.equal(rewound.version, 2);
  assert.equal(f.raw.prepare("SELECT progress_percent FROM academy_lesson_progress").get().progress_percent, 100);
});

test("resume positions use trusted duration and never client duration", async t => {
  for (const [lessonSeconds, assetMs, expected] of [[120, 90_000, 90_000], [30, 90_000, 30_000], [0, 90_000, 90_000], [45, null, 45_000], [0, null, 0]]) {
    const f = await fixture(t, { lessonSeconds, assetMs });
    const current = await initial(f);
    const saved = (await body(await f.put(input(current, Number.MAX_SAFE_INTEGER)))).resume;
    assert.equal(saved.positionMs, expected);
    assert.equal(f.raw.prepare("SELECT position_ms FROM academy_lesson_resume").get().position_ms, expected);
  }
});

test("same-content retries are idempotent and stale writers cannot overwrite a later position", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  const save = input(first, 1_000);
  const saved = (await body(await f.put(save))).resume;
  assert.deepEqual((await body(await f.put(save))).resume, saved);
  await body(await f.put(input(saved, 30_000)));
  assert.equal((await body(await f.put(save), 409)).error, "ACADEMY_RESUME_CONFLICT");
  assert.equal((await body(await f.put(input(saved, 8_000)), 409)).error, "ACADEMY_RESUME_CONFLICT");
  assert.equal((await body(await f.get())).resume.positionMs, 30_000);
  assert.equal((await body(await f.put({ ...save, expectedVersion: 99 }), 409)).error, "ACADEMY_RESUME_CONFLICT");
});

test("publication revision replacement resets resume and rejects stale identity even during a write", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  const saved = (await body(await f.put(input(first, 22_000)))).resume;
  const oldPlayback = await body(await f.playback());
  assert.equal(oldPlayback.mediaRevision, saved.mediaRevision);
  f.beforeWrite(f.replaceRevision);
  assert.equal((await body(await f.put(input(saved, 24_000)), 409)).error, "ACADEMY_RESUME_MEDIA_CHANGED");
  const replaced = (await body(await f.get())).resume;
  assert.equal(replaced.resumeScope, saved.resumeScope);
  assert.notEqual(replaced.mediaRevision, saved.mediaRevision);
  assert.equal(replaced.positionMs, 0); assert.equal(replaced.version, 0);
  assert.equal((await body(await f.playback())).mediaRevision, replaced.mediaRevision);
  assert.equal((await f.put(input(saved, 1_000))).status, 409);
  await body(await f.put(input(replaced, 4_000)));
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_lesson_resume").get().n, 2);
  assert.equal(f.raw.prepare("SELECT position_ms FROM academy_lesson_resume WHERE media_revision=?").get(saved.mediaRevision).position_ms, 22_000);
});

test("revision key also changes for asset and provider identity; opaque output exposes neither", async t => {
  const f = await fixture(t);
  const identity = { publishedRevisionId: "revision", assetId: "asset", providerAssetId: "provider" };
  const original = await f.service.academyLessonMediaRevision(identity);
  for (const key of Object.keys(identity)) {
    assert.notEqual(await f.service.academyLessonMediaRevision({ ...identity, [key]: `${identity[key]}-replacement` }), original);
  }
  const first = await initial(f);
  assert.equal(JSON.stringify(first).includes("resume_asset"), false);
  assert.equal(JSON.stringify(first).includes("resume_provider"), false);
  assert.equal(JSON.stringify(first).includes("stripe_lesson_revision"), false);
  assert.equal(JSON.stringify(first).includes("resume-learner"), false);
  assert.equal(JSON.stringify(first).includes("learner@example.test"), false);
});

test("resume denies unknown lessons, wrong origin, different account and email, and unsigned requests", async t => {
  const f = await fixture(t);
  assert.equal((await f.get()).status, 404);
  const first = await initial(f);
  await body(await f.put(input(first, 12_000)));
  assert.equal((await f.put(input(first, 5_000), {}, { origin: "https://other.example" })).status, 403);
  assert.equal((await f.get({ lessonId: "unrelated" })).status, 404);
  assert.equal((await f.put(input(first, 5_000), { courseId: "unrelated" })).status, 404);
  f.user({ email: "learner@example.test", accountUserId: "wrong-id" });
  assert.equal((await f.get()).status, 404);
  assert.equal((await f.put(input(first, 5_000))).status, 404);
  f.user({ email: "other@example.test", accountUserId: "resume-learner" });
  assert.equal((await f.get()).status, 404);
  f.user(null);
  assert.equal((await f.get()).status, 401);
  assert.equal((await f.put(input(first, 5_000))).status, 401);
  assert.equal(f.raw.prepare("SELECT position_ms FROM academy_lesson_resume").get().position_ms, 12_000);
});

test("each learner has separate resume; body cannot select account, enrollment, tenant or lesson", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  await body(await f.put(input(first, 12_000)));
  f.user({ email: "second@example.test", accountUserId: "second-learner" });
  const second = await initial(f);
  assert.equal(second.positionMs, 0); assert.equal(second.version, 0);
  assert.notEqual(second.resumeScope, first.resumeScope);
  assert.equal(second.mediaRevision, first.mediaRevision);
  for (const key of ["accountUserId", "enrollmentId", "organizationId", "lessonId", "durationMs"]) {
    assert.equal((await f.put({ ...input(second, 4_000), [key]: "caller-controlled" })).status, 400);
  }
  await body(await f.put(input(second, 4_000)));
  f.user({ email: "learner@example.test", accountUserId: "resume-learner" });
  assert.equal((await body(await f.get())).resume.positionMs, 12_000);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_lesson_resume").get().n, 2);
  await assert.rejects(() => f.service.getAcademyLessonResume({ organizationId: "other", actor: "learner@example.test", accountUserId: "resume-learner" }, "stripe_paid_course", "stripe_lesson"), error => error.status === 404);
});

test("strict resume input rejects invalid positions, versions, body sizes and incomplete identities", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  for (const positionMs of [-1, 1.5, "1000", null, {}, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await f.put(input(first, positionMs))).status, 400);
  }
  for (const expectedVersion of [-1, 1.5, "0", null, Number.MAX_SAFE_INTEGER]) {
    assert.equal((await f.put({ ...input(first, 1_000), expectedVersion })).status, 409);
  }
  for (const mediaRevision of [undefined, null, "raw-provider-id", "A".repeat(64)]) {
    assert.equal((await f.put({ ...input(first, 1_000), mediaRevision })).status, 409);
  }
  for (const resumeScope of [undefined, null, "caller-account", "A".repeat(64)]) {
    assert.equal((await f.put({ ...input(first, 1_000), resumeScope })).status, 409);
  }
  for (const invalid of [null, [], "string", 4]) assert.equal((await f.put(invalid)).status, 400);
  assert.equal((await f.put({ ...input(first, 1_000), extra: "x".repeat(5000) })).status, 413);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_lesson_resume").get().n, 0);
});

test("revocation of publication, instructor, paywall, enrollment or screened media blocks writes at execution", async t => {
  const revocations = [
    "UPDATE programmes SET status='archived',version=version+1 WHERE id='stripe_paid_course'",
    "UPDATE channels SET verification_status='pending' WHERE id='stripe_instructor_channel'",
    "UPDATE academy_courses SET paywall_enabled=1,version=version+1,updated_by='owner@tngo.test' WHERE programme_id='stripe_paid_course'",
    "UPDATE academy_enrollments SET status='withdrawn',withdrawn_at=CURRENT_TIMESTAMP,version=version+1",
    "UPDATE media_assets SET status='processing' WHERE id='resume_asset'",
    "UPDATE media_assets SET stream_access_policy='unverified' WHERE id='resume_asset'",
    "UPDATE academy_media_uploads SET version=version+1 WHERE id='resume_upload'",
  ];
  for (const revocation of revocations) {
    const f = await fixture(t);
    const first = await initial(f);
    const saved = (await body(await f.put(input(first, 5_000)))).resume;
    f.beforeWrite(() => f.raw.exec(revocation));
    await body(await f.put(input(saved, 6_000)), 404);
    assert.equal((await f.get()).status, 404);
    assert.equal(f.raw.prepare("SELECT position_ms FROM academy_lesson_resume").get().position_ms, 5_000);
  }
});

test("article lessons have no resume state", async t => {
  const f = await fixture(t, { article: true });
  await body(await f.join(), 201);
  assert.equal((await f.get()).status, 404);
  assert.equal((await f.put({ resumeScope: "b".repeat(64), mediaRevision: "a".repeat(64), positionMs: 0, expectedVersion: 0 })).status, 404);
});

test("an old account writer cannot update the new account even when media and optimistic versions match", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  const firstSaved = (await body(await f.put(input(first, 12_000)))).resume;
  f.user({ email: "second@example.test", accountUserId: "second-learner" });
  const second = await initial(f);
  const secondSaved = (await body(await f.put(input(second, 4_000)))).resume;
  assert.equal(secondSaved.mediaRevision, firstSaved.mediaRevision);
  assert.equal(secondSaved.version, firstSaved.version);
  assert.notEqual(secondSaved.resumeScope, firstSaved.resumeScope);
  let writeReached = false;
  f.beforeWrite(() => { writeReached = true; });
  assert.equal((await body(await f.put(input(firstSaved, 30_000)), 409)).error, "ACADEMY_RESUME_SCOPE_CHANGED");
  assert.equal(writeReached, false, "account scope is rejected before a write statement runs");
  assert.deepEqual((await body(await f.get())).resume, secondSaved);
  f.user({ email: "learner@example.test", accountUserId: "resume-learner" });
  assert.deepEqual((await body(await f.get())).resume, firstSaved);
});

test("resume schema guards tenant identity and direct version/position mutation", async t => {
  const f = await fixture(t);
  const first = await initial(f);
  await body(await f.put(input(first, 5_000)));
  const row = f.raw.prepare("SELECT * FROM academy_lesson_resume").get();
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_resume SET position_ms=100 WHERE id=?").run(row.id), /identity or version/);
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_resume SET enrollment_id='other',version=version+1 WHERE id=?").run(row.id), /identity or version/);
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_resume SET media_revision=?,version=version+1 WHERE id=?").run("c".repeat(64), row.id), /identity or version/);
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_resume SET position_ms=-1,version=version+1 WHERE id=?").run(row.id), /CHECK constraint/);
  assert.throws(() => f.raw.prepare("INSERT INTO academy_lesson_resume (id,organization_id,enrollment_id,lesson_episode_id,published_revision_id,media_asset_id,provider_asset_id,media_revision) VALUES ('wrong-tenant','other',?,?,?,?,?,?)")
    .run(row.enrollment_id, row.lesson_episode_id, row.published_revision_id, row.media_asset_id, row.provider_asset_id, row.media_revision), /same-tenant/);
});
