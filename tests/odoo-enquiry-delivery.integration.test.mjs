import assert from 'node:assert/strict';
import { timingSafeEqual, createHash } from 'node:crypto';
import test from 'node:test';
import { createCommittedEnquirySource } from '../lib/server/odoo-enquiry-source/index.js';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testRequest, testDomain, testRouting } from './helpers/tngo-enquiry-fixture.mjs';

const secret = 'a'.repeat(64);
async function fixture(t) {
  const f = await createTngoEnquiryFixture(t);
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const delivery = await load('lib/server/odoo-enquiry-delivery.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const reconciliation = await load('lib/server/odoo-enquiry-reconciliation.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const env = { ...f.env, TNGO_ODOO_CRM_TOKEN: secret };
  let reads = 0;
  const route = await load('app/api/internal/odoo/enquiries/route.ts', {
    env, ...auth, ...body, ...delivery, ...reconciliation, ...testRouting, apiError: testRequest.apiError,
    getD1: () => { reads++; return { withSession(hint) { assert.equal(hint, 'first-primary'); return f.db; } }; },
  });
  const call = (value, headers = {}) => route.POST(new Request('https://tngo.tv/api/internal/odoo/enquiries', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}`, ...headers }, body: JSON.stringify(value),
  }));
  async function pending() {
    assert.equal((await f.post()).status, 201);
    const response = await call({ operation: 'next' }); assert.equal(response.status, 200);
    const event = (await response.json()).events[0];
    const read = await call({ operation: 'read', eventId: event.id, expectedVersion: event.version }); assert.equal(read.status, 200);
    return { event, ...await read.json() };
  }
  const ack = item => ({ operation: 'ack', eventId: item.event.id, expectedVersion: item.event.version, sourceSha256: item.sourceSha256, leadId: 701 });
  return { ...f, env, call, pending, ack, delivery, reads: () => reads };
}

test('dedicated authorization and configuration gate every database access', async t => {
  const f = await fixture(t);
  for (const authorization of ['', 'Bearer owner-cookie', `Bearer ${'b'.repeat(64)}`, `Basic ${secret}`]) {
    assert.equal((await f.call({ operation: 'next' }, { authorization })).status, 401);
  }
  delete f.env.TNGO_ODOO_CRM_TOKEN;
  assert.equal((await f.call({ operation: 'next' })).status, 503);
  assert.equal(f.reads(), 0);
});

test('a committed intake is privately read, acknowledged once, and removed from pending jobs', async t => {
  const f = await fixture(t); const item = await f.pending();
  assert.deepEqual(Object.keys(item.event).sort(), ['enquiryId', 'id', 'version']);
  assert.equal(item.enquiry.persisted, true); assert.equal(item.enquiry.id, item.event.enquiryId);
  assert.equal(item.enquiry.routing.routeId, 'tngo.advertising'); assert.equal(item.enquiry.country, '');
  assert.equal(item.sourceSha256, createHash('sha256').update(JSON.stringify(item.enquiry)).digest('hex'));
  assert.equal(Object.hasOwn(item.enquiry, 'recipientEmail'), false);
  const response = await f.call(f.ack(item)); assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { acknowledged: true, replayed: false });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual(await (await f.call({ operation: 'next' })).json(), { events: [] });
  assert.deepEqual(await f.delivery.getOdooEnquiryQueueHealth(f.db, f.allowedRouteIds), { pendingEligible: 0, held: 0 });
  assert.deepEqual(await (await f.call(f.ack(item))).json(), { acknowledged: true, replayed: true });
  const receipt = f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='odoo.enquiry.delivered'").get();
  assert.deepEqual(JSON.parse(receipt.payload_json), { eventId: item.event.id, enquiryVersion: 1, sourceSha256: item.sourceSha256, leadId: 701 });
  assert.doesNotMatch(receipt.payload_json, /Synthetic Person|synthetic@example|message|Bearer/);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 1);
  assert.equal((await f.call({ ...f.ack(item), leadId: 702 })).status, 409);
  assert.equal((await f.call({ operation: 'read', eventId: item.event.id, expectedVersion: 1 })).status, 409);
});

test('invalid, foreign, future and unrelated jobs cannot expose the source envelope', async t => {
  const f = await fixture(t); const item = await f.pending();
  assert.equal((await f.call({ operation: 'read', eventId: 'guessed-event', expectedVersion: 1 })).status, 409);
  assert.equal((await f.call({ operation: 'read', eventId: item.event.id, expectedVersion: 2 })).status, 409);
  for (const change of ["topic='other.event'", "organization_id='other'", "aggregate_type='programme'", "available_at='2999-01-01T00:00:00.000Z'"]) {
    const original = f.raw.prepare('SELECT * FROM outbox_events WHERE id=?').get(item.event.id);
    f.raw.exec(`UPDATE outbox_events SET ${change}`);
    assert.deepEqual(await (await f.call({ operation: 'next' })).json(), { events: [] });
    assert.deepEqual(await f.delivery.getOdooEnquiryQueueHealth(f.db, f.allowedRouteIds), { pendingEligible: 0, held: 0 });
    assert.equal((await f.call({ operation: 'read', eventId: item.event.id, expectedVersion: 1 })).status, 409);
    f.raw.prepare('UPDATE outbox_events SET topic=?,organization_id=?,aggregate_type=?,available_at=? WHERE id=?')
      .run(original.topic, original.organization_id, original.aggregate_type, original.available_at, original.id);
  }
});

test('withdrawn, changed, unconsented or tampered source cannot be read or acknowledged', async t => {
  for (const mutation of [
    "UPDATE brand_enquiries SET status='closed'", "UPDATE brand_enquiries SET status='spam'",
    "UPDATE brand_enquiries SET version=2", "UPDATE brand_enquiries SET consent_confirmed=0",
    "UPDATE brand_enquiries SET message='Changed after intake without valid evidence'",
    'DELETE FROM tngo_enquiry_routing',
    "UPDATE tngo_enquiry_routing SET audit_event_id=(SELECT id FROM audit_events WHERE action='brand_enquiry.created')",
  ]) {
    const f = await fixture(t); const item = await f.pending(); f.raw.exec(mutation);
    assert.equal((await f.call({ operation: 'read', eventId: item.event.id, expectedVersion: 1 })).status, 409, mutation);
    assert.equal((await f.call(f.ack(item))).status, 409, mutation);
    assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
  }
});

test('wrong digest and version leave a valid delivery pending', async t => {
  const f = await fixture(t); const item = await f.pending();
  for (const change of [{ sourceSha256: '0'.repeat(64) }, { expectedVersion: 2 }, { leadId: 0 }, { leadId: 1.5 }]) {
    assert.ok([400, 409].includes((await f.call({ ...f.ack(item), ...change })).status));
    assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
  }
});

test('receipt and completion roll back together on failed or silently suppressed writes', async t => {
  for (const [control, index] of [['failAt', 0], ['failAt', 1], ['failAt', 2], ['skipAt', 0], ['skipAt', 1]]) {
    const f = await fixture(t); const item = await f.pending(); f.control[control] = index;
    assert.ok([409, 503].includes((await f.call(f.ack(item))).status), `${control}:${index}`);
    assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
    f.control[control] = -1; assert.equal((await f.call(f.ack(item))).status, 200);
  }
});

test('scope injection and unbounded request data are rejected before database access', async t => {
  const f = await fixture(t);
  for (const input of [null, [], { operation: 'delete' }, { operation: 'next', companyId: 3 }, { operation: 'read' }, { operation: 'next', extra: 'x'.repeat(9000) }]) {
    assert.ok([400, 413].includes((await f.call(input)).status));
  }
  assert.equal(f.reads(), 0);
});

test('malformed job data and database faults never leak private values', async t => {
  const f = await fixture(t); const item = await f.pending();
  f.raw.exec("UPDATE outbox_events SET payload_json='{\"message\":\"synthetic@example.invalid\"}'");
  const malformed = await f.call({ operation: 'next' }); assert.equal(malformed.status, 200);
  assert.deepEqual(await malformed.clone().json(), { events: [] });
  assert.deepEqual(await f.delivery.getOdooEnquiryQueueHealth(f.db, f.allowedRouteIds), { pendingEligible: 0, held: 1 });
  assert.doesNotMatch(await malformed.text(), /synthetic@example|SELECT|secret-token/);
  f.control.failReads = true;
  const failed = await f.call({ operation: 'read', eventId: item.event.id, expectedVersion: 1 }); assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /synthetic@example|SELECT|secret-token/);
});

test('more than ten older held jobs cannot hide a later eligible enquiry or mark any job delivered', async t => {
  const f = await fixture(t);
  const mutations = [
    id => f.raw.prepare("UPDATE brand_enquiries SET status='closed' WHERE id=?").run(id),
    id => f.raw.prepare("UPDATE brand_enquiries SET status='spam' WHERE id=?").run(id),
    id => f.raw.prepare('UPDATE brand_enquiries SET version=2 WHERE id=?').run(id),
    id => f.raw.prepare('UPDATE brand_enquiries SET consent_confirmed=0 WHERE id=?').run(id),
    id => f.raw.prepare('DELETE FROM tngo_enquiry_routing WHERE enquiry_id=?').run(id),
    id => f.raw.prepare("UPDATE tngo_enquiry_routing SET route_id='another.route' WHERE enquiry_id=?").run(id),
    id => f.raw.prepare("UPDATE tngo_enquiry_routing SET audit_event_id=(SELECT id FROM audit_events WHERE action='brand_enquiry.created' AND entity_id=?) WHERE enquiry_id=?").run(id, id),
    ...['{', 'null'].map(payload => id => {
      const auditId = `audit_malformed_${crypto.randomUUID()}`;
      f.raw.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,organization_id,actor_email,action,entity_type,entity_id,request_id,?,created_at FROM audit_events
        WHERE id=(SELECT audit_event_id FROM tngo_enquiry_routing WHERE enquiry_id=?)`).run(auditId, payload, id);
      f.raw.prepare('UPDATE tngo_enquiry_routing SET audit_event_id=? WHERE enquiry_id=?').run(auditId, id);
    }),
    ...['{', 'null', '[]', '{"id":"foreign","version":1}', '{"id":"$ID","version":"1"}',
      '{"id":"$ID","version":9007199254740992}', '{"id":"$ID","version":1,"extra":true}',
      '{"id":"$ID","version":1,"version":2}'].map(payload => id => f.raw.prepare('UPDATE outbox_events SET payload_json=? WHERE aggregate_id=?').run(payload.replace('$ID', id), id)),
    id => f.raw.prepare("UPDATE outbox_events SET id=' invalid-'||id WHERE aggregate_id=?").run(id),
    id => f.raw.prepare("UPDATE outbox_events SET id='unexpected_'||id WHERE aggregate_id=?").run(id),
    id => f.raw.prepare("UPDATE outbox_events SET aggregate_id='invalid identity' WHERE aggregate_id=?").run(id),
  ];
  async function intake(index) {
    const key = `synthetic-held-enquiry-${index}`;
    assert.equal((await f.post({ replyEmail: `held-${index}@example.invalid` }, key,
      { headers: { 'cf-connecting-ip': `192.0.2.${index + 1}` } })).status, 201);
    return f.raw.prepare('SELECT id FROM brand_enquiries WHERE create_idempotency_key=?').get(key).id;
  }
  for (const [index, mutate] of mutations.entries()) {
    const id = await intake(index);
    f.raw.prepare("UPDATE outbox_events SET created_at='2000-01-01T00:00:00.000Z' WHERE aggregate_id=?").run(id);
    mutate(id);
  }
  const validId = await intake(mutations.length);
  const validJob = f.raw.prepare('SELECT id FROM outbox_events WHERE aggregate_id=?').get(validId);
  const next = await f.call({ operation: 'next' }); assert.equal(next.status, 200);
  assert.deepEqual(await next.json(), { events: [{ id: validJob.id, enquiryId: validId, version: 1 }] });
  assert.deepEqual(await f.delivery.getOdooEnquiryQueueHealth(f.db, f.allowedRouteIds), { pendingEligible: 1, held: mutations.length });
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
  const read = await f.call({ operation: 'read', eventId: validJob.id, expectedVersion: 1 }); assert.equal(read.status, 200);
});

test('owner queue health gates storage, returns only counts, and sanitizes database failures', async t => {
  const f = await fixture(t); await f.pending();
  let owner = false, reads = 0;
  const route = await load('app/api/studio/odoo-enquiries/route.ts', {
    ...f.delivery, ...testRouting, env: f.env,
    requireStudioOwner: async () => owner ? {} : { response: Response.json({ code: 'FORBIDDEN' }, { status: 403 }) },
    getD1: () => { reads++; return { withSession(hint) { assert.equal(hint, 'first-primary'); return f.db; } }; },
  });
  const request = new Request('https://tngo.tv/api/studio/odoo-enquiries');
  assert.equal((await route.GET(request)).status, 403); assert.equal(reads, 0);
  owner = true;
  const response = await route.GET(request); assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { pendingEligible: 1, held: 0 });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  f.control.failReads = true;
  const failed = await route.GET(request); assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ok: false, code: 'QUEUE_UNAVAILABLE' });
});

test('duplicate pending jobs select one eligible event per enquiry before the batch limit', async t => {
  const f = await fixture(t); const item = await f.pending();
  f.raw.prepare("UPDATE outbox_events SET created_at='2000-01-01T00:00:00.000Z' WHERE id=?").run(item.event.id);
  for (let index = 0; index < 12; index++) {
    f.raw.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
      SELECT ?,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,'2001-01-01T00:00:00.000Z'
      FROM outbox_events WHERE id=?`).run(`outbox_tngo_enquiry_duplicate_${index}`, item.event.id);
  }
  // A still older malformed duplicate must not win over a valid candidate.
  f.raw.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
    SELECT 'outbox_tngo_enquiry_held_duplicate',organization_id,topic,aggregate_type,aggregate_id,'{',available_at,'1999-01-01T00:00:00.000Z'
    FROM outbox_events WHERE id=?`).run(item.event.id);
  assert.equal((await f.post({ replyEmail: 'later@example.invalid' }, 'synthetic-later-valid-key')).status, 201);
  const later = f.raw.prepare('SELECT id FROM brand_enquiries WHERE create_idempotency_key=?').get('synthetic-later-valid-key');
  const response = await f.call({ operation: 'next' }); assert.equal(response.status, 200);
  const { events } = await response.json();
  assert.equal(events.length, 2); assert.deepEqual(events[0], item.event); assert.equal(events[1].enquiryId, later.id);
  assert.deepEqual(await f.delivery.getOdooEnquiryQueueHealth(f.db, f.allowedRouteIds), { pendingEligible: 2, held: 13 });
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
});
