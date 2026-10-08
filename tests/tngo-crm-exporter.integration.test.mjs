import assert from 'node:assert/strict';
import { createHash, timingSafeEqual } from 'node:crypto';
import test from 'node:test';
import { createBridgeClient } from '../integrations/odoo-candidate/bridge-service/client.js';
import { createEnquiryBridge } from '../integrations/odoo-candidate/bridge-service/enquiries.js';
import { createCrmExporter } from '../integrations/odoo-candidate/crm-service/index.js';
import { createCrmClient } from '../integrations/odoo-candidate/crm-service/client.js';
import { snapshot } from '../integrations/odoo-candidate/crm-service/enquiry-snapshot.js';
import { validEntryUpdate } from '../integrations/odoo-candidate/crm-service/journal.js';
import { createCommittedEnquirySource } from '../lib/server/odoo-enquiry-source/index.js';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testDomain, testRequest, testRouting } from './helpers/tngo-enquiry-fixture.mjs';

const secret = 'd'.repeat(64);
const hash = value => createHash('sha256').update(value).digest('hex');
// These are fixture-only destinations matching the intended mapping; no native
// installation or pipeline verification is implied by this synthetic receipt.
const routing = { schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
  verifiedAt: '2026-01-01T00:00:00.000Z', evidenceSha256: 'f'.repeat(64), routes: [
    { routeId: 'tngo.creator', teamId: 4, stageId: 5 },
    { routeId: 'tngo.teaching', teamId: 5, stageId: 10 },
    { routeId: 'tngo.advertising', teamId: 6, stageId: 15 },
    { routeId: 'tngo.brand', teamId: 6, stageId: 15 },
  ] };

async function fixture(t) {
  const f = await createTngoEnquiryFixture(t, { routing });
  const entries = new Map(), rows = [], appCalls = [], nativeCalls = [], creates = [];
  const state = { locked: false, writes: 0, failWriteBefore: -1, failWriteAfter: -1, findFailures: 0,
    createOutcome: 'normal', dropAckBefore: null, dropAckAfter: null, wrongTeamCompany: false, wrongStageTeam: false };
  const store = { async withLock(operation) {
    assert.equal(state.locked, false); state.locked = true;
    try { return await operation({
      async read(key) { assert.equal(state.locked, true); return structuredClone(entries.get(key) ?? null); },
      async write(key, value) {
        assert.equal(state.locked, true); assert.equal(validEntryUpdate(entries.get(key) ?? null, value), true);
        state.writes++;
        if (state.writes === state.failWriteBefore) throw new Error('Synthetic journal write failed');
        entries.set(key, structuredClone(value));
        if (state.writes === state.failWriteAfter) throw new Error('Synthetic durable write response lost');
      },
    }); } finally { state.locked = false; }
  } };
  const env = { ...f.env, TNGO_ODOO_CRM_TOKEN: secret };
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const delivery = await load('lib/server/odoo-enquiry-delivery.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const reconciliation = await load('lib/server/odoo-enquiry-reconciliation.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const getD1 = () => ({ withSession(hint) { assert.equal(hint, 'first-primary'); return f.db; } });
  const requireStudioOwner = async (request, options = {}) => {
    if (options.sameOrigin) {
      const rejected = testRequest.requireSameOrigin(request); if (rejected) return { response: rejected };
    }
    return { organizationId: 'org_tngo', actor: 'owner@example.invalid' };
  };
  const dependencies = { env, getD1, requireStudioOwner, ...auth, ...body, ...delivery, ...reconciliation, ...testRequest, ...testRouting };
  const internal = await load('app/api/internal/odoo/enquiries/route.ts', dependencies);
  const owner = await load('app/api/studio/odoo-enquiries/reconciliation/route.ts', dependencies);
  const moderation = await load('app/api/studio/brand-enquiries/[enquiryId]/route.ts', dependencies);
  const appFetch = async (url, options) => {
    assert.equal(url, 'https://tngotv.com/api/internal/odoo/enquiries');
    assert.equal(options.redirect, 'manual'); assert.equal(options.credentials, 'omit');
    const input = JSON.parse(options.body); appCalls.push(structuredClone(input));
    if (['read', 'read-reconciliation'].includes(input.operation)) assert.equal(state.locked, true, 'fresh app source is read under the single-writer lock');
    if (input.operation === state.dropAckBefore) { state.dropAckBefore = null; throw new Error('Synthetic acknowledgement transport failed before application'); }
    const response = await internal.POST(new Request(url, options));
    if (input.operation === state.dropAckAfter) { state.dropAckAfter = null; throw new Error('Synthetic acknowledgement response lost after application committed'); }
    return response;
  };
  const nativeFetch = async (url, options) => {
    assert.equal(new URL(url).origin, 'https://tngo-tv.odoo.com');
    const [, , , model, method] = new URL(url).pathname.split('/');
    const input = JSON.parse(options.body); nativeCalls.push({ model, method });
    assert.deepEqual(input.context.allowed_company_ids, [1]); assert.equal(input.context.active_test, false);
    assert.equal(input.context.mail_create_nosubscribe, true); assert.equal(input.context.mail_notify_force_send, false);
    if (model === 'res.company') return Response.json([{ id: 1 }]);
    if (model === 'crm.team') return Response.json(input.domain.find(item => item[0] === 'id')[2].map(id => ({ id,
      company_id: [state.wrongTeamCompany ? 2 : 1, 'Synthetic TNGo'], active: true })));
    if (model === 'crm.stage') return Response.json(input.domain.find(item => item[0] === 'id')[2].map(id => ({ id,
      team_ids: [state.wrongStageTeam ? 99 : routing.routes.find(route => route.stageId === id).teamId], is_won: false })));
    assert.equal(model, 'crm.lead'); assert.equal(state.locked, true);
    if (method === 'search_read') {
      if (state.findFailures > 0) { state.findFailures--; throw new Error('Synthetic lookup unavailable'); }
      const reference = input.domain.find(item => item[0] === 'x_tngo_enquiry_ref')[2];
      return Response.json(rows.filter(row => row.x_tngo_enquiry_ref === reference));
    }
    assert.equal(method, 'create'); assert.equal(input.vals_list.length, 1);
    const value = input.vals_list[0]; creates.push(structuredClone(value));
    assert.equal(entries.get(hash(value.x_tngo_enquiry_ref)).status, 'creating', 'durable creation checkpoint precedes provider create');
    if (state.createOutcome === 'rejected') throw new Error('Synthetic create outcome unknown with no visible lead');
    const id = 700 + creates.length;
    rows.push({ id, company_id: [1, 'Synthetic TNGo'], team_id: [value.team_id, 'Synthetic pipeline'], x_tngo_enquiry_ref: value.x_tngo_enquiry_ref, x_tngo_enquiry_hash: value.x_tngo_enquiry_hash });
    if (state.createOutcome === 'lost') throw new Error('Synthetic create response lost after remote record persisted');
    return Response.json([id]);
  };
  const client = createBridgeClient({ origin: 'https://tngotv.com', enquiriesToken: secret, routing, fetch: appFetch });
  const odooClient = createCrmClient({ apiKey: 'synthetic-fixture-only', routing, fetch: nativeFetch });
  const bridge = createEnquiryBridge({ client, crmStore: store, odooClient, routing });
  async function intake(intent = 'advertising') {
    const response = await f.post({ intent }); assert.equal(response.status, 201);
    const events = await client.nextEnquiries(); assert.equal(events.length, 1); return events[0];
  }
  const moderate = (event, status = 'reviewed') => moderation.PATCH(new Request(`https://tngotv.com/api/studio/brand-enquiries/${event.enquiryId}`, {
      method: 'PATCH', headers: { origin: 'https://tngotv.com', 'content-type': 'application/json' },
      body: JSON.stringify({ status, expectedVersion: event.version }),
    }), { params: Promise.resolve({ enquiryId: event.enquiryId }) });
  async function authorize(event, status = 'reviewed') {
    const response = await moderate(event, status);
    assert.equal(response.status, 200);
    const requested = await owner.POST(new Request('https://tngotv.com/api/studio/odoo-enquiries/reconciliation', {
      method: 'POST', headers: { origin: 'https://tngotv.com', 'content-type': 'application/json' },
      body: JSON.stringify({ eventId: event.id, expectedVersion: event.version + 1 }),
    }));
    assert.equal(requested.status, 200); return (await requested.json()).request;
  }
  return { ...f, env, state, entries, store, rows, appCalls, nativeCalls, creates, appFetch, nativeFetch, client, odooClient, bridge, intake, moderate, authorize, delivery, reconciliation };
}

test('actual app, bridge, exporter and native transport preserve each intent and its trusted company/team/stage mapping', async t => {
  for (const intent of ['creator', 'teaching', 'advertising', 'brand']) {
    const f = await fixture(t); const event = await f.intake(intent);
    assert.deepEqual(await f.bridge.run(), { ok: true, code: 'ENQUIRIES_PROCESSED', acknowledged: 1, created: 1, reconciled: 0, held: 0 });
    const route = routing.routes.find(route => route.routeId === `tngo.${intent}`);
    assert.equal(f.creates.length, 1);
    assert.deepEqual([f.creates[0].company_id, f.creates[0].team_id, f.creates[0].stage_id], [1, route.teamId, route.stageId]);
    assert.match(f.creates[0].description, new RegExp(`Route: tngo\\.${intent}`));
    assert.equal(f.creates[0].x_tngo_enquiry_ref, `org_tngo:enquiry:${event.enquiryId}`);
    assert.deepEqual(await f.client.nextEnquiries(), []);
    await f.bridge.run(); assert.equal(f.creates.length, 1); assert.equal(f.entries.size, 1);
    assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 1);
  }
});

test('a lost native create followed by actual owner review reconciles the original lead and marker', async t => {
  const f = await fixture(t); const event = await f.intake('creator'); f.state.createOutcome = 'lost';
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' });
  const key = hash(`org_tngo:enquiry:${event.enquiryId}`), original = structuredClone(f.rows[0]);
  assert.equal(f.entries.get(key).status, 'creating'); assert.equal(f.creates.length, 1);
  const request = await f.authorize(event);
  assert.deepEqual(await f.bridge.reconcile(), { ok: true, code: 'RECONCILIATIONS_PROCESSED', acknowledged: 1, existingLeads: 1, notCreated: 0, held: 0 });
  assert.deepEqual(f.rows, [original]); assert.equal(f.creates.length, 1);
  assert.equal(f.entries.get(key).status, 'complete'); assert.equal(f.entries.get(key).transitions[0].requestId, request.requestId);
  assert.equal(f.entries.get(key).fingerprint, original.x_tngo_enquiry_hash);
  assert.notEqual(f.entries.get(key).transitions[0].previousSourceSha256, original.x_tngo_enquiry_hash);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.reconciled'").get().n, 1);
  assert.deepEqual(await f.client.nextEnquiries(), []); assert.deepEqual(await f.client.nextReconciliations(), []);
});

test('lost acknowledgement before or after app commit remains replayable without another native lead', async t => {
  for (const property of ['dropAckBefore', 'dropAckAfter']) {
    const f = await fixture(t); const event = await f.intake(); f.state.createOutcome = 'lost';
    await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' }); const request = await f.authorize(event);
    f.state[property] = 'ack-reconciliation';
    await assert.rejects(f.bridge.reconcile(), { code: 'NETWORK_ERROR' });
    const finds = f.nativeCalls.filter(call => call.model === 'crm.lead').length;
    const before = structuredClone(f.entries.get(hash(`org_tngo:enquiry:${event.enquiryId}`)));
    await f.bridge.reconcile();
    assert.equal(f.creates.length, 1); assert.equal(f.nativeCalls.filter(call => call.model === 'crm.lead').length, finds);
    assert.deepEqual(f.entries.get(hash(`org_tngo:enquiry:${event.enquiryId}`)), before);
    const previousAck = f.appCalls.find(call => call.operation === 'ack-reconciliation');
    const receipt = Object.fromEntries(['sourceSha256', 'previousSourceSha256', 'previousFingerprint', 'currentFingerprint', 'outcome', 'leadId'].map(key => [key, previousAck[key]]));
    assert.deepEqual(await f.client.ackReconciliation(request, receipt), { acknowledged: true, replayed: true, outcome: 'existing_lead' });
    assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.reconciled'").get().n, 1);
  }
});

test('creating without a visible lead remains uncertain and held after review; an empty lookup never permits another create', async t => {
  const f = await fixture(t); const event = await f.intake(); f.state.createOutcome = 'rejected';
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' });
  await f.authorize(event); const before = structuredClone([...f.entries]);
  for (let attempt = 0; attempt < 2; attempt++) await assert.rejects(f.bridge.reconcile(), { code: 'RECONCILIATION_REQUIRED' });
  assert.equal(f.creates.length, 1); assert.equal(f.rows.length, 0); assert.deepEqual([...f.entries], before);
  assert.equal((await f.client.nextReconciliations()).length, 1); assert.deepEqual(await f.client.nextEnquiries(), []);
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
});

test('durable prepared evidence permits a no-create receipt followed by exactly one separately queued current-version creation', async t => {
  const f = await fixture(t); const event = await f.intake('teaching'); f.state.findFailures = 1;
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' });
  const key = hash(`org_tngo:enquiry:${event.enquiryId}`); assert.equal(f.entries.get(key).status, 'prepared'); assert.equal(f.creates.length, 0);
  await f.authorize(event);
  assert.deepEqual(await f.bridge.reconcile(), { ok: true, code: 'RECONCILIATIONS_PROCESSED', acknowledged: 1, existingLeads: 0, notCreated: 1, held: 0 });
  assert.equal(f.creates.length, 0); assert.equal(f.entries.get(key).transitions.length, 1);
  const retry = await f.client.nextEnquiries(); assert.equal(retry.length, 1); assert.equal(retry[0].version, 2); assert.notEqual(retry[0].id, event.id);
  assert.equal((await f.bridge.run()).created, 1); await f.bridge.run();
  assert.equal(f.creates.length, 1); assert.equal(f.rows.length, 1);
  assert.equal(f.rows[0].x_tngo_enquiry_hash, f.entries.get(key).transitions[0].currentFingerprint);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 1);
});

test('legacy journal entries reconcile the same stable identity and original fingerprint across moderation', async t => {
  for (const status of ['creating', 'complete']) {
    const f = await fixture(t); const event = await f.intake('brand');
    const read = await f.delivery.readOdooEnquiry(f.db, event.id, 1, f.allowedRouteIds);
    const marker = hash(JSON.stringify(snapshot(read.enquiry, event.enquiryId))), reference = `org_tngo:enquiry:${event.enquiryId}`, key = hash(reference);
    f.entries.set(key, { fingerprint: marker, status, ...(status === 'complete' ? { leadId: 799 } : {}) });
    f.rows.push({ id: 799, company_id: [1, 'Synthetic TNGo'], team_id: [6, 'Synthetic advertising pipeline'], x_tngo_enquiry_ref: reference, x_tngo_enquiry_hash: marker });
    await f.authorize(event); assert.equal((await f.bridge.reconcile()).existingLeads, 1);
    assert.equal(f.entries.size, 1); assert.equal(f.entries.get(key).fingerprint, marker); assert.equal(f.entries.get(key).leadId, 799);
    assert.equal(f.creates.length, 0); assert.equal(f.rows.length, 1);
  }
});

test('closed, spam or withdrawn consent after a request prevents exporter lookup and creation', async t => {
  for (const mutation of ["UPDATE brand_enquiries SET status='closed'", "UPDATE brand_enquiries SET status='spam'", 'UPDATE brand_enquiries SET consent_confirmed=0']) {
    const f = await fixture(t); const event = await f.intake(); f.state.findFailures = 1;
    await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' }); await f.authorize(event); f.raw.exec(mutation);
    const leadCalls = f.nativeCalls.filter(call => call.model === 'crm.lead').length;
    const result = await f.bridge.reconcile(); assert.equal(result.acknowledged, 0);
    assert.equal(f.nativeCalls.filter(call => call.model === 'crm.lead').length, leadCalls);
    assert.equal(f.creates.length, 0); assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
  }
});

test('configuration errors and native company/team/stage mismatch fail before any lead or app queue request', async t => {
  const f = await fixture(t); const source = { async get() { throw new Error('Source must not be read'); } };
  for (const invalid of [null, { ...routing, companyId: 2 }, { ...routing, routes: [{ routeId: 'manufacturer.private', teamId: 4, stageId: 5 }] },
    { ...routing, routes: [{ routeId: 'tngo.creator', teamId: 0, stageId: 5 }] }]) {
    assert.throws(() => createBridgeClient({ origin: 'https://tngotv.com', enquiriesToken: secret, routing: invalid, fetch: f.appFetch }), { code: 'ROUTING_UNAVAILABLE' });
    assert.throws(() => createCrmExporter({ source, store: f.store, client: f.odooClient, routing: invalid }), { code: 'ROUTING_UNAVAILABLE' });
  }
  assert.equal(f.appCalls.length, 0); assert.equal(f.nativeCalls.length, 0);
  for (const property of ['wrongTeamCompany', 'wrongStageTeam']) {
    f.state[property] = true;
    await assert.rejects(f.bridge.run(), { code: 'ROUTING_UNAVAILABLE' });
    await assert.rejects(f.bridge.reconcile(), { code: 'ROUTING_UNAVAILABLE' });
    assert.equal(f.appCalls.length, 0); assert.equal(f.nativeCalls.some(call => call.model === 'crm.lead'), false);
    f.state[property] = false;
  }
});

test('a private manufacturer record with forged export metadata remains excluded across the actual bridge', async t => {
  const f = await fixture(t); const now = new Date().toISOString();
  f.raw.prepare(`INSERT INTO brand_enquiries(id,public_reference,organization_id,channel_id,recipient_label,recipient_email,
    sender_name,reply_email,country,subject,message,message_sha256,create_idempotency_key,create_request_sha256,status,version,consent_confirmed,created_at,updated_at)
    VALUES('brand_enquiry_manufacturer','MANUFACTURER-TEST','org_tngo','channel_tngo_originals','Manufacturer contact','contact@example.invalid',
      'Synthetic Sender','sender@example.invalid','','Product question','Synthetic manufacturer enquiry.',?,'manufacturer-test-key',?,'new',1,1,?,?)`)
    .run('a'.repeat(64), 'b'.repeat(64), now, now);
  f.raw.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
    VALUES('outbox_tngo_enquiry_forged_manufacturer','org_tngo','tngo.enquiry.export','brand_enquiry','brand_enquiry_manufacturer',?,?,?)`)
    .run(JSON.stringify({ id: 'brand_enquiry_manufacturer', version: 1 }), now, now);
  assert.equal((await f.bridge.run()).acknowledged, 0); assert.equal((await f.bridge.reconcile()).acknowledged, 0);
  assert.equal(f.nativeCalls.some(call => call.model === 'crm.lead'), false); assert.equal(f.entries.size, 0);
  assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
});

test('failed and uncertain journal transition writes recover without a duplicate native lead', async t => {
  for (const property of ['failWriteBefore', 'failWriteAfter']) {
    const f = await fixture(t); const event = await f.intake(); f.state.createOutcome = 'lost';
    await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' }); await f.authorize(event);
    f.state[property] = f.state.writes + 1;
    await assert.rejects(f.bridge.reconcile(), { code: 'STORE_FAILED' });
    const before = f.entries.get(hash(`org_tngo:enquiry:${event.enquiryId}`));
    assert.equal(before.transitions?.length ?? 0, property === 'failWriteAfter' ? 1 : 0);
    assert.equal((await f.bridge.reconcile()).existingLeads, 1);
    assert.equal(f.creates.length, 1); assert.equal(f.rows.length, 1);
    assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.reconciled'").get().n, 1);
  }
});

test('a matching native reference in the wrong team stays held without a replacement or marker rewrite', async t => {
  const f = await fixture(t); const event = await f.intake('creator'); f.state.createOutcome = 'lost';
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' }); await f.authorize(event);
  f.rows[0].team_id = [6, 'Different advertising pipeline'];
  const before = structuredClone([...f.entries]), original = structuredClone(f.rows);
  await assert.rejects(f.bridge.reconcile(), { code: 'LEAD_MISMATCH' });
  assert.deepEqual([...f.entries], before); assert.deepEqual(f.rows, original); assert.equal(f.creates.length, 1);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.reconciled'").get().n, 0);
  assert.equal((await f.client.nextReconciliations()).length, 1);
});

test('pending reconciliation acknowledgement freezes further review until the original native lead is acknowledged', async t => {
  const f = await fixture(t); const event = await f.intake('creator'); f.state.createOutcome = 'lost';
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' }); await f.authorize(event);
  f.state.dropAckBefore = 'ack-reconciliation';
  await assert.rejects(f.bridge.reconcile(), { code: 'NETWORK_ERROR' });
  const key = hash(`org_tngo:enquiry:${event.enquiryId}`), entry = structuredClone(f.entries.get(key));
  assert.equal(entry.status, 'complete'); assert.equal(entry.transitions.length, 1);
  assert.equal(entry.transitions[0].outcome, 'existing_lead');
  const rows = structuredClone(f.rows), counts = f.counts();
  const current = f.raw.prepare('SELECT * FROM brand_enquiries WHERE id=?').get(event.enquiryId);
  const outbox = f.raw.prepare('SELECT * FROM outbox_events ORDER BY rowid').all();
  for (const status of ['reviewed', 'forwarded']) {
    const response = await f.moderate({ ...event, version: 2 }, status);
    assert.equal(response.status, 409); assert.equal((await response.json()).error, 'ENQUIRY_RECONCILIATION_PENDING');
    assert.deepEqual(f.counts(), counts);
    assert.deepEqual(f.raw.prepare('SELECT * FROM brand_enquiries WHERE id=?').get(event.enquiryId), current);
    assert.deepEqual(f.raw.prepare('SELECT * FROM outbox_events ORDER BY rowid').all(), outbox);
  }
  assert.equal((await f.bridge.reconcile()).existingLeads, 1);
  assert.deepEqual(f.entries.get(key), entry); assert.deepEqual(f.rows, rows); assert.equal(f.creates.length, 1);
  const forwarded = await f.moderate({ ...event, version: 2 }, 'forwarded');
  assert.equal(forwarded.status, 200); assert.equal((await forwarded.json()).enquiry.version, 3);
  assert.deepEqual(await f.client.nextEnquiries(), []); assert.deepEqual(await f.client.nextReconciliations(), []);
  assert.equal(f.creates.length, 1); assert.deepEqual(f.rows, rows);
});
