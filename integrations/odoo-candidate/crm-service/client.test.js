import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrmClient } from './client.js';
import { routingFixture } from '../test-support/routing.js';

const SECRET = 'synthetic-key-only';
const reference = 'org_tngo:enquiry:synthetic-1';
const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const row = { id: 41, company_id: [1, 'TNGo'], team_id: [106, 'Synthetic advertising'], x_tngo_enquiry_ref: reference, x_tngo_enquiry_hash: 'a'.repeat(64) };
const values = { name: 'Synthetic', type: 'opportunity', contact_name: 'Synthetic', email_from: 'synthetic@example.test', description: '<p>Test</p>', company_id: 1, team_id: 106, stage_id: 206, user_id: false, x_tngo_enquiry_ref: reference, x_tngo_enquiry_hash: 'a'.repeat(64) };
function fixture(fetchImpl = async () => json([]), overrides = {}) {
  const calls = [], verificationCalls = [];
  return { calls, verificationCalls, client: createCrmClient({ routing: routingFixture, apiKey: SECRET, database: 'synthetic-db', fetch: async (...args) => {
    if (!args[0].includes('/crm.lead/')) {
      verificationCalls.push(args);
      if (args[0].includes('/res.company/')) return json([{ id: 1 }]);
      const ids = JSON.parse(args[1].body).domain[0][2];
      if (args[0].includes('/crm.team/')) return json(ids.map(id => ({ id, company_id: [1, 'TNGo'], active: true })));
      return json(ids.map(id => ({ id, team_ids: [routingFixture.routes.find(route => route.stageId === id).teamId], is_won: false })));
    }
    calls.push(args); return fetchImpl(...args);
  }, ...overrides }) };

}
function code(expected) { return error => {
  assert.equal(error.code, expected); assert.equal(error.message, expected);
  assert.ok(!JSON.stringify(error).includes(SECRET)); assert.ok(!error.stack.includes(SECRET));
  assert.equal(error.cause, undefined); return true;
}; }

test('search is fixed to reference/company including archived records with bounded results', async () => {
  const f = fixture(async () => json([{ ...row, email_from: 'private@example.test' }]));
  assert.deepEqual(await f.client.findByReference(reference, 'tngo.advertising'), [row]);
  const [url, options] = f.calls[0], body = JSON.parse(options.body);
  assert.equal(url, 'https://tngo-tv.odoo.com/json/2/crm.lead/search_read');
  assert.deepEqual(body.domain, [['company_id', '=', 1], ['x_tngo_enquiry_ref', '=', reference]]);
  assert.deepEqual(body.fields, ['id', 'company_id', 'team_id', 'x_tngo_enquiry_ref', 'x_tngo_enquiry_hash']);
  assert.equal(body.limit, 2); assert.equal(body.context.active_test, false);
  assert.deepEqual(body.context.allowed_company_ids, [1]);
  assert.equal(options.redirect, 'manual'); assert.equal(options.credentials, 'omit'); assert.equal(options.cache, 'no-store');
  assert.equal(options.headers.Authorization, `bearer ${SECRET}`);
  assert.equal(options.headers['X-Odoo-Database'], 'synthetic-db');
  assert.deepEqual(Object.keys(f.client), ['findByReference', 'createLead', 'verifyRouting']);
  assert.equal(JSON.stringify(f.client), '{}');
});

test('create uses only exact allowlist and configured scope with mail tracking disabled', async () => {
  const f = fixture(async () => json([41]));
  assert.equal(await f.client.createLead(values, 'tngo.advertising'), 41);
  assert.equal(f.calls[0][0], 'https://tngo-tv.odoo.com/json/2/crm.lead/create');
  const body = JSON.parse(f.calls[0][1].body);
  assert.deepEqual(body.vals_list, [values]);
  assert.equal(body.context.tracking_disable, true); assert.equal(body.context.mail_create_nosubscribe, true);
  assert.equal(body.context.mail_create_nolog, true); assert.equal(body.context.mail_notify_force_send, false);
  for (const change of [{ company_id: 2 }, { team_id: 7 }, { stage_id: 1 }, { user_id: 1 }, { type: 'lead' }, { partner_id: 999 }, { x_tngo_enquiry_hash: 'invalid' }]) {
    await assert.rejects(f.client.createLead({ ...values, ...change }, 'tngo.advertising'), code('INVALID_ARGUMENT'));
  }
  assert.equal(f.calls.length, 1);
});

test('server configuration cannot select arbitrary origin or RPC and validates credentials', async () => {
  for (const override of [{ origin: 'https://elsewhere.test' }, { companyId: 2 }, { apiKey: `${SECRET}\r\nExtra: header` }, { database: 'bad\nheader' }, { timeoutMs: 0 }, { maxResponseBytes: 0 }, { fetch: 'invalid' }]) {
    assert.throws(() => fixture(undefined, override), code('CONFIGURATION_ERROR'));
  }
  const f = fixture();
  await assert.rejects(f.client.findByReference({ domain: [] }), code('INVALID_ARGUMENT'));
  await assert.rejects(f.client.findByReference(reference, { context: {} }), code('INVALID_ARGUMENT'));
  await assert.rejects(f.client.createLead(values, {}), code('INVALID_ARGUMENT'));
  assert.equal(f.calls.length, 0);
});

test('redirects are blocked and error response bodies are never exposed', async () => {
  const f = fixture(async () => new Response(SECRET, { status: 302, headers: { location: 'https://elsewhere.test' } }));
  await assert.rejects(f.client.findByReference(reference, 'tngo.advertising'), code('REDIRECT_BLOCKED')); assert.equal(f.calls.length, 1);
  const g = fixture(async () => new Response(SECRET, { status: 500 }));
  await assert.rejects(g.client.findByReference(reference, 'tngo.advertising'), code('ODOO_FAILED'));
  const h = fixture(async () => { throw new Error(SECRET); });
  await assert.rejects(h.client.findByReference(reference, 'tngo.advertising'), code('ODOO_FAILED'));
});

test('response byte limits, malformed JSON and incorrect scopes fail closed', async () => {
  const f = fixture(async () => json([row]), { maxResponseBytes: 8 });
  await assert.rejects(f.client.findByReference(reference, 'tngo.advertising'), code('RESPONSE_TOO_LARGE'));
  const g = fixture(async () => new Response(SECRET, { headers: { 'content-type': 'application/json', 'content-length': '9999999' } }));
  await assert.rejects(g.client.findByReference(reference, 'tngo.advertising'), code('RESPONSE_TOO_LARGE'));
  const h = fixture(async () => new Response('{', { headers: { 'content-type': 'application/json' } }));
  await assert.rejects(h.client.findByReference(reference, 'tngo.advertising'), code('INVALID_RESPONSE'));
  for (const result of [[{ ...row, company_id: [2, 'Other'] }], [{ ...row, team_id: [107, 'Other team'] }], [{ ...row, team_id: false }], [{ ...row, x_tngo_enquiry_ref: 'other' }], [{ ...row, x_tngo_enquiry_hash: false }]]) {
    await assert.rejects(fixture(async () => json(result)).client.findByReference(reference, 'tngo.advertising'), code('LEAD_MISMATCH'));
  }
  for (const result of [41, [], [41, 42], [false]]) {
    await assert.rejects(fixture(async () => json(result)).client.createLead(values, 'tngo.advertising'), code('INVALID_RESPONSE'));
  }
});

test('timeout bounds an unresponsive transport and stalled response body without retry', async () => {
  const f = fixture(() => new Promise(() => {}), { timeoutMs: 10 });
  await assert.rejects(f.client.findByReference(reference, 'tngo.advertising'), code('TIMEOUT')); assert.equal(f.calls.length, 1);
  const g = fixture(async () => new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } }), { timeoutMs: 10 });
  await assert.rejects(g.client.findByReference(reference, 'tngo.advertising'), code('TIMEOUT')); assert.equal(g.calls.length, 1);
});

test('routing verification uses only native company, active team and exact non-won stage associations', async () => {
  const f = fixture();
  assert.deepEqual(await f.client.verifyRouting(), { verified: true, companyId: 1, routeCount: 4 });
  assert.equal(f.verificationCalls.length, 3);
  assert.deepEqual(f.verificationCalls.map(([url]) => url), [
    'https://tngo-tv.odoo.com/json/2/res.company/search_read',
    'https://tngo-tv.odoo.com/json/2/crm.team/search_read',
    'https://tngo-tv.odoo.com/json/2/crm.stage/search_read',
  ]);
  for (const [, options] of f.verificationCalls) {
    assert.equal(options.redirect, 'manual'); assert.equal(options.credentials, 'omit');
    assert.deepEqual(JSON.parse(options.body).context.allowed_company_ids, [1]);
  }
  assert.deepEqual(JSON.parse(f.verificationCalls[2][1].body).fields, ['id', 'team_ids', 'is_won']);
  await assert.rejects(f.client.verifyRouting({ companyId: 2 }), code('INVALID_ARGUMENT'));
});

test('all four create routes use configured IDs and freshly verify selected native ownership before writes', async () => {
  for (const route of routingFixture.routes) {
    const f = fixture(async () => json([41]));
    await f.client.createLead({ ...values, team_id: route.teamId, stage_id: route.stageId }, route.routeId);
    assert.equal(f.verificationCalls.length, 3);
    assert.deepEqual(JSON.parse(f.verificationCalls[1][1].body).domain[0][2], [route.teamId]);
    assert.deepEqual(JSON.parse(f.verificationCalls[2][1].body).domain[0][2], [route.stageId]);
    assert.equal(f.calls.length, 1);
  }
  for (const routing of [undefined, { ...routingFixture, companyId: 2 }, { ...routingFixture, routes: [] }]) {
    assert.throws(() => fixture(undefined, { routing }), code('ROUTING_UNAVAILABLE'));
  }
  const partial = { ...routingFixture, routes: [routingFixture.routes[0]] };
  const f = fixture(undefined, { routing: partial });
  await assert.rejects(f.client.createLead(values, 'tngo.advertising'), code('ROUTING_UNAVAILABLE'));
  await assert.rejects(f.client.createLead(values, 'manufacturer.any'), code('ROUTING_UNAVAILABLE'));
  assert.equal(f.calls.length, 0); assert.equal(f.verificationCalls.length, 0);
});

test('missing companies, inactive or foreign teams, won/global/foreign stages and metadata redirects never create', async () => {
  for (const corruption of ['company', 'inactive', 'foreign-team', 'won', 'global-stage', 'foreign-stage', 'extra-team', 'redirect']) {
    let creates = 0;
    const client = createCrmClient({ apiKey: SECRET, routing: routingFixture, fetch: async (url, options) => {
      if (url.includes('/crm.lead/')) { creates++; return json([41]); }
      if (corruption === 'redirect') return new Response(null, { status: 302, headers: { location: 'https://elsewhere.invalid' } });
      if (url.includes('/res.company/')) return json(corruption === 'company' ? [] : [{ id: 1 }]);
      const ids = JSON.parse(options.body).domain[0][2];
      if (url.includes('/crm.team/')) return json(ids.map(id => ({ id, company_id: [corruption === 'foreign-team' ? 2 : 1, 'Synthetic'], active: corruption !== 'inactive' })));
      return json(ids.map(id => ({ id, team_ids: corruption === 'global-stage' ? [] : corruption === 'extra-team' ? [106, 107] : [corruption === 'foreign-stage' ? 999 : 106], is_won: corruption === 'won' })));
    } });
    await assert.rejects(client.createLead(values, 'tngo.advertising'), code(corruption === 'redirect' ? 'REDIRECT_BLOCKED' : 'ROUTING_UNAVAILABLE'));
    assert.equal(creates, 0);
  }
});
