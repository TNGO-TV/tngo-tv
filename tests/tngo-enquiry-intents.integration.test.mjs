import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommittedEnquirySource } from '../lib/server/odoo-enquiry-source/index.js';
import { createTngoEnquiryFixture as fixture, loadTngoTestModule as load, testCrypto, testDomain, testRouting, SYNTHETIC_ROUTING } from './helpers/tngo-enquiry-fixture.mjs';

const delivery = await load('lib/server/odoo-enquiry-delivery.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });

test('each explicit intent persists its own consented route and exports only with trusted configuration', async t => {
  for (const route of testDomain.TNGO_ENQUIRY_ROUTES) {
    const f = await fixture(t);
    const response = await f.post({ intent: route.intent }); assert.equal(response.status, 201);
    const receipt = await response.json();
    const replay = await f.post({ intent: route.intent }); assert.equal(replay.status, 200);
    assert.equal((await replay.json()).reference, receipt.reference);
    assert.equal(f.counts().brand_enquiries, 1); assert.equal(f.counts().outbox_events, 1);
    const enquiry = f.raw.prepare('SELECT * FROM brand_enquiries').get();
    assert.equal(enquiry.recipient_label, route.label);
    const proof = f.raw.prepare('SELECT * FROM tngo_enquiry_routing').get();
    assert.equal(proof.route_id, route.id);
    const audit = JSON.parse(f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='brand_enquiry.created'").get().payload_json);
    const pipeline = SYNTHETIC_ROUTING.routes.find(item => item.routeId === route.id);
    assert.deepEqual(audit.routingConfiguration, { companyId: 1, teamId: pipeline.teamId, stageId: pipeline.stageId,
      verifiedAt: SYNTHETIC_ROUTING.verifiedAt, evidenceSha256: SYNTHETIC_ROUTING.evidenceSha256 });
    assert.deepEqual(await delivery.nextOdooEnquiries(f.db), { events: [] });
    const { events } = await delivery.nextOdooEnquiries(f.db, f.allowedRouteIds); assert.equal(events.length, 1);
    const read = await delivery.readOdooEnquiry(f.db, events[0].id, 1, f.allowedRouteIds);
    assert.equal(read.enquiry.routing.routeId, route.id);
    assert.ok(!JSON.stringify(read).includes('teamId'));
    await delivery.acknowledgeOdooEnquiry(f.db, { eventId: events[0].id, expectedVersion: 1, sourceSha256: read.sourceSha256, leadId: 900 }, f.allowedRouteIds);
    assert.deepEqual(await delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
  }
});

test('missing, invalid, legacy or foreign-company routing configuration stays unavailable without native defaults', async t => {
  for (const routing of [null, {}, { ...SYNTHETIC_ROUTING, companyId: 2 }, { ...SYNTHETIC_ROUTING, bridgeContract: 'advertising-only' },
    { ...SYNTHETIC_ROUTING, verifiedAt: '2999-01-01T00:00:00.000Z' }, { ...SYNTHETIC_ROUTING, evidenceSha256: '' },
    { ...SYNTHETIC_ROUTING, routes: [{ routeId: 'manufacturer.sales', teamId: 6, stageId: 15 }] },
    { ...SYNTHETIC_ROUTING, routes: [{ routeId: 'tngo.creator', teamId: 4, stageId: 0 }] },
    { ...SYNTHETIC_ROUTING, routes: [SYNTHETIC_ROUTING.routes[0], SYNTHETIC_ROUTING.routes[0]] }]) {
    const f = await fixture(t, { routing });
    const state = await (await f.route.GET()).json(); assert.equal(state.available, false);
    assert.equal(state.routes.length, 4); assert.ok(state.routes.every(route => !route.available));
    assert.equal((await f.post()).status, 503); assert.equal(f.control.batchCalls, 0);
    assert.ok(!JSON.stringify(state).includes('teamId')); assert.ok(!JSON.stringify(state).includes('stageId'));
  }
});

test('a partial verified configuration enables only its named intent and never leaks pipeline IDs', async t => {
  const f = await fixture(t, { routing: { ...SYNTHETIC_ROUTING, routes: [SYNTHETIC_ROUTING.routes[0]] } });
  const state = await (await f.route.GET()).json();
  assert.deepEqual(state.routes.filter(route => route.available).map(route => route.intent), ['creator']);
  assert.equal((await f.post({ intent: 'teaching' })).status, 503);
  assert.equal((await f.post({ intent: 'creator' })).status, 201);
  assert.equal(f.counts().brand_enquiries, 1);
});

test('unknown intent and injected native routing fields cannot become enquiry authority', async t => {
  const f = await fixture(t);
  for (const fields of [{ intent: undefined }, { intent: null }, { intent: 'Creator' }, { intent: 'tngo.creator' }, { intent: {} },
    { intent: 'manufacturer' }, { intent: 'creator', companyId: 1 }, { intent: 'creator', teamId: 4 },
    { intent: 'teaching', stageId: 10 }, { intent: 'brand', routeId: 'tngo.advertising' }]) {
    assert.equal((await f.post(fields)).status, 400);
  }
  assert.equal(f.control.batchCalls, 0);
  assert.equal((await f.post({ intent: 'creator' })).status, 201);
  assert.equal((await f.post({ intent: 'brand' })).status, 409);
  assert.equal(f.counts().outbox_events, 1);
});

test('removing trusted route configuration holds an existing pending enquiry and forbids fresh reads or acknowledgements', async t => {
  const f = await fixture(t); await f.post({ intent: 'brand' });
  const { events } = await delivery.nextOdooEnquiries(f.db, f.allowedRouteIds);
  const read = await delivery.readOdooEnquiry(f.db, events[0].id, 1, f.allowedRouteIds);
  const remaining = ['tngo.advertising'];
  assert.deepEqual(await delivery.getOdooEnquiryQueueHealth(f.db, remaining), { pendingEligible: 0, held: 1 });
  await assert.rejects(delivery.readOdooEnquiry(f.db, events[0].id, 1, remaining), { code: 'SOURCE_UNAVAILABLE' });
  await assert.rejects(delivery.acknowledgeOdooEnquiry(f.db, { eventId: events[0].id, expectedVersion: 1, sourceSha256: read.sourceSha256, leadId: 900 }, remaining), { code: 'SOURCE_UNAVAILABLE' });
  assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
});

test('configuration parser accepts only bounded server receipt data', () => {
  for (const value of [undefined, '', '{', 'x'.repeat(8193), JSON.stringify({ ...SYNTHETIC_ROUTING, secret: 'not permitted' }),
    JSON.stringify({ ...SYNTHETIC_ROUTING, routes: [{ ...SYNTHETIC_ROUTING.routes[0], companyId: 2 }] })]) {
    assert.equal(testRouting.parseTngoEnquiryRouting(value), null);
  }
});
