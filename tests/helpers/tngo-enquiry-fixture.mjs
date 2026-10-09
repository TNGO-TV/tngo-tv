import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const app = new URL('../../', import.meta.url);
const migrations = await Promise.all((await readdir(new URL('drizzle/', app))).filter(name => /^\d.*\.sql$/.test(name)).sort()
  .map(name => readFile(new URL(`drizzle/${name}`, app), 'utf8')));

export async function loadTngoTestModule(file, dependencies = {}) {
  const source = await readFile(new URL(file, app), 'utf8');
  // These bounded modules use static imports; resolve their trusted dependencies
  // explicitly so tests cannot load cloudflare:workers or a production DB binding.
  const body = source.replace(/^import\s[\s\S]*?;\s*$/gm, '');
  const token = `__tngo_enquiry_test_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[token] = dependencies;
  const code = `const {${Object.keys(dependencies).join(',')}}=globalThis[${JSON.stringify(token)}];\n${stripTypeScriptTypes(body, { mode: 'transform' })}`;
  try { return await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`); }
  finally { delete globalThis[token]; }
}

export const testDomain = await loadTngoTestModule('lib/domain/tngo-enquiries.ts');
export const testRouting = await loadTngoTestModule('lib/server/tngo-enquiry-routing.ts', testDomain);
// Synthetic native IDs deliberately differ from production evidence. No provider access.
export const SYNTHETIC_ROUTING = { schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
  verifiedAt: '2026-01-01T00:00:00.000Z', evidenceSha256: 'c'.repeat(64),
  routes: testDomain.TNGO_ENQUIRY_ROUTES.map((route, i) => ({ routeId: route.id, teamId: 104 + i, stageId: 205 + i })),
};
export const testCrypto = await loadTngoTestModule('lib/server/crypto.ts');
export const testRequest = await loadTngoTestModule('lib/server/request.ts', { getCustomerContext: () => null, getD1: () => { throw new Error('forbidden binding'); }, ...testCrypto });
export const TNGO_TEST_ENQUIRY = { intent: 'advertising', name: 'Synthetic Person', replyEmail: 'synthetic@example.invalid', country: '',
  subject: 'Synthetic advertising enquiry', message: 'A synthetic enquiry for a test only.', consentConfirmed: true, website: '' };
const TABLES = ['brand_enquiries', 'audit_events', 'tngo_enquiry_routing', 'outbox_events'];

export async function createTngoEnquiryFixture(t, { enabled = 'true', channel = true, migration = true, routing = SYNTHETIC_ROUTING } = {}) {
  const raw = new DatabaseSync(':memory:'); t.after(() => raw.close()); raw.exec('PRAGMA foreign_keys=ON');
  for (const sql of migrations) {
    if (!migration && sql.includes('CREATE TABLE `tngo_enquiry_routing`')) continue;
    raw.exec(sql);
  }
  raw.exec("INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','Synthetic TNGo','platform')");
  if (channel) raw.exec("INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('channel_tngo_originals','org_tngo','tngo-originals','Synthetic TNGo','platform','verified','active')");
  const control = { failAt: -1, skipAt: -1, hideReplayOnce: false, failReads: false, batchCalls: 0 };
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() {
      if (control.failReads) throw new Error('synthetic@example.invalid secret-token SQL exception');
      if (control.hideReplayOnce && this.sql.includes('AS recorded')) { control.hideReplayOnce = false; return null; }
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() { return { success: true, results: raw.prepare(this.sql).all(...this.args) }; }
    async run() {
      if (/^\s*SELECT/.test(this.sql)) return { success: true, meta: { changes: 0 }, results: raw.prepare(this.sql).all(...this.args) };
      return { success: true, meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = { withSession: constraint => { if (constraint !== 'first-primary') throw new Error('Primary read required'); return db; }, prepare: sql => new Statement(sql), async batch(statements) {
    control.batchCalls++; raw.exec('BEGIN IMMEDIATE');
    try {
      const results = [];
      for (let i = 0; i < statements.length; i++) {
        if (i === control.failAt) throw new Error('secret-token synthetic database failure');
        results.push(i === control.skipAt ? { success: true, meta: { changes: 0 } } : await statements[i].run());
      }
      raw.exec('COMMIT'); return results;
    } catch (error) { raw.exec('ROLLBACK'); throw error; }
  } };
  const helper = await loadTngoTestModule('lib/server/tngo-enquiries.ts', { getD1: () => db, ...testDomain, ...testCrypto, apiError: testRequest.apiError });
  const env = { TNGO_ODOO_CRM_INTAKE_ENABLED: enabled, TNGO_ODOO_CRM_ROUTES_JSON: routing === null ? undefined : JSON.stringify(routing) };
  const route = await loadTngoTestModule('app/api/v1/tngo-enquiries/route.ts', { env, ...testDomain, ...testRouting, ...helper, ...testRequest, testSiteEnquiryCrm: () => undefined, workerSettings: () => ({}), getD1: () => ({ withSession: () => db }) });
  const post = (changes = {}, key = 'synthetic-enquiry-key-0001', options = {}) => {
    const headers = { origin: 'https://tngotv.com', 'content-type': 'application/json', 'idempotency-key': key, 'cf-connecting-ip': '192.0.2.42', ...options.headers };
    return route.POST(new Request('https://tngotv.com/api/v1/tngo-enquiries', { method: 'POST', headers,
      body: options.body ?? JSON.stringify({ ...TNGO_TEST_ENQUIRY, ...changes }) }));
  };
  const counts = () => Object.fromEntries(TABLES.map(table => [table, raw.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count]));
  return { raw, db, control, env, route, post, counts, allowedRouteIds: testRouting.parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON)?.routes.map(route => route.routeId) ?? [] };
}
