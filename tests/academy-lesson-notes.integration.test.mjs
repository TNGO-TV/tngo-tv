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
  const key = `__lesson_note_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); }
  finally { delete globalThis[key]; }
}

async function fixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url))).filter(name => /^\d.*\.sql$/.test(name)).sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  // Pending Central's migration allocation; this proposal is exercised against
  // the complete current schema, not a simplified notes-only fake database.
  seedPublishedPaidCourseWithCommerce(raw);
  raw.exec("UPDATE academy_courses SET paywall_enabled=0,version=version+1,updated_by='owner@tngo.test' WHERE programme_id='stripe_paid_course'");
  let beforeWrite;
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { results: raw.prepare(this.sql).all(...this.args), success: true }; }
    async run() {
      if (beforeWrite && /^(INSERT INTO|UPDATE) academy_lesson_notes/.test(this.sql.trim())) {
        const callback = beforeWrite; beforeWrite = undefined; callback();
      }
      return { success: true, meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = { prepare: sql => new Statement(sql), async batch(statements) {
    raw.exec("BEGIN");
    try { const results = []; for (const statement of statements) results.push(await statement.run()); raw.exec("COMMIT"); return results; }
    catch (error) { raw.exec("ROLLBACK"); throw error; }
  } };
  let user = { email: "learner@example.test", accountUserId: "note-learner" };
  const requestHelpers = await load("lib/server/request.ts");
  const bounded = await load("lib/server/brand-studio.ts");
  const learner = await load("lib/server/academy-learner.ts", { ...requestHelpers,
    BrandStudioInputError: bounded.BrandStudioInputError, readBoundedJson: bounded.readBoundedJson,
    getCustomerContext: () => ({ user }) });
  const access = await load("lib/server/academy-access.ts");
  const shared = { getD1: () => db, ...requestHelpers, ...learner, ...access };
  const service = await load("lib/server/academy-lesson-notes.ts", shared);
  const route = await load("app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/notes/route.ts", { ...shared, ...service });
  const enroll = await load("app/api/academy/courses/[courseId]/enroll/route.ts", { ...shared, ...odooD1Stubs });
  const progress = await load("app/api/academy/learner/courses/[courseId]/progress/route.ts", { ...shared,
    sha256Hex: async value => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))).toString("hex") });
  const request = (method, input, headers = {}) => new Request("https://tngotv.com/api/academy/learner/courses/stripe_paid_course/lessons/stripe_lesson/notes", {
    method, headers: { origin: "https://tngotv.com", "content-type": "application/json", ...headers },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const context = (params = {}) => ({ params: Promise.resolve({ courseId: "stripe_paid_course", lessonId: "stripe_lesson", ...params }) });
  const join = () => enroll.POST(request("POST"), context());
  return { raw, service, join, user: value => { user = value; }, beforeWrite: callback => { beforeWrite = callback; },
    get: (params, headers) => route.GET(request("GET", undefined, headers), context(params)),
    put: (input, params, headers) => route.PUT(request("PUT", input, headers), context(params)),
    complete: () => progress.POST(request("POST", { lessonId: "stripe_lesson", eventId: "note-completion-event", progressPercent: 100, expectedVersion: 0 }), context()),
  };
}

async function responseBody(response, status = 200) {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
}

test("private notes persist, reload, clear and remain editable after lesson/course completion", async t => {
  const f = await fixture(t);
  await responseBody(await f.join(), 201);
  const empty = await f.get();
  assert.equal(empty.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await responseBody(empty)).note, { text: "", version: 0, updatedAt: null });
  const text = "My own practice notes\n<script>plain text</script>";
  const saved = (await responseBody(await f.put({ text, expectedVersion: 0 }))).note;
  assert.equal(saved.text, text); assert.equal(saved.version, 1); assert.ok(saved.updatedAt);
  assert.deepEqual((await responseBody(await f.get())).note, saved);
  await responseBody(await f.complete());
  assert.equal(f.raw.prepare("SELECT status FROM academy_enrollments").get().status, "completed");
  const cleared = (await responseBody(await f.put({ text: "", expectedVersion: 1 }))).note;
  assert.equal(cleared.text, ""); assert.equal(cleared.version, 2);
  assert.equal(f.raw.prepare("SELECT progress_percent FROM academy_lesson_progress").get().progress_percent, 100);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE payload_json LIKE '%practice notes%'").get().n, 0);
});

test("notes deny unsigned users, wrong origins, wrong account/email and unrelated course/lesson identifiers", async t => {
  const f = await fixture(t);
  assert.equal((await f.get()).status, 404);
  await responseBody(await f.join(), 201);
  await responseBody(await f.put({ text: "first account only", expectedVersion: 0 }));
  assert.equal((await f.put({ text: "cross site", expectedVersion: 1 }, {}, { origin: "https://other.example" })).status, 403);
  assert.equal((await f.get({ lessonId: "unknown-lesson" })).status, 404);
  assert.equal((await f.put({ text: "wrong course", expectedVersion: 1 }, { courseId: "unknown-course" })).status, 404);
  f.user({ email: "learner@example.test", accountUserId: "another-id" });
  assert.equal((await f.get()).status, 404, "email alone never identifies a learner");
  f.user({ email: "other@example.test", accountUserId: "note-learner" });
  assert.equal((await f.get()).status, 404, "account and current enrollment email must match");
  f.user(null);
  assert.equal((await f.get()).status, 401);
  assert.equal((await f.put({ text: "unsigned", expectedVersion: 1 })).status, 401);
  assert.equal(f.raw.prepare("SELECT note_text FROM academy_lesson_notes").get().note_text, "first account only");
});

test("each enrolled learner has an independent note and supplied identity fields grant no authority", async t => {
  const f = await fixture(t);
  await responseBody(await f.join(), 201);
  await responseBody(await f.put({ text: "first learner", expectedVersion: 0 }));
  f.user({ email: "second@example.test", accountUserId: "second-learner" });
  await responseBody(await f.join(), 201);
  assert.equal((await responseBody(await f.get())).note.text, "");
  assert.equal((await f.put({ text: "second learner", expectedVersion: 0, accountUserId: "note-learner", userEmail: "learner@example.test" })).status, 400);
  assert.equal((await f.put({ text: "second learner", expectedVersion: 0, surprise: true })).status, 400);
  assert.equal((await responseBody(await f.get())).note.version, 0);
  await responseBody(await f.put({ text: "second learner", expectedVersion: 0 }));
  f.user({ email: "learner@example.test", accountUserId: "note-learner" });
  assert.equal((await responseBody(await f.get())).note.text, "first learner");
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_lesson_notes").get().n, 2);
});

test("stale edits fail without overwriting the saved note and reload supplies the current version", async t => {
  const f = await fixture(t);
  await responseBody(await f.join(), 201);
  await responseBody(await f.put({ text: "original", expectedVersion: 0 }));
  await responseBody(await f.put({ text: "newer tab", expectedVersion: 1 }));
  const conflict = await responseBody(await f.put({ text: "stale tab draft", expectedVersion: 1 }), 409);
  assert.equal(conflict.error, "ACADEMY_NOTE_CONFLICT");
  assert.equal((await f.put({ text: "stale first save", expectedVersion: 0 })).status, 409);
  const saved = (await responseBody(await f.get())).note;
  assert.equal(saved.text, "newer tab"); assert.equal(saved.version, 2);
  await responseBody(await f.put({ text: "manually reconciled", expectedVersion: saved.version }));
});

test("invalid and oversized notes fail before writing; limits include JSON escape expansion", async t => {
  const f = await fixture(t);
  await responseBody(await f.join(), 201);
  for (const text of [42, null, {}, "x".repeat(10_001), "contains\0null"]) {
    assert.equal((await f.put({ text, expectedVersion: 0 })).status, 400);
  }
  for (const expectedVersion of [null, "0", -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await f.put({ text: "draft", expectedVersion })).status, 409);
  }
  assert.equal((await f.put({ text: "x".repeat(70_000), expectedVersion: 0 })).status, 413);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_lesson_notes").get().n, 0);
  const text = "\t".repeat(10_000);
  assert.equal((await responseBody(await f.put({ text, expectedVersion: 0 }))).note.text, text);
});

test("revoked publication and paywall access deny reads and writes even at statement execution", async t => {
  const f = await fixture(t);
  await responseBody(await f.join(), 201);
  await responseBody(await f.put({ text: "retain my private note", expectedVersion: 0 }));
  f.beforeWrite(() => f.raw.exec("UPDATE programmes SET status='archived',version=version+1 WHERE id='stripe_paid_course'"));
  assert.equal((await f.put({ text: "must not save", expectedVersion: 1 })).status, 404);
  assert.equal((await f.get()).status, 404);
  f.raw.exec("UPDATE programmes SET status='published',version=version+1 WHERE id='stripe_paid_course'");
  assert.equal((await responseBody(await f.get())).note.text, "retain my private note");
  f.beforeWrite(() => f.raw.exec("UPDATE academy_courses SET paywall_enabled=1,version=version+1,updated_by='owner@tngo.test' WHERE programme_id='stripe_paid_course'"));
  assert.equal((await f.put({ text: "must not save", expectedVersion: 1 })).status, 404);
  assert.equal((await f.get()).status, 404);
  assert.equal(f.raw.prepare("SELECT note_text FROM academy_lesson_notes").get().note_text, "retain my private note");
});

test("notes schema rejects tenant/lesson reassignment, identity mutation and version bypass", async t => {
  const f = await fixture(t);
  await responseBody(await f.join(), 201);
  await responseBody(await f.put({ text: "private", expectedVersion: 0 }));
  const row = f.raw.prepare("SELECT * FROM academy_lesson_notes").get();
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_notes SET enrollment_id='other',version=version+1 WHERE id=?").run(row.id), /identity or version/);
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_notes SET note_text='changed' WHERE id=?").run(row.id), /identity or version/);
  assert.throws(() => f.raw.prepare("INSERT INTO academy_lesson_notes (id,organization_id,enrollment_id,lesson_episode_id,note_text) VALUES ('wrong-tenant','other',?,?,'bad')")
    .run(row.enrollment_id, row.lesson_episode_id), /same-tenant/);
  assert.throws(() => f.raw.prepare("UPDATE academy_lesson_notes SET note_text=?,version=version+1 WHERE id=?").run("x".repeat(10_001), row.id), /CHECK constraint/);
});
