import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import ts from 'typescript';
import { createStudioTemplateDraft, listStudioTemplates } from '../lib/domain/studio-templates/index.js';

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getFullText(ast)).join('\n');
  const key = `__templates_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[key] = deps;
  const code = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`); } finally { delete globalThis[key]; }
}
async function fixture(t) {
  const raw = new DatabaseSync(':memory:'); t.after(() => raw.close()); raw.exec('PRAGMA foreign_keys=ON');
  for (const name of (await readdir(new URL('../drizzle/', import.meta.url))).filter(n => /^\d.*\.sql$/.test(n)).sort()) raw.exec(await readFile(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  raw.exec("INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform'); INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('subject','org_tngo','firearms-101','Firearms 101','platform','verified','active')");
  raw.exec("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('owner','org_tngo','owner@tngo.test','owner','active')");
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { return raw.prepare(this.sql).get(...this.args) ?? null; }
    async run() { return { success: true, meta: raw.prepare(this.sql).run(...this.args) }; }
  }
  let failAt = -1, denied = false;
  const db = { prepare: sql => new Statement(sql), async batch(statements) {
    raw.exec('BEGIN IMMEDIATE');
    try {
      const result = [];
      for (let i = 0; i < statements.length; i++) { if (i === failAt) throw new Error('Synthetic failure'); result.push(await statements[i].run()); }
      raw.exec('COMMIT'); return result;
    } catch (error) { raw.exec('ROLLBACK'); throw error; }
  } };
  class InputError extends Error { constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; } }
  const route = await load('app/api/academy-studio/courses/route.ts', {
    ...await load('lib/domain/academy.ts'), ...await load('lib/server/crypto.ts'), createStudioTemplateDraft, listStudioTemplates,
    getD1: () => db, AcademyStudioInputError: InputError, academyChannelAccessById: () => false,
    academyStudioError: e => Response.json({ error: e.code ?? 'FAILED' }, { status: e.status ?? 500 }),
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    readAcademyStudioJson: request => request.json(),
    requireAcademyStudio: async (_request, options) => {
      assert.equal(options.sameOrigin, true);
      return denied ? { response: new Response(null, { status: 403 }) } : { response: null, principal: { actor: 'owner@tngo.test', isOwner: true } };
    },
  });
  const payload = { academyChannelId: 'subject', title: 'A real learning draft', shortDescription: 'A clear learner-facing description of this course.', level: 'all_levels', accessModel: 'free', currency: 'USD' };
  return { raw, fail: i => { failAt = i; }, deny: () => { denied = true; }, create: (templateId, key = 'template-request-key-1234') => route.POST(new Request('https://tngo.tv/api/academy-studio/courses', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify({ ...payload, ...(templateId === undefined ? {} : { templateId }) }) })) };
}

for (const template of listStudioTemplates({ audience: 'academy' })) {
  test(`${template.id} creates only its four empty private modules and safely replays`, async t => {
    const f = await fixture(t);
    const response = await f.create(template.id); assert.equal(response.status, 201);
    const data = await response.json(); assert.equal(data.template.moduleCount, 4);
    const modules = f.raw.prepare('SELECT title,description,status,sort_order FROM academy_modules WHERE course_id=? ORDER BY sort_order').all(data.course.id);
    assert.deepEqual(modules.map(row => row.title), createStudioTemplateDraft(template.id).sections.map(section => section.title));
    assert.ok(modules.every(row => row.description === '' && row.status === 'draft'));
    assert.deepEqual(modules.map(row => row.sort_order), [10, 20, 30, 40]);
    const course = f.raw.prepare('SELECT status,automatic_publish,automatic_syndication,description,outcomes_json FROM academy_courses').get();
    assert.deepEqual({ ...course }, { status: 'draft', automatic_publish: 0, automatic_syndication: 0, description: '', outcomes_json: '[]' });
    assert.equal(f.raw.prepare('SELECT rights_confirmed FROM programmes').get().rights_confirmed, 0);
    for (const table of ['episodes', 'academy_lessons', 'academy_enrollments']) assert.equal(f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0);
    const replay = await f.create(template.id); assert.equal(replay.status, 200); assert.equal((await replay.json()).course.id, data.course.id);
    assert.equal(f.raw.prepare('SELECT count(*) AS n FROM academy_modules').get().n, 4);
    assert.equal((await f.create(template.id === 'academy-workshop' ? 'academy-programme' : 'academy-workshop')).status, 409);
  });
}
test('no template preserves existing empty curriculum and retry behavior', async t => {
  const f = await fixture(t); assert.equal((await f.create()).status, 201); assert.equal((await f.create()).status, 200);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM academy_modules').get().n, 0);
});
test('unknown, wrong-audience and malformed templates cannot create a course', async t => {
  const f = await fixture(t);
  for (const id of ['creator-pitch', 'brand-campaign', 'unknown', { id: 'academy-programme' }]) assert.equal((await f.create(id)).status, 400);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM programmes').get().n, 0);
});
test('module failure rolls back the entire course and retry can complete cleanly', async t => {
  const f = await fixture(t); f.fail(3); assert.equal((await f.create('academy-programme')).status, 500);
  for (const table of ['programmes', 'academy_courses', 'academy_modules']) assert.equal(f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0);
  f.fail(-1); assert.equal((await f.create('academy-programme')).status, 201);
});
test('existing account authorization is required before template creation', async t => {
  const f = await fixture(t); f.deny(); assert.equal((await f.create('academy-programme')).status, 403);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM programmes').get().n, 0);
});
