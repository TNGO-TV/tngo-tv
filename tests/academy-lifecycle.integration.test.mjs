import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import test from 'node:test';
import ts from 'typescript';
import { seedPublishedPaidCourseWithCommerce } from './support/academy-commerce-fixture.mjs';
import { odooD1Stubs } from "./helpers/odoo-d1-stubs.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier)).map(n => n.getFullText(ast)).join('\n');
  const key = `__lifecycle_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js + `\n//# sourceURL=${file}`).toString('base64')}`); } finally { delete globalThis[key]; }
}

// Identity and provider boundaries are fixtures; handlers, SQL, migrations and audit are real.
async function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys=ON');
  for (const name of (await readdir(new URL('../drizzle/', import.meta.url))).filter(n => /^\d.*\.sql$/.test(n)).sort()) raw.exec(await readFile(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  seedPublishedPaidCourseWithCommerce(raw);
  raw.exec("INSERT INTO channels (id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES ('cp3_subject','org_tngo','skills-and-training','CP3 subject','platform','verified','active')");
  raw.exec("INSERT INTO channel_hierarchy (id,organization_id,parent_channel_id,child_channel_id) VALUES ('cp3_hierarchy','org_tngo','stripe_academy_channel','cp3_subject')");
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { success: true, results: raw.prepare(this.sql).all(...this.args) }; }
    async run() { return { success: true, meta: raw.prepare(this.sql).run(...this.args) }; }
  }
  const db = { prepare: sql => new Statement(sql), async batch(statements) {
    raw.exec('BEGIN');
    try { const results = []; for (const s of statements) results.push(await s.run()); raw.exec('COMMIT'); return results; }
    catch (error) { raw.exec('ROLLBACK'); throw error; }
  } };
  let owner = true;
  const principal = () => ({ actor: 'owner@tngo.test', accountUserId: 'cp3-owner', organizationId: 'org_tngo', isOwner: owner, channels: [] });
  const apiError = (error, message, status = 400) => Response.json({ error, message }, { status });
  class InputError extends Error { constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; } }
  const deps = {
    getD1: () => db, ...await load('lib/domain/academy.ts'), apiError,
    sha256Hex: async value => createHash('sha256').update(value).digest('hex'),
    requestId: () => 'cp3-fixture-request', AcademyStudioInputError: InputError,
    academyStudioError: e => apiError(e.code || 'ERROR', e.message, e.status || 500),
    readAcademyStudioJson: request => request.json(),
    requireAcademyStudio: async () => ({ principal: principal(), response: null }),
    requireAcademyCourse: async (_request, id) => ({ principal: principal(), response: null, course: raw.prepare('SELECT programme_id AS programmeId, academy_channel_id AS academyChannelId, instructor_channel_id AS instructorChannelId, status, version FROM academy_courses WHERE programme_id=?').get(id) }),
    requireAcademyOwner: async () => owner ? { ...principal(), principal: principal(), response: null } : { response: apiError('FORBIDDEN', 'Owner required', 403) },
    stripeTestConfigurationStatus: () => ({ checkoutConfigured: true }),
    retrieveStripeTestObject: async path => { assert.equal(path, '/v1/account'); return { id: 'acct_cp3_fixture' }; },
  };
  Object.assign(deps, await load('lib/server/academy-workflow.ts', deps));
  const audit = await load('lib/server/brand-studio.ts', deps);
  deps.channelAuditStatement = audit.channelAuditStatement;
  const route = async (file, method, input, params = {}, key = 'cp3-request-123456') => {
    const handler = await load(file, deps);
    return handler[method](new Request('https://tngotv.com/cp3', { method, headers: { origin: 'https://tngotv.com', 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(input) }), { params: Promise.resolve(params) });
  };
  const publicData = await load('lib/server/academy-public.ts', { ...deps, ...odooD1Stubs, ...await load('lib/server/academy-access.ts') });
  return { raw, route, publicData, setOwner: value => { owner = value; } };
}

for (const accessModel of ['free', 'paid']) test(`CP3 ${accessModel}: create → resources/curriculum → requested changes → approval → explicit release`, async () => {
  const f = await fixture();
  const base = 'app/api/academy-studio/courses/';
  const ok = async (promise, status = 200) => { const response = await promise; const body = await response.json(); assert.equal(response.status, status, JSON.stringify(body)); return body; };
  try {
    const brief = { academyChannelId: 'cp3_subject', instructorChannelId: 'stripe_instructor_channel', title: `CP3 ${accessModel} fixture`, shortDescription: 'Isolated lifecycle fixture for course acceptance.', level: 'all_levels', accessModel, priceMinor: accessModel === 'paid' ? 2500 : 0, currency: 'USD' };
    const created = await ok(f.route(`${base}route.ts`, 'POST', brief), 201);
    const courseId = created.course.id;
    const params = { courseId };
    const state = () => f.raw.prepare('SELECT status,version FROM academy_courses WHERE programme_id=?').get(courseId);
    const call = (suffix, body, method = 'POST', key) => f.route(`${base}[courseId]/${suffix}route.ts`, method, body, params, key);
    const review = action => call('review/', { action, expectedVersion: state().version, notes: 'CP3 isolated editorial decision; no public content.' });
    const submit = () => call('submit/', { expectedVersion: state().version, rightsConfirmed: true });
    assert.equal((await ok(f.route(`${base}route.ts`, 'POST', brief))).replayed, true);
    assert.equal((await f.route(`${base}route.ts`, 'POST', { ...brief, title: 'Different title' })).status, 409);
    assert.equal(await f.publicData.getPublishedAcademyCourse(created.course.slug), null);
    assert.equal((await submit()).status, 409, 'incomplete brief cannot submit');
    await ok(call('', { ...brief, expectedVersion: state().version, description: 'A complete isolated fixture description for the CP3 course lifecycle.', outcomes: ['Understand the fixture lifecycle'], audience: 'Invited fixture learners', prerequisites: 'None', essentials: 'Fixture workbook', recommendedTools: 'Notebook', estimatedDurationMinutes: 5 }, 'PATCH'));
    const courseModule = (await ok(call('modules/', { title: 'Fixture module', expectedCourseVersion: state().version }, 'POST', 'cp3-module-123456'), 201)).module;
    const lesson = (await ok(call('lessons/', { moduleId: courseModule.id, title: 'Fixture lesson', lessonType: 'article', articleBody: 'Private CP3 lesson body.', durationMinutes: 5, expectedCourseVersion: state().version }, 'POST', 'cp3-lesson-123456'), 201)).lesson;
    await ok(f.route('app/api/academy-studio/lessons/[lessonId]/route.ts', 'PATCH', { expectedVersion: 1, expectedCourseVersion: state().version, status: 'ready' }, { lessonId: lesson.id }));
    await ok(submit());
    assert.equal(state().status, 'pending_review');
    const locked = JSON.parse(f.raw.prepare('SELECT review_snapshot_json AS json FROM academy_courses WHERE programme_id=?').get(courseId).json);
    assert.equal(locked.course.essentials, 'Fixture workbook');
    assert.equal(locked.modules[0].lessons[0].articleBody, 'Private CP3 lesson body.');
    assert.equal((await call('', { ...brief, expectedVersion: state().version }, 'PATCH')).status, 409);
    f.setOwner(false);
    for (const action of ['approve', 'request_changes', 'publish']) assert.equal((await review(action)).status, 403);
    f.setOwner(true);
    await ok(review('request_changes'));
    assert.equal(state().status, 'draft');
    await ok(submit());
    await ok(review('approve'));
    assert.equal(state().status, 'approved');
    assert.equal(await f.publicData.getPublishedAcademyCourse(created.course.slug), null, 'approval alone never publishes');
    if (accessModel === 'paid') {
      assert.equal((await review('publish')).status, 409, 'price-specific commerce activation required');
      await ok(call('commerce/', { action: 'activate', expectedCourseVersion: state().version }));
    }
    await ok(review('publish'));
    assert.equal(state().status, 'published');
    const published = await f.publicData.getPublishedAcademyCourse(created.course.slug);
    assert.ok(published);
    assert.ok(!JSON.stringify(published).includes('Private CP3 lesson body.'), 'catalogue cannot expose article content');
    assert.equal((await review('publish')).status, 409, 'release cannot replay as a second publication');
    const policy = f.raw.prepare('SELECT automatic_publish,automatic_syndication FROM academy_courses WHERE programme_id=?').get(courseId);
    assert.deepEqual({ ...policy }, { automatic_publish: 0, automatic_syndication: 0 });
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events WHERE entity_id=? AND action='academy.course.published'").get(courseId).n, 1);
  } finally { f.raw.close(); }
});
