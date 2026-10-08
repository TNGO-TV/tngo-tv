import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createBridgeClient } from './client.js';
import { createCatalogPusher } from './catalog.js';
import { createEnquiryBridge } from './enquiries.js';
import { createCrmClient } from '../crm-service/client.js';

// The candidate defaults to this actual repository; missing imports fail the suite.
// An explicit test checkout override remains available for isolated CI use.
const explicitApp = Object.hasOwn(process.env, 'TNGO_TEST_APP_DIR');
if (explicitApp && !process.env.TNGO_TEST_APP_DIR) throw new Error('TNGO_TEST_APP_DIR must name the application checkout.');
const app = explicitApp ? pathToFileURL(path.resolve(process.env.TNGO_TEST_APP_DIR) + path.sep)
  : new URL('../../../', import.meta.url);
const options = {};
const fixture = await import(new URL('tests/helpers/tngo-enquiry-fixture.mjs', app));
const schema = await import(new URL('lib/server/odoo-catalog-schema.js', app));
const source = await import(new URL('lib/server/odoo-enquiry-source/index.js', app));
const load = fixture.loadTngoTestModule;
const routing = fixture.SYNTHETIC_ROUTING;
const origin = 'https://tngo.tv', catalogToken = 'a'.repeat(64), enquiriesToken = 'b'.repeat(64);

function journal() {
  let state = null;
  return { read: async () => structuredClone(state), async transaction(operation) {
    return operation({ read: this.read, write: async value => { state = structuredClone(value); } });
  } };
}
function bucketFixture() {
  let stored = null, version = 0;
  return { puts: 0, data: () => stored && JSON.parse(stored.text),
    async get(key) {
      assert.equal(key, 'integrations/odoo/catalog-state.json');
      if (!stored) return null;
      const object = { ...stored };
      return { etag: object.etag, size: Buffer.byteLength(object.text), uploaded: object.uploaded, json: async () => JSON.parse(object.text) };
    },
    async put(key, text, condition) {
      assert.equal(key, 'integrations/odoo/catalog-state.json');
      const matches = condition.onlyIf.etagMatches;
      const absent = condition.onlyIf instanceof Headers && condition.onlyIf.get('if-none-match') === '*';
      assert.ok(matches || absent, 'actual app handler must use conditional storage writes');
      if ((matches && matches !== stored?.etag) || (absent && stored)) return null;
      this.puts++; stored = { text, etag: `synthetic-${++version}`, uploaded: new Date() };
      return { etag: stored.etag };
    },
  };
}
function catalogState() {
  const at = new Date().toISOString();
  return { schemaVersion: 1, companyId: 1, websiteId: 1,
    catalog: { source: 'odoo_native', updatedAt: at, company: { id: 1, name: 'Synthetic TNGo' }, courses: [
      { odoo_course_id: 11, title: 'Synthetic course', course_type: 'training', visibility: 'members', enrollment_policy: 'invite' },
    ] }, mappings: [{ programmeId: 'synthetic_course', odooCourseId: 11, companyId: 1, websiteId: 1 }], lastSync: { at, ok: true, code: 'SYNCED', courseCount: 1 } };
}

async function catalogApp() {
  const bucket = bucketFixture();
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const store = await load('lib/server/odoo-catalog-store.ts', schema);
  const route = await load('app/api/internal/odoo/catalog/route.ts', {
    env: { BUCKET: bucket, TNGO_ODOO_CATALOG_TOKEN: catalogToken }, ...auth, ...body, ...schema, ...store,
  });
  return { bucket, route };
}

test('real catalogue pusher/client/app handler agree on storage, exact retry and stale-source errors', options, async () => {
  const f = await catalogApp(), store = journal();
  const captured = catalogState(); let sourceReads = 0, dropResponse = true;
  const client = createBridgeClient({ origin, catalogToken, fetch: async (url, init) => {
    assert.equal(url, `${origin}/api/internal/odoo/catalog`);
    const response = await f.route.POST(new Request(url, init));
    if (dropResponse) { dropResponse = false; assert.equal(response.status, 200); throw new Error('Synthetic lost response after app commit'); }
    return response;
  } });
  const pusher = createCatalogPusher({ origin, client, journalStore: store, sourceStore: { read: async () => { sourceReads++; return captured; } } });
  await assert.rejects(pusher.push(), { code: 'NETWORK_ERROR' });
  assert.equal(f.bucket.puts, 1); assert.ok((await store.read()).pending);
  assert.equal((await pusher.push()).code, 'REPLAYED');
  assert.equal(sourceReads, 1); assert.equal(f.bucket.puts, 1); assert.deepEqual(f.bucket.data().state, captured);
  const absent = { schemaVersion: 1, companyId: 1, websiteId: 1, catalog: null, mappings: [], lastSync: null };
  await assert.rejects(client.pushCatalog({ schemaVersion: 1, sequence: 2, state: absent }), { code: 'STALE_SNAPSHOT' });
  const invalid = { ...captured, companyId: 2 };
  await assert.rejects(client.pushCatalog({ schemaVersion: 1, sequence: 2, state: invalid }), { code: 'INVALID_SNAPSHOT' });
  assert.equal(f.bucket.puts, 1);
});

async function crmApp(t) {
  const appFixture = await fixture.createTngoEnquiryFixture(t);
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const delivery = await load('lib/server/odoo-enquiry-delivery.ts', { ...source, ...fixture.testCrypto, ...fixture.testDomain });
  const reconciliation = await load('lib/server/odoo-enquiry-reconciliation.ts', { ...source, ...fixture.testCrypto, ...fixture.testDomain });
  const env = { TNGO_ODOO_CRM_TOKEN: enquiriesToken, TNGO_ODOO_CRM_ROUTES_JSON: JSON.stringify(routing) };
  const route = await load('app/api/internal/odoo/enquiries/route.ts', {
    env, ...auth, ...body, ...delivery, ...reconciliation, ...fixture.testRouting, apiError: fixture.testRequest.apiError, getD1: () => appFixture.db,
  });
  let locked = false;
  const ledger = new Map(), leadRows = [], calls = [], observed = { lastRead: null, lastAck: null, createCalls: 0, changeBeforeAck: false, dropAck: false, holdFirstAfterNext: false };
  const crmStore = { async withLock(operation) {
    assert.equal(locked, false); locked = true;
    try { return await operation({ read: async key => structuredClone(ledger.get(key) ?? null), write: async (key, value) => { ledger.set(key, structuredClone(value)); } }); }
    finally { locked = false; }
  } };
  const client = createBridgeClient({ origin, enquiriesToken, routing, fetch: async (url, init) => {
    assert.equal(url, `${origin}/api/internal/odoo/enquiries`);
    const input = JSON.parse(init.body); calls.push(input.operation);
    if (input.operation === 'read') assert.equal(locked, true, 'worker must read source inside the existing export journal lock');
    if (input.operation === 'ack') {
      assert.equal([...ledger.values()][0]?.status, 'complete', 'ack must follow durable verified export');
      observed.lastAck = input;
      if (observed.changeBeforeAck) appFixture.raw.exec("UPDATE brand_enquiries SET version=2");
    }
    const response = await route.POST(new Request(url, init));
    if (input.operation === 'next' && observed.holdFirstAfterNext && response.ok) {
      const pending = await response.clone().json();
      assert.equal(pending.events.length, 2);
      appFixture.raw.prepare("UPDATE brand_enquiries SET status='closed' WHERE id=?").run(pending.events[0].enquiryId);
      observed.holdFirstAfterNext = false;
    }
    if (input.operation === 'read' && response.ok) observed.lastRead = await response.clone().json();
    if (input.operation === 'ack' && observed.dropAck) { observed.dropAck = false; assert.equal(response.status, 200); throw new Error('Synthetic lost ack response'); }
    return response;
  } });
  // Execute the actual fixed Odoo client too, with a synthetic in-memory provider.
  const odooClient = createCrmClient({ apiKey: 'synthetic-odoo-key', routing, fetch: async (url, init) => {
    assert.equal(init.redirect, 'manual');
    const payload = JSON.parse(init.body);
    assert.deepEqual(payload.context.allowed_company_ids, [1]);
    if (url.endsWith('/res.company/search_read')) return Response.json([{ id: 1 }]);
    if (url.endsWith('/crm.team/search_read')) return Response.json(payload.domain[0][2].map(id => ({ id, company_id: [1, 'Synthetic TNGo'], active: true })));
    if (url.endsWith('/crm.stage/search_read')) return Response.json(payload.domain[0][2].map(id => ({ id, team_ids: [routing.routes.find(route => route.stageId === id).teamId], is_won: false })));
    assert.equal(locked, true);
    if (url === 'https://tngo-tv.odoo.com/json/2/crm.lead/search_read') return Response.json(structuredClone(leadRows));
    assert.equal(url, 'https://tngo-tv.odoo.com/json/2/crm.lead/create');
    assert.equal(payload.vals_list.length, 1);
    const lead = payload.vals_list[0];
    const mapping = routing.routes.find(route => route.routeId === 'tngo.advertising');
    assert.equal(lead.company_id, 1); assert.equal(lead.team_id, mapping.teamId); assert.equal(lead.stage_id, mapping.stageId); assert.equal(lead.user_id, false);
    observed.createCalls++; leadRows.push({ id: 701, company_id: [1, 'Synthetic TNGo'], team_id: [lead.team_id, 'Synthetic route'], x_tngo_enquiry_ref: lead.x_tngo_enquiry_ref, x_tngo_enquiry_hash: lead.x_tngo_enquiry_hash });
    return Response.json([701]);
  } });
  return { ...appFixture, env, route, client, calls, ledger, observed, bridge: createEnquiryBridge({ client, crmStore, odooClient, routing }) };
}

test('real intake/app route/bridge/exporter/client complete one verified delivery with no duplicate export', options, async t => {
  const f = await crmApp(t);
  assert.equal((await f.post()).status, 201);
  assert.deepEqual(await f.bridge.run(), { ok: true, code: 'ENQUIRIES_PROCESSED', acknowledged: 1, created: 1, reconciled: 0, held: 0 });
  assert.deepEqual(f.calls, ['next', 'read', 'ack']); assert.equal(f.observed.createCalls, 1);
  assert.equal((await f.bridge.run()).acknowledged, 0); assert.equal(f.observed.createCalls, 1);
  assert.ok(f.raw.prepare("SELECT processed_at FROM outbox_events WHERE topic='tngo.enquiry.export'").get().processed_at);
  const audits = f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='odoo.enquiry.delivered'").all();
  assert.equal(audits.length, 1); assert.doesNotMatch(audits[0].payload_json, /Synthetic Person|synthetic@example|message|Bearer/);
  assert.doesNotMatch(JSON.stringify([...f.ledger]), /Synthetic Person|synthetic@example|message|Bearer/);
  await assert.rejects(f.client.ackEnquiry(f.observed.lastRead.event, { sourceSha256: f.observed.lastRead.sourceSha256, leadId: 702 }), { code: 'ACK_CONFLICT' });
});

test('real CRM error envelopes retain operational codes and denied auth never accesses source data', options, async t => {
  const f = await crmApp(t);
  const wrong = createBridgeClient({ origin, enquiriesToken: 'c'.repeat(64), routing, fetch: async (url, init) => f.route.POST(new Request(url, init)) });
  await assert.rejects(wrong.nextEnquiries(), { code: 'UNAUTHORIZED' });
  delete f.env.TNGO_ODOO_CRM_TOKEN;
  await assert.rejects(f.client.nextEnquiries(), { code: 'DELIVERY_UNAVAILABLE' });
  assert.equal(f.observed.createCalls, 0); assert.equal(f.ledger.size, 0);
});

test('a changed committed source prevents real app acknowledgement after an otherwise verified export', options, async t => {
  const f = await crmApp(t); assert.equal((await f.post()).status, 201);
  f.observed.changeBeforeAck = true;
  await assert.rejects(f.bridge.run(), { code: 'SOURCE_UNAVAILABLE' });
  assert.equal(f.observed.createCalls, 1);
  assert.equal(f.raw.prepare("SELECT processed_at FROM outbox_events WHERE topic='tngo.enquiry.export'").get().processed_at, null);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
});

test('an acknowledgement committed before a lost response is not exported again on the next pass', options, async t => {
  const f = await crmApp(t); assert.equal((await f.post()).status, 201);
  f.observed.dropAck = true;
  await assert.rejects(f.bridge.run(), { code: 'NETWORK_ERROR' });
  assert.equal((await f.bridge.run()).acknowledged, 0);
  assert.equal(f.observed.createCalls, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 1);
});

test('a real pending/read race holds the newly ineligible first enquiry and delivers the second', options, async t => {
  const f = await crmApp(t);
  assert.equal((await f.post()).status, 201);
  assert.equal((await f.post({ subject: 'Second synthetic advertising enquiry' }, 'synthetic-enquiry-key-0002')).status, 201);
  f.observed.holdFirstAfterNext = true;
  assert.deepEqual(await f.bridge.run(), { ok: true, code: 'ENQUIRIES_PROCESSED', acknowledged: 1, created: 1, reconciled: 0, held: 1 });
  assert.equal(f.observed.createCalls, 1); assert.equal(f.ledger.size, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM outbox_events WHERE topic='tngo.enquiry.export' AND processed_at IS NOT NULL").get().n, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 1);
});
