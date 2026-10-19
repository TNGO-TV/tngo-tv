import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";
import * as schema from "../lib/server/odoo-catalog-schema.js";
import { seedPublishedPaidCourseWithCommerce } from "./support/academy-commerce-fixture.mjs";
import { odooD1Stubs } from "./helpers/odoo-d1-stubs.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier))
    .map(node => node.getFullText(ast)).join("\n");
  const key = `__academy_odoo_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); }
  finally { delete globalThis[key]; }
}

function snapshot(sequence = 1, at = new Date().toISOString()) {
  return { schemaVersion: 1, sequence, state: {
    schemaVersion: 1, companyId: 1, websiteId: 1,
    catalog: { source: "odoo_native", updatedAt: at, company: { id: 1, name: "TNGo" }, courses: [
      { odoo_course_id: 11, title: "First Odoo course", course_type: "training", visibility: "public", enrollment_policy: "invite" },
      { odoo_course_id: 12, title: "Second Odoo course", course_type: "training", visibility: "public", enrollment_policy: "public" },
      { odoo_course_id: 13, title: "PRIVATE SOURCE TITLE", course_type: "training", visibility: "members", enrollment_policy: "invite" },
    ] }, mappings: [], lastSync: { at, ok: true, code: "SYNCED", courseCount: 3 },
  } };
}

async function fixture(t) {
  const raw = new DatabaseSync(":memory:"); t.after(() => raw.close()); raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url))).filter(name => /^\d.*\.sql$/.test(name)).sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  seedPublishedPaidCourseWithCommerce(raw);
  raw.exec(`INSERT INTO programmes (id,organization_id,channel_id,slug,title,classification,created_by)
    VALUES ('draft-course','org_tngo','stripe_academy_channel','draft-course','Private draft course','education','owner@tngo.test');
    INSERT INTO academy_courses (programme_id,organization_id,academy_channel_id,instructor_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by)
    VALUES ('draft-course','org_tngo','stripe_academy_channel','stripe_instructor_channel','draft-course-key','${"d".repeat(64)}','owner@tngo.test','owner@tngo.test');`);
  let current = snapshot(); let readError = false; let reads = 0; let beforeWrite;
  const bucket = { async get() {
    reads++;
    if (readError) throw new Error("private provider error");
    if (!current) return null;
    const copy = structuredClone(current);
    return { size: JSON.stringify(copy).length, etag: `etag-${copy.sequence}`, uploaded: new Date(), json: async () => copy };
  }, async put() { assert.fail("owner attachment must never change the bridge snapshot"); } };
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { success: true, results: raw.prepare(this.sql).all(...this.args) }; }
    async run() {
      if (beforeWrite && /^INSERT INTO academy_odoo_links/.test(this.sql.trim())) { const callback = beforeWrite; beforeWrite = undefined; callback(); }
      return { success: true, meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = { prepare: sql => new Statement(sql) };
  let user = { email: "owner@tngo.test", accountUserId: "owner-account" }; let ownerAllowed = true;
  const ownerIdentityAllowed = (email, account) => ownerAllowed && user?.email === email && user?.accountUserId === account;
  const helpers = await load("lib/server/request.ts", { getCustomerContext: () => ({ user }) });
  const bounded = await load("lib/server/brand-studio.ts");
  const academy = { ...await load("lib/server/academy-studio.ts", { ...helpers, getD1: () => db, ownerIdentityAllowed,
    BrandStudioInputError: bounded.BrandStudioInputError, readBoundedJson: bounded.readBoundedJson }),
    AcademyStudioInputError: bounded.BrandStudioInputError, readAcademyStudioJson: bounded.readBoundedJson };
  const access = await load("lib/server/academy-access.ts");
  const publicCourses = await load("lib/server/academy-public.ts", { getD1: () => db, ...access, ...odooD1Stubs, stripeTestConfigurationStatus: () => ({ checkoutConfigured: false }) });
  const store = await load("lib/server/odoo-catalog-store.ts", schema);
  const service = await load("lib/server/academy-odoo-links.ts", { ...schema, ...store, ...academy, ...publicCourses,
    getD1: () => db, ownerIdentityAllowed, env: { BUCKET: bucket } });
  const route = await load("app/api/academy-studio/courses/[courseId]/odoo/route.ts", { ...academy, ...service });
  const req = (method, input, headers = {}) => new Request("https://tngotv.com/api/academy-studio/courses/draft-course/odoo", {
    method, headers: { origin: "https://tngotv.com", "content-type": "application/json", ...headers },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const context = courseId => ({ params: Promise.resolve({ courseId }) });
  const owner = { actor: "owner@tngo.test", accountUserId: "owner-account", organizationId: "org_tngo" };
  return { raw, service, owner, get: (courseId = "draft-course") => route.GET(req("GET"), context(courseId)),
    put: (input = { odooCourseId: 11, expectedSequence: 1 }, courseId = "draft-course", headers) => route.PUT(req("PUT", input, headers), context(courseId)),
    setSnapshot: value => { current = value; }, snapshot: () => current, reads: () => reads,
    setReadError: () => { readError = true; }, setUser: value => { user = value; }, denyOwner: () => { ownerAllowed = false; },
    beforeWrite: callback => { beforeWrite = callback; },
  };
}
async function body(response, status = 200) { assert.equal(response.status, status, await response.clone().text()); return response.json(); }

test("owner attaches an existing source to a native draft with provenance and exact replay without any R2 write", async t => {
  const f = await fixture(t); const original = structuredClone(f.snapshot());
  const first = await body(await f.get());
  assert.equal(first.attachment, null); assert.equal(first.course.publicPath, null);
  assert.equal(first.course.studioPath, "/course-studio?course=draft-course");
  assert.equal(first.catalog.moduleReadiness, "unknown"); assert.equal(first.externalRecordPath, null);
  assert.deepEqual(first.sourceCourses.map(row => row.id), [11, 12]);
  const savedResponse = await f.put(); assert.equal(savedResponse.headers.get("cache-control"), "private, no-store");
  const saved = await body(savedResponse); assert.equal(saved.replayed, false);
  assert.equal(saved.attachment.origin, "owner"); assert.equal(saved.attachment.odooCourseId, 11); assert.equal(saved.attachment.status, "current");
  const row = f.raw.prepare("SELECT * FROM academy_odoo_links").get();
  assert.equal(row.created_by, "owner@tngo.test"); assert.equal(row.account_user_id, "owner-account");
  assert.equal(row.company_id, 1); assert.equal(row.website_id, 1); assert.equal(row.snapshot_sequence, 1);
  const replay = await body(await f.put()); assert.equal(replay.replayed, true);
  assert.deepEqual(replay.attachment, saved.attachment);
  assert.deepEqual(f.snapshot(), original);
  assert.equal(f.raw.prepare("SELECT status FROM academy_courses WHERE programme_id='draft-course'").get().status, "draft");
});

test("owner and same-origin checks deny signed-out, wrong-account and cross-origin calls before catalogue access", async t => {
  const f = await fixture(t);
  await body(await f.put(undefined, "draft-course", { origin: "https://other.example" }), 403);
  assert.equal(f.reads(), 0);
  f.denyOwner(); await body(await f.get(), 403); await body(await f.put(), 403);
  assert.equal(f.reads(), 0);
  f.setUser(null); await body(await f.get(), 401); await body(await f.put(), 401);
  assert.equal(f.reads(), 0);
});

test("strict input and route scope reject foreign targets and oversized bodies", async t => {
  const f = await fixture(t);
  for (const input of [null, [], {}, { odooCourseId: "11", expectedSequence: 1 }, { odooCourseId: 11, expectedSequence: 0 },
    { odooCourseId: 11, expectedSequence: 1, companyId: 3 }, { odooCourseId: 11, expectedSequence: 1, websiteId: 3 },
    { odooCourseId: 11, expectedSequence: 1, courseId: "another" }]) await body(await f.put(input), 400);
  await body(await f.put({ odooCourseId: 11, expectedSequence: 1, unexpected: "x".repeat(5000) }), 413);
  await body(await f.put(undefined, "unknown-course"), 404);
  for (const id of ["  draft-course", "draft-course?next=other", "draft/course", "draft\ncourse", "draft%20course", "a".repeat(201)]) {
    await body(await f.get(id), 404); await body(await f.put(undefined, id), 404);
  }
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_odoo_links").get().n, 0);
});

test("source existence, public metadata and exact observed snapshot sequence gate new attachments", async t => {
  const f = await fixture(t);
  assert.equal((await body(await f.put({ odooCourseId: 11, expectedSequence: 2 }), 409)).error, "ACADEMY_ODOO_SEQUENCE_CONFLICT");
  for (const odooCourseId of [13, 999]) {
    const response = await f.put({ odooCourseId, expectedSequence: 1 });
    assert.doesNotMatch(await response.clone().text(), /PRIVATE SOURCE TITLE/); await body(response, 404);
  }
  assert.doesNotMatch(JSON.stringify(await body(await f.get())), /PRIVATE SOURCE TITLE/);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_odoo_links").get().n, 0);
});

test("missing, stale, failed-refresh, invalid and unavailable catalogue states remain truthful and cannot attach", async t => {
  for (const kind of ["missing", "stale", "refresh_failed", "invalid", "unavailable"]) {
    const f = await fixture(t);
    if (kind === "missing") f.setSnapshot(null);
    if (kind === "stale") f.setSnapshot(snapshot(1, new Date(Date.now() - 90_000_000).toISOString()));
    if (kind === "refresh_failed") f.setSnapshot({ schemaVersion: 1, sequence: 1, state: { schemaVersion: 1, companyId: 1, websiteId: 1,
      catalog: null, mappings: [], lastSync: { at: new Date().toISOString(), ok: false, code: "CATALOG_UNAVAILABLE" } } });
    if (kind === "invalid") { const value = snapshot(); value.state.companyId = 3; f.setSnapshot(value); }
    if (kind === "unavailable") f.setReadError();
    const result = await body(await f.get()); assert.equal(result.catalog.status, kind); assert.deepEqual(result.sourceCourses, []);
    assert.equal(result.catalog.moduleReadiness, "unknown");
    assert.equal((await body(await f.put(), 409)).error, "ACADEMY_ODOO_CATALOG_UNAVAILABLE");
  }
});

test("local attachments are one-to-one and immutable, including concurrent competing inserts", async t => {
  const f = await fixture(t);
  await body(await f.put());
  await body(await f.put({ odooCourseId: 12, expectedSequence: 1 }), 409);
  await body(await f.put(undefined, "stripe_paid_course"), 409);
  assert.throws(() => f.raw.exec("UPDATE academy_odoo_links SET odoo_course_id=12"), /immutable/);
  assert.throws(() => f.raw.exec("DELETE FROM academy_odoo_links"), /cannot be removed/);
  const race = await fixture(t);
  race.beforeWrite(() => race.raw.exec(`INSERT INTO academy_odoo_links
    (course_id,organization_id,odoo_course_id,snapshot_sequence,snapshot_updated_at,created_by,account_user_id)
    VALUES ('stripe_paid_course','org_tngo',11,1,'${new Date().toISOString()}','owner@tngo.test','owner-account')`));
  await body(await race.put(), 409);
  assert.equal(race.raw.prepare("SELECT course_id FROM academy_odoo_links").get().course_id, "stripe_paid_course");
});

test("machine-only mapping is read-only catalogue provenance and same-pair adoption preserves bridge sequence", async t => {
  const f = await fixture(t); const value = snapshot();
  value.state.mappings = [{ programmeId: "draft-course", odooCourseId: 11, companyId: 1, websiteId: 1 }]; f.setSnapshot(value);
  const original = structuredClone(value);
  const result = await body(await f.get());
  assert.deepEqual(result.attachment, { origin: "catalog", odooCourseId: 11, linkedSequence: null, linkedAt: null, status: "current" });
  await body(await f.put({ odooCourseId: 12, expectedSequence: 1 }), 409);
  const saved = await body(await f.put()); assert.equal(saved.attachment.origin, "owner");
  assert.deepEqual(f.snapshot(), original);
  const effective = await f.service.reconcileAcademyOdooLinks(value.state);
  assert.equal(effective.state.mappings.length, 1); assert.deepEqual(effective.conflicts, []);
});

test("machine/local collisions are denied initially and withheld on every later reconciliation without choosing precedence", async t => {
  const f = await fixture(t); const external = snapshot();
  external.state.mappings = [{ programmeId: "stripe_paid_course", odooCourseId: 11, companyId: 1, websiteId: 1 }]; f.setSnapshot(external);
  await body(await f.put(), 409);
  f.setSnapshot(snapshot()); await body(await f.put());
  external.sequence = 2; f.setSnapshot(external);
  const result = await body(await f.get()); assert.equal(result.attachment.status, "mapping_conflict");
  const effective = await f.service.reconcileAcademyOdooLinks(external.state);
  assert.deepEqual(effective.state.mappings, []); assert.equal(effective.conflicts.length, 2);
  assert.deepEqual(external.state.mappings, [{ programmeId: "stripe_paid_course", odooCourseId: 11, companyId: 1, websiteId: 1 }]);
  await body(await f.put(), 409);
});

test("attachment reconciles missing/restricted sources and preserves replay without publishing or inventing links", async t => {
  const f = await fixture(t); await body(await f.put());
  const missing = snapshot(2); missing.state.catalog.courses = missing.state.catalog.courses.filter(row => row.odoo_course_id !== 11);
  missing.state.lastSync.courseCount = 2; f.setSnapshot(missing);
  assert.equal((await body(await f.get())).attachment.status, "source_missing");
  assert.equal((await body(await f.put())).replayed, true);
  const restricted = snapshot(3); restricted.state.catalog.courses[0].visibility = "members"; restricted.state.catalog.courses[0].title = "NEW PRIVATE TITLE"; f.setSnapshot(restricted);
  const result = await body(await f.get()); assert.equal(result.attachment.status, "restricted");
  assert.doesNotMatch(JSON.stringify(result), /NEW PRIVATE TITLE/); assert.equal(result.externalRecordPath, null);
});

test("a concurrent machine snapshot change is exposed after the D1 write and both conflicting mappings are withheld", async t => {
  const f = await fixture(t);
  const changed = snapshot(2);
  changed.state.mappings = [{ programmeId: "stripe_paid_course", odooCourseId: 11, companyId: 1, websiteId: 1 }];
  f.beforeWrite(() => f.setSnapshot(changed));
  const result = await body(await f.put());
  assert.equal(result.attachment.status, "mapping_conflict");
  assert.equal(result.attachment.linkedSequence, 1);
  assert.equal(result.catalog.sequence, 2);
  assert.deepEqual((await f.service.reconcileAcademyOdooLinks(changed.state)).state.mappings, []);
  assert.equal(f.raw.prepare("SELECT status FROM academy_courses WHERE programme_id='draft-course'").get().status, "draft");
});

test("native publication reader governs open paths and draft/owner withdrawal is rechecked inside mutation", async t => {
  const f = await fixture(t);
  assert.equal((await body(await f.get("stripe_paid_course"))).course.publicPath, "/academy/courses/stripe-paid-course");
  f.raw.exec("UPDATE programmes SET rights_confirmed=0,version=version+1 WHERE id='stripe_paid_course'");
  assert.equal((await body(await f.get("stripe_paid_course"))).course.publicPath, null);
  for (const sql of ["UPDATE academy_courses SET status='archived',archived_at=CURRENT_TIMESTAMP,archived_by='owner@tngo.test',version=version+1,updated_by='owner@tngo.test' WHERE programme_id='draft-course'",
    "UPDATE organization_memberships SET status='inactive' WHERE user_email='owner@tngo.test'"]) {
    const fresh = await fixture(t); fresh.beforeWrite(() => fresh.raw.exec(sql));
    await body(await fresh.put(), 404);
    assert.equal(fresh.raw.prepare("SELECT count(*) AS n FROM academy_odoo_links").get().n, 0);
  }
});

test("bounded source options disclose truncation and retain a selected late source", async t => {
  const f = await fixture(t); const value = snapshot();
  value.state.catalog.courses = Array.from({ length: 110 }, (_, index) => ({ odoo_course_id: index + 1, title: `Source ${index + 1}`,
    course_type: "training", visibility: "public", enrollment_policy: "invite" })); value.state.lastSync.courseCount = 110;
  f.setSnapshot(value); await body(await f.put({ odooCourseId: 110, expectedSequence: 1 }));
  const result = await body(await f.get()); assert.equal(result.sourceCourses.length, 100); assert.equal(result.sourceCourseCount, 110);
  assert.equal(result.sourceCoursesTruncated, true); assert.ok(result.sourceCourses.some(row => row.id === 110));
});

test("source choices omit records already claimed by other owner or machine associations", async t => {
  const f = await fixture(t);
  await body(await f.put(undefined, "stripe_paid_course"));
  const external = snapshot(2);
  external.state.mappings = [{ programmeId: "another-native-course", odooCourseId: 12, companyId: 1, websiteId: 1 }];
  f.setSnapshot(external);
  const draft = await body(await f.get());
  assert.deepEqual(draft.sourceCourses, []); assert.equal(draft.sourceCourseCount, 0);
  const linked = await body(await f.get("stripe_paid_course"));
  assert.deepEqual(linked.sourceCourses.map(row => row.id), [11]);
});

test("schema refuses foreign company/site and direct attachment outside course/owner scope", async t => {
  const f = await fixture(t);
  const sql = `INSERT INTO academy_odoo_links (course_id,organization_id,company_id,website_id,odoo_course_id,snapshot_sequence,snapshot_updated_at,created_by,account_user_id)
    VALUES ('draft-course','org_tngo',?,?,11,1,'2026-10-07T00:00:00.000Z',?,'owner-account')`;
  assert.throws(() => f.raw.prepare(sql).run(3, 1, "owner@tngo.test"), /CHECK constraint/);
  assert.throws(() => f.raw.prepare(sql).run(1, 3, "owner@tngo.test"), /CHECK constraint/);
  assert.throws(() => f.raw.prepare(sql).run(1, 1, "outsider@example.test"), /active owner/);
  await assert.rejects(() => f.service.getAcademyOdooAttachment({ ...f.owner, organizationId: "other" }, "draft-course"), error => error.status === 403);
});
