import assert from 'node:assert/strict';
import test from 'node:test';
import { createCommittedEnquirySource } from '../lib/server/odoo-enquiry-source/index.js';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testDomain, testRequest } from './helpers/tngo-enquiry-fixture.mjs';

async function fixture(t, options = {}) {
  const f = await createTngoEnquiryFixture(t, options);
  const auth = { organizationId: 'org_tngo', actor: 'owner@example.invalid', owner: true };
  let reads = 0;
  const route = await load('app/api/studio/brand-enquiries/[enquiryId]/route.ts', {
    ...testRequest,
    getD1: () => ({ withSession(hint) { assert.equal(hint, 'first-primary'); reads++; return f.db; } }),
    requireStudioOwner: async (request, options) => {
      assert.equal(options.sameOrigin, true);
      if (!auth.owner) return { response: testRequest.apiError('FORBIDDEN', 'Owner required.', 403) };
      const denied = testRequest.requireSameOrigin(request);
      return denied ? { response: denied } : auth;
    },
  });
  const delivery = await load('lib/server/odoo-enquiry-delivery.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const reconciliation = await load('lib/server/odoo-enquiry-reconciliation.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const patch = (id, body, options = {}) => route.PATCH(new Request('https://tngo.tv/api/studio/brand-enquiries/' + id, {
    method: 'PATCH', headers: { origin: 'https://tngo.tv', 'content-type': 'application/json', ...options.headers },
    body: options.rawBody ?? JSON.stringify(body),
  }), { params: Promise.resolve({ enquiryId: id }) });
  async function pending() {
    assert.equal((await f.post()).status, 201);
    const event = (await delivery.nextOdooEnquiries(f.db, f.allowedRouteIds)).events[0];
    return { event, ...await delivery.readOdooEnquiry(f.db, event.id, event.version, f.allowedRouteIds) };
  }
  const ack = item => delivery.acknowledgeOdooEnquiry(f.db, {
    eventId: item.event.id, expectedVersion: item.event.version, sourceSha256: item.sourceSha256, leadId: 701,
  }, f.allowedRouteIds);
  const requestReconciliation = (eventId, expectedVersion) => reconciliation.requestOdooEnquiryReconciliation(f.db,
    { eventId, expectedVersion }, auth.actor, f.allowedRouteIds);
  async function requested() {
    const item = await pending();
    assert.equal((await patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 })).status, 200);
    const accepted = await requestReconciliation(item.event.id, 2);
    const read = await reconciliation.readOdooEnquiryReconciliation(f.db, accepted.request.requestId, 2, f.allowedRouteIds);
    return { item, read };
  }
  async function acknowledgeReconciliation(read, outcome = 'existing_lead') {
    return reconciliation.acknowledgeOdooEnquiryReconciliation(f.db, {
      requestId: read.requestId, expectedVersion: read.event.version,
      sourceSha256: read.current.sourceSha256, previousSourceSha256: read.previous.sourceSha256,
      previousFingerprint: await reconciliation.crmEnquiryFingerprint(read.previous.enquiry),
      currentFingerprint: await reconciliation.crmEnquiryFingerprint(read.current.enquiry),
      outcome, leadId: outcome === 'existing_lead' ? 701 : null,
    }, f.allowedRouteIds);
  }
  return { ...f, auth, delivery, reconciliation, patch, pending, ack, requestReconciliation, requested, acknowledgeReconciliation, reads: () => reads };
}

function addManufacturerEnquiry(f) {
  f.raw.prepare(`INSERT INTO brand_enquiries(id,public_reference,organization_id,channel_id,recipient_label,recipient_email,
    sender_name,reply_email,country,subject,message,message_sha256,create_idempotency_key,create_request_sha256,status,version,consent_confirmed,created_at,updated_at)
    VALUES('brand_enquiry_manufacturer','MANUFACTURER-TEST','org_tngo','channel_tngo_originals','Manufacturer contact','contact@example.invalid',
      'Synthetic Sender','sender@example.invalid','','Product question','Synthetic manufacturer enquiry.',?,'manufacturer-test-key',?,'new',1,1,?,?)`)
    .run('a'.repeat(64), 'b'.repeat(64), new Date().toISOString(), new Date().toISOString());
}

test('actual review and forwarding retain old proof/outbox and report the reconciliation hold', async t => {
  const f = await fixture(t); const item = await f.pending();
  const evidenceBefore = {
    routing: f.raw.prepare('SELECT * FROM tngo_enquiry_routing').all(),
    events: f.raw.prepare('SELECT * FROM outbox_events').all(),
  };
  for (const [expectedVersion, status] of [[1, 'reviewed'], [2, 'forwarded']]) {
    const response = await f.patch(item.event.enquiryId, { status, expectedVersion });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { enquiry: {
      id: item.event.enquiryId, status, version: expectedVersion + 1, deliveryState: 'held_reconciliation_required',
    } });
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
    assert.deepEqual(await f.delivery.getOdooEnquiryQueueHealth(f.db, f.allowedRouteIds), { pendingEligible: 0, held: 1 });
    await assert.rejects(f.delivery.readOdooEnquiry(f.db, item.event.id, 1, f.allowedRouteIds), { code: 'SOURCE_UNAVAILABLE' });
    await assert.rejects(f.ack(item), { code: 'SOURCE_UNAVAILABLE' });
  }
  assert.deepEqual(f.raw.prepare('SELECT * FROM tngo_enquiry_routing').all(), evidenceBefore.routing);
  assert.deepEqual(f.raw.prepare('SELECT * FROM outbox_events').all(), evidenceBefore.events);
  const audits = f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='brand_enquiry.status_changed' ORDER BY rowid").all();
  assert.deepEqual(audits.map(row => JSON.parse(row.payload_json)), [
    { fromStatus: 'new', toStatus: 'reviewed', fromVersion: 1, toVersion: 2 },
    { fromStatus: 'reviewed', toStatus: 'forwarded', fromVersion: 2, toVersion: 3 },
  ]);
  assert.doesNotMatch(JSON.stringify(audits), /Synthetic Person|synthetic@example|sourceSha256|leadId/);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
  assert.equal(f.reads(), 2);
});

test('closed, spam and withdrawn consent stay blocked without new routing or delivery', async t => {
  for (const status of ['closed', 'spam', 'reviewed', 'forwarded']) {
    const f = await fixture(t); const item = await f.pending();
    if (status === 'reviewed' || status === 'forwarded') f.raw.exec('UPDATE brand_enquiries SET consent_confirmed=0');
    const response = await f.patch(item.event.enquiryId, { status, expectedVersion: 1 });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).enquiry.deliveryState, 'blocked');
    assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
    await assert.rejects(f.delivery.readOdooEnquiry(f.db, item.event.id, 1, f.allowedRouteIds), { code: 'SOURCE_UNAVAILABLE' });
    await assert.rejects(f.ack(item), { code: 'SOURCE_UNAVAILABLE' });
    assert.equal(f.counts().tngo_enquiry_routing, 1); assert.equal(f.counts().outbox_events, 1);
    assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
    assert.equal(f.raw.prepare('SELECT consent_confirmed FROM brand_enquiries').get().consent_confirmed, ['closed', 'spam'].includes(status) ? 1 : 0);
  }
});

test('damaged TNGo routing evidence still reports a hold without being recreated', async t => {
  const f = await fixture(t); const item = await f.pending();
  f.raw.exec('DELETE FROM tngo_enquiry_routing');
  const response = await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 });
  assert.equal(response.status, 200); assert.equal((await response.json()).enquiry.deliveryState, 'held_reconciliation_required');
  assert.equal(f.counts().tngo_enquiry_routing, 0);
  assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
});

test('manufacturer processing stays separate from TNGo export routing', async t => {
  const f = await fixture(t);
  addManufacturerEnquiry(f);
  const response = await f.patch('brand_enquiry_manufacturer', { status: 'forwarded', expectedVersion: 1 });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enquiry: {
    id: 'brand_enquiry_manufacturer', status: 'forwarded', version: 2, deliveryState: 'not_applicable',
  } });
  assert.equal(f.counts().tngo_enquiry_routing, 0); assert.equal(f.counts().outbox_events, 0);
});

test('manufacturer moderation remains available before the optional TNGo routing migration', async t => {
  const f = await fixture(t, { migration: false }); addManufacturerEnquiry(f);
  assert.equal(f.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tngo_enquiry_routing'").get(), undefined);
  const response = await f.patch('brand_enquiry_manufacturer', { status: 'reviewed', expectedVersion: 1 });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enquiry: {
    id: 'brand_enquiry_manufacturer', status: 'reviewed', version: 2, deliveryState: 'not_applicable',
  } });
  assert.deepEqual({ ...f.raw.prepare('SELECT status,version FROM brand_enquiries').get() }, { status: 'reviewed', version: 2 });
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='brand_enquiry.status_changed'").get().n, 1);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM outbox_events').get().n, 0);
});

test('malformed bodies, status/version coercion and company/routing injection fail before storage', async t => {
  const f = await fixture(t);
  for (const body of [null, [], 3, 'reviewed', {}, { status: null, expectedVersion: 1 }, { status: 1, expectedVersion: 1 },
    { status: ' reviewed ', expectedVersion: 1 }, { status: 'new', expectedVersion: 1 },
    ...['1', null, true, 0, -1, 1.5, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1].map(expectedVersion => ({ status: 'reviewed', expectedVersion })),
    ...['companyId', 'organizationId', 'routeId', 'leadId', 'sourceSha256', 'consentConfirmed'].map(key => ({ status: 'reviewed', expectedVersion: 1, [key]: 'injected' })),
  ]) assert.equal((await f.patch('guessed', body)).status, 400, JSON.stringify(body));
  assert.equal((await f.patch('guessed', {}, { rawBody: '{' })).status, 400);
  assert.equal(f.reads(), 0); assert.equal(f.control.batchCalls, 0);
});

test('owner, origin, organization and current version protect moderation', async t => {
  const f = await fixture(t); const item = await f.pending();
  const body = { status: 'reviewed', expectedVersion: 1 };
  f.auth.owner = false; assert.equal((await f.patch(item.event.enquiryId, body)).status, 403);
  f.auth.owner = true; assert.equal((await f.patch(item.event.enquiryId, body, { headers: { origin: 'https://foreign.invalid' } })).status, 403);
  assert.equal(f.reads(), 0);
  f.auth.organizationId = 'other'; assert.equal((await f.patch(item.event.enquiryId, body)).status, 404);
  f.auth.organizationId = 'org_tngo';
  assert.equal((await f.patch('brand_enquiry_missing', body)).status, 404);
  assert.equal((await f.patch(item.event.enquiryId, { ...body, expectedVersion: 2 })).status, 409);
  assert.equal((await f.patch(item.event.enquiryId, body)).status, 200);
  const counts = f.counts();
  assert.equal((await f.patch(item.event.enquiryId, body)).status, 409);
  assert.deepEqual(f.counts(), counts);
});

test('failed or suppressed audit/update writes cannot leave a partial moderation transaction', async t => {
  for (const [control, index] of [['failAt', 0], ['failAt', 1], ['failAt', 2], ['skipAt', 0], ['skipAt', 1]]) {
    const f = await fixture(t); const item = await f.pending();
    const counts = f.counts(); const original = f.raw.prepare('SELECT * FROM brand_enquiries').get();
    f.control[control] = index;
    const failed = await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 });
    assert.ok([409, 503].includes(failed.status), `${control}:${index}`);
    assert.doesNotMatch(await failed.text(), /secret-token|synthetic@example|SELECT|Error:/);
    assert.deepEqual(f.counts(), counts);
    assert.deepEqual(f.raw.prepare('SELECT * FROM brand_enquiries').get(), original);
    f.control[control] = -1;
    assert.equal((await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 })).status, 200);
  }
});

test('version or consent changed after the read cannot produce a stale status audit', async t => {
  for (const mutation of ["UPDATE brand_enquiries SET status='closed',version=2", 'UPDATE brand_enquiries SET consent_confirmed=0']) {
    const f = await fixture(t); const item = await f.pending(); const counts = f.counts();
    const batch = f.db.batch;
    f.db.batch = async statements => { f.raw.exec(mutation); return batch(statements); };
    const response = await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 });
    assert.equal(response.status, 409);
    assert.deepEqual(f.counts(), counts);
    assert.notEqual(f.raw.prepare('SELECT status FROM brand_enquiries').get().status, 'reviewed');
    await assert.rejects(f.ack(item), { code: 'SOURCE_UNAVAILABLE' });
  }
});

test('database read faults are sanitized and do not write', async t => {
  const f = await fixture(t); const item = await f.pending(); const counts = f.counts();
  f.control.failReads = true;
  const response = await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /secret-token|synthetic@example|SELECT|Error:/);
  assert.deepEqual(f.counts(), counts);
});

test('a pending audited reconciliation freezes further review and forwarding without changing its version or evidence', async t => {
  const f = await fixture(t); const { item, read } = await f.requested();
  const before = Object.fromEntries(['brand_enquiries', 'audit_events', 'tngo_enquiry_routing', 'outbox_events']
    .map(table => [table, f.raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  const batches = f.control.batchCalls;
  for (const status of ['reviewed', 'forwarded']) {
    const response = await f.patch(item.event.enquiryId, { status, expectedVersion: 2 });
    assert.equal(response.status, 409); assert.equal((await response.json()).error, 'ENQUIRY_RECONCILIATION_PENDING');
    for (const [table, rows] of Object.entries(before)) assert.deepEqual(f.raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(), rows);
  }
  assert.equal(f.control.batchCalls, batches, 'the primary read detects the pending request before a write');
  assert.deepEqual(await f.reconciliation.readOdooEnquiryReconciliation(f.db, read.requestId, 2, f.allowedRouteIds), read);
});

test('close and spam remain available during reconciliation and permanently block that delivery history', async t => {
  for (const status of ['closed', 'spam']) {
    const f = await fixture(t); const { item, read } = await f.requested();
    const response = await f.patch(item.event.enquiryId, { status, expectedVersion: 2 });
    assert.equal(response.status, 200); assert.equal((await response.json()).enquiry.deliveryState, 'blocked');
    await assert.rejects(f.reconciliation.readOdooEnquiryReconciliation(f.db, read.requestId, 2, f.allowedRouteIds));
    await assert.rejects(f.acknowledgeReconciliation(read));
    assert.deepEqual(await f.reconciliation.nextOdooEnquiryReconciliations(f.db, f.allowedRouteIds), { requests: [] });
    assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
    assert.equal((await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 3 })).status, 409);
  }
});

test('a completed existing-lead acknowledgement releases moderation without producing another export event', async t => {
  const f = await fixture(t); const { item, read } = await f.requested();
  await f.acknowledgeReconciliation(read);
  const events = f.counts().outbox_events;
  const response = await f.patch(item.event.enquiryId, { status: 'forwarded', expectedVersion: 2 });
  assert.equal(response.status, 200); assert.equal((await response.json()).enquiry.version, 3);
  assert.equal(f.counts().outbox_events, events);
  assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
});

test('a completed no-create acknowledgement allows later moderation to reconcile from its new ordinary event', async t => {
  const f = await fixture(t); const { item, read } = await f.requested();
  await f.acknowledgeReconciliation(read, 'not_created');
  const [retry] = (await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds)).events;
  assert.equal(retry.version, 2);
  assert.equal((await f.patch(item.event.enquiryId, { status: 'forwarded', expectedVersion: 2 })).status, 200);
  const next = await f.requestReconciliation(retry.id, 3);
  const current = await f.reconciliation.readOdooEnquiryReconciliation(f.db, next.request.requestId, 3, f.allowedRouteIds);
  assert.deepEqual(current.previous, read.current);
  assert.equal(current.previousEvent.version, 2); assert.equal(current.event.version, 3);
  assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
});

test('reconciliation queued after the primary moderation read is caught atomically without a spurious status audit', async t => {
  const f = await fixture(t); const item = await f.pending();
  assert.equal((await f.patch(item.event.enquiryId, { status: 'reviewed', expectedVersion: 1 })).status, 200);
  const original = f.raw.prepare('SELECT * FROM brand_enquiries').get(), batch = f.db.batch;
  let accepted, counts;
  f.db.batch = async statements => {
    f.db.batch = batch;
    accepted = await f.requestReconciliation(item.event.id, 2);
    counts = f.counts();
    return batch(statements);
  };
  const response = await f.patch(item.event.enquiryId, { status: 'forwarded', expectedVersion: 2 });
  assert.equal(response.status, 409); assert.equal((await response.json()).error, 'ENQUIRY_RECONCILIATION_PENDING');
  assert.deepEqual(f.counts(), counts); assert.deepEqual(f.raw.prepare('SELECT * FROM brand_enquiries').get(), original);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='brand_enquiry.status_changed'").get().n, 1);
  assert.equal((await f.reconciliation.readOdooEnquiryReconciliation(f.db, accepted.request.requestId, 2, f.allowedRouteIds)).event.version, 2);
});
