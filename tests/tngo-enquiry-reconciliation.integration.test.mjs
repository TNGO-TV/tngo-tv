import assert from 'node:assert/strict';
import { createHash, timingSafeEqual } from 'node:crypto';
import test from 'node:test';
import { createCommittedEnquirySource } from '../lib/server/odoo-enquiry-source/index.js';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testDomain, testRequest, testRouting } from './helpers/tngo-enquiry-fixture.mjs';

const secret = 'd'.repeat(64);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fingerprint = enquiry => hash(Object.fromEntries(Object.entries(enquiry).filter(([key]) => key !== 'persisted')));
const privatePattern = /Synthetic Person|synthetic@example|A synthetic enquiry|Bearer|secret-token/;
const eligibleConflict = error => error?.status === 409;

async function fixture(t, options = {}) {
  const f = await createTngoEnquiryFixture(t, options);
  const auth = { organizationId: 'org_tngo', actor: 'owner@example.invalid', owner: true };
  let reads = 0;
  const getD1 = () => ({ withSession(hint) { assert.equal(hint, 'first-primary'); reads++; return f.db; } });
  const requireStudioOwner = async (request, options) => {
    if (request.method !== 'GET') assert.equal(options?.sameOrigin, true);
    if (!auth.owner) return { response: testRequest.apiError('FORBIDDEN', 'Owner required.', 403) };
    const denied = options?.sameOrigin ? testRequest.requireSameOrigin(request) : null;
    return denied ? { response: denied } : auth;
  };
  const moderation = await load('app/api/studio/brand-enquiries/[enquiryId]/route.ts', { ...testRequest, getD1, requireStudioOwner });
  const delivery = await load('lib/server/odoo-enquiry-delivery.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const reconciliation = await load('lib/server/odoo-enquiry-reconciliation.ts', { createCommittedEnquirySource, ...testCrypto, ...testDomain, ...delivery });
  const patch = (id, status, expectedVersion) => moderation.PATCH(new Request(`https://tngo.tv/api/studio/brand-enquiries/${id}`, {
    method: 'PATCH', headers: { origin: 'https://tngo.tv', 'content-type': 'application/json' }, body: JSON.stringify({ status, expectedVersion }),
  }), { params: Promise.resolve({ enquiryId: id }) });
  const request = (eventId, expectedVersion) => reconciliation.requestOdooEnquiryReconciliation(f.db, { eventId, expectedVersion }, auth.actor, f.allowedRouteIds);
  const next = () => reconciliation.nextOdooEnquiryReconciliations(f.db, f.allowedRouteIds);
  const read = (requestId, version = 2) => reconciliation.readOdooEnquiryReconciliation(f.db, requestId, version, f.allowedRouteIds);
  const acknowledge = input => reconciliation.acknowledgeOdooEnquiryReconciliation(f.db, input, f.allowedRouteIds);
  const receipt = (item, outcome = 'existing_lead') => ({ requestId: item.requestId, expectedVersion: item.current.enquiry.version,
    sourceSha256: item.current.sourceSha256, previousSourceSha256: item.previous.sourceSha256,
    previousFingerprint: fingerprint(item.previous.enquiry), currentFingerprint: fingerprint(item.current.enquiry),
    outcome, leadId: outcome === 'existing_lead' ? 701 : null });
  async function pending(intent = 'advertising') {
    assert.equal((await f.post({ intent })).status, 201);
    const event = (await delivery.nextOdooEnquiries(f.db, f.allowedRouteIds)).events[0];
    return delivery.readOdooEnquiry(f.db, event.id, event.version, f.allowedRouteIds);
  }
  async function reviewed(intent = 'advertising') {
    const previous = await pending(intent);
    assert.equal((await patch(previous.event.enquiryId, 'reviewed', 1)).status, 200);
    return previous;
  }
  async function requested(intent = 'advertising') {
    const previous = await reviewed(intent);
    const accepted = await request(previous.event.id, 2);
    return { previous, accepted, item: await read(accepted.request.requestId) };
  }
  async function endpoints() {
    const env = { ...f.env, TNGO_ODOO_CRM_TOKEN: secret };
    const bridgeAuth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
    const bridgeBody = await load('lib/server/odoo-bridge-body.ts');
    const dependencies = { env, getD1, ...testRequest, ...testRouting, ...delivery, ...reconciliation, ...bridgeAuth, ...bridgeBody, requireStudioOwner };
    const ownerRoute = await load('app/api/studio/odoo-enquiries/reconciliation/route.ts', dependencies);
    const bridgeRoute = await load('app/api/internal/odoo/enquiries/route.ts', dependencies);
    const owner = (input, options = {}) => ownerRoute.POST(new Request('https://tngo.tv/api/studio/odoo-enquiries/reconciliation', {
      method: 'POST', headers: { origin: 'https://tngo.tv', 'content-type': 'application/json', ...options.headers }, body: options.body ?? JSON.stringify(input),
    }));
    const status = enquiryId => ownerRoute.GET(new Request(`https://tngo.tv/api/studio/odoo-enquiries/reconciliation?enquiryId=${encodeURIComponent(enquiryId)}`));
    const bridge = (input, options = {}) => bridgeRoute.POST(new Request('https://tngo.tv/api/internal/odoo/enquiries', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}`, ...options.headers }, body: options.body ?? JSON.stringify(input),
    }));
    return { env, owner, status, bridge };
  }
  return { ...f, auth, getD1, requireStudioOwner, delivery, reconciliation, patch, request, next, read, acknowledge, receipt, pending, reviewed, requested, endpoints, reads: () => reads };
}

test('an explicit owner request preserves historical evidence and binds each supported intent to its current version', async t => {
  for (const intent of ['creator', 'teaching', 'advertising', 'brand']) {
    const f = await fixture(t); const previous = await f.reviewed(intent);
    const historicalProof = f.raw.prepare('SELECT * FROM tngo_enquiry_routing').get();
    const historicalEvent = f.raw.prepare('SELECT * FROM outbox_events').get();
    const accepted = await f.request(previous.event.id, 2);
    assert.equal(accepted.replayed, false);
    assert.equal(typeof accepted.request.requestId, 'string');
    const item = await f.read(accepted.request.requestId);
    assert.equal(item.requestId, accepted.request.requestId);
    assert.deepEqual(item.previousEvent, previous.event);
    assert.deepEqual(item.previous, { enquiry: previous.enquiry, sourceSha256: previous.sourceSha256 });
    assert.equal(item.current.enquiry.id, previous.enquiry.id);
    assert.equal(item.current.enquiry.organizationId, 'org_tngo');
    assert.equal(item.current.enquiry.version, 2); assert.equal(item.current.enquiry.status, 'reviewed');
    assert.equal(item.current.enquiry.routing.routeId, `tngo.${intent}`);
    assert.equal(item.current.enquiry.message, previous.enquiry.message);
    assert.equal(item.current.sourceSha256, hash(item.current.enquiry));
    assert.notEqual(item.current.sourceSha256, previous.sourceSha256);
    assert.deepEqual(f.raw.prepare('SELECT * FROM tngo_enquiry_routing WHERE enquiry_version=1').get(), historicalProof);
    assert.deepEqual(f.raw.prepare('SELECT * FROM outbox_events WHERE id=?').get(previous.event.id), historicalEvent);
    assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
    await assert.rejects(f.delivery.readOdooEnquiry(f.db, previous.event.id, 1, f.allowedRouteIds), eligibleConflict);
    const counts = f.counts(); const replay = await f.request(previous.event.id, 2);
    assert.equal(replay.replayed, true);
    assert.equal(replay.request.requestId, accepted.request.requestId); assert.deepEqual(f.counts(), counts);
    const queued = await f.next(); assert.deepEqual(queued, { requests: [accepted.request] });
    assert.doesNotMatch(JSON.stringify(queued), privatePattern);
    for (const row of f.raw.prepare('SELECT payload_json FROM outbox_events').all()) assert.doesNotMatch(row.payload_json, privatePattern);
  }
});

test('existing-lead reconciliation retires the historical event without pretending to deliver the changed version', async t => {
  const f = await fixture(t); const { previous, item } = await f.requested(); const receipt = f.receipt(item);
  const response = await f.acknowledge(receipt); assert.equal(response.replayed, false);
  assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events WHERE id=?').get(previous.event.id).processed_at !== null, true);
  assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
  const counts = f.counts(); assert.equal((await f.acknowledge(receipt)).replayed, true); assert.deepEqual(f.counts(), counts);
  for (const alteration of [{ leadId: 702 }, { outcome: 'not_created', leadId: null }, { currentFingerprint: '0'.repeat(64) }]) {
    await assert.rejects(f.acknowledge({ ...receipt, ...alteration }), eligibleConflict);
    assert.deepEqual(f.counts(), counts);
  }
  for (const row of f.raw.prepare("SELECT payload_json FROM audit_events WHERE action LIKE 'odoo.enquiry.%'").all()) assert.doesNotMatch(row.payload_json, privatePattern);
  assert.equal((await f.patch(previous.event.enquiryId, 'forwarded', 2)).status, 200);
  const afterModeration = f.counts();
  await assert.rejects(f.request(previous.event.id, 3), eligibleConflict);
  assert.deepEqual(f.counts(), afterModeration);
  assert.deepEqual(await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds), { events: [] });
});

test('a bridge-attested no-create outcome releases exactly one current-version event and exact replays do not duplicate it', async t => {
  const f = await fixture(t); const { previous, item } = await f.requested(); const receipt = f.receipt(item, 'not_created');
  assert.equal((await f.acknowledge(receipt)).replayed, false);
  const { events } = await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds);
  assert.equal(events.length, 1); assert.equal(events[0].enquiryId, previous.event.enquiryId); assert.equal(events[0].version, 2);
  assert.notEqual(events[0].id, previous.event.id);
  const current = await f.delivery.readOdooEnquiry(f.db, events[0].id, 2, f.allowedRouteIds);
  assert.deepEqual({ enquiry: current.enquiry, sourceSha256: current.sourceSha256 }, item.current);
  const counts = f.counts(); assert.equal((await f.acknowledge(receipt)).replayed, true); assert.deepEqual(f.counts(), counts);
  assert.deepEqual((await f.delivery.nextOdooEnquiries(f.db, f.allowedRouteIds)).events, events);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n, 0);
});

test('closed, spam, withdrawn, unknown-route and changed-content enquiries never obtain reconciliation authority', async t => {
  for (const mutate of [
    f => f.raw.exec("UPDATE brand_enquiries SET status='closed'"),
    f => f.raw.exec("UPDATE brand_enquiries SET status='spam'"),
    f => f.raw.exec('UPDATE brand_enquiries SET consent_confirmed=0'),
    f => f.raw.exec("UPDATE brand_enquiries SET message='Different content, not the consented original.'"),
    f => f.raw.exec("UPDATE brand_enquiries SET sender_name='Changed sender'"),
    f => f.raw.exec("UPDATE tngo_enquiry_routing SET route_id='tngo.unconfigured'"),
    f => f.raw.exec('DELETE FROM tngo_enquiry_routing'),
    f => f.raw.exec("UPDATE outbox_events SET organization_id='foreign_org'"),
  ]) {
    const f = await fixture(t); const previous = await f.reviewed(); mutate(f); const counts = f.counts();
    await assert.rejects(f.request(previous.event.id, 2), eligibleConflict); assert.deepEqual(f.counts(), counts);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
  }
});

test('a manufacturer-only record cannot acquire TNGo routing from a forged export event', async t => {
  const f = await fixture(t); const now = new Date().toISOString();
  f.raw.prepare(`INSERT INTO brand_enquiries(id,public_reference,organization_id,channel_id,recipient_label,recipient_email,
    sender_name,reply_email,country,subject,message,message_sha256,create_idempotency_key,create_request_sha256,status,version,consent_confirmed,created_at,updated_at)
    VALUES('brand_enquiry_manufacturer','MANUFACTURER-TEST','org_tngo','channel_tngo_originals','Manufacturer contact','contact@example.invalid',
      'Synthetic Sender','sender@example.invalid','','Product question','Synthetic manufacturer enquiry.',?,'manufacturer-test-key',?,'new',1,1,?,?)`)
    .run('a'.repeat(64), 'b'.repeat(64), now, now);
  const reviewed = await f.patch('brand_enquiry_manufacturer', 'reviewed', 1);
  assert.equal(reviewed.status, 200); assert.equal((await reviewed.json()).enquiry.deliveryState, 'not_applicable');
  // Metadata without explicit TNGo consent and routing proof cannot enroll it.
  f.raw.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
    VALUES('outbox_tngo_enquiry_forged_manufacturer','org_tngo','tngo.enquiry.export','brand_enquiry','brand_enquiry_manufacturer',?,?,?)`)
    .run(JSON.stringify({ id: 'brand_enquiry_manufacturer', version: 1 }), now, now);
  const counts = f.counts();
  await assert.rejects(f.request('outbox_tngo_enquiry_forged_manufacturer', 2), eligibleConflict);
  assert.deepEqual(f.counts(), counts); assert.equal(f.counts().tngo_enquiry_routing, 0);
});

test('only an unbroken audited moderation history permits a changed-version request', async t => {
  const f = await fixture(t); const previous = await f.reviewed();
  assert.equal((await f.patch(previous.event.enquiryId, 'forwarded', 2)).status, 200);
  const accepted = await f.request(previous.event.id, 3);
  assert.equal((await f.read(accepted.request.requestId, 3)).current.enquiry.version, 3);
  for (const malformedHistory of ['missing', 'status-only', 'gap']) {
    const g = await fixture(t); const old = await g.pending();
    if (malformedHistory === 'gap') {
      assert.equal((await g.patch(old.event.enquiryId, 'reviewed', 1)).status, 200);
      g.raw.exec('UPDATE brand_enquiries SET version=3');
    } else {
      g.raw.exec("UPDATE brand_enquiries SET version=2,status='reviewed'");
      if (malformedHistory === 'status-only') g.raw.prepare(`INSERT INTO audit_events
        (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        VALUES('audit_status_only','org_tngo','owner@example.invalid','brand_enquiry.status_changed','brand_enquiry',?,'synthetic-old-audit',?,?)`)
        .run(old.event.enquiryId, JSON.stringify({ fromStatus: 'new', toStatus: 'reviewed' }), new Date().toISOString());
    }
    await assert.rejects(g.request(old.event.id, malformedHistory === 'gap' ? 3 : 2), eligibleConflict);
    assert.equal(g.counts().tngo_enquiry_routing, 1); assert.equal(g.counts().outbox_events, 1);
  }
  for (const blocked of ['closed', 'spam']) {
    const g = await fixture(t); const old = await g.pending();
    assert.equal((await g.patch(old.event.enquiryId, blocked, 1)).status, 200);
    assert.equal((await g.patch(old.event.enquiryId, 'reviewed', 2)).status, 200);
    await assert.rejects(g.request(old.event.id, 3), eligibleConflict);
    assert.equal(g.counts().tngo_enquiry_routing, 1); assert.equal(g.counts().outbox_events, 1);
  }
});

test('revocation, closure or a later version after requesting prevents both reading and acknowledging the transition', async t => {
  for (const mutation of ["UPDATE brand_enquiries SET status='closed'", "UPDATE brand_enquiries SET status='spam'",
    'UPDATE brand_enquiries SET consent_confirmed=0', 'UPDATE brand_enquiries SET version=3',
    "UPDATE brand_enquiries SET subject='Changed after request'"]) {
    const f = await fixture(t); const { item } = await f.requested(); f.raw.exec(mutation); const counts = f.counts();
    await assert.rejects(f.read(item.requestId), eligibleConflict);
    await assert.rejects(f.acknowledge(f.receipt(item)), eligibleConflict); assert.deepEqual(f.counts(), counts);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
  }
});

test('stale versions, unrelated requests and mismatched application or CRM digests leave the reconciliation pending', async t => {
  const f = await fixture(t); const { previous, item } = await f.requested(); const receipt = f.receipt(item); const counts = f.counts();
  await assert.rejects(f.request(previous.event.id, 1), eligibleConflict);
  await assert.rejects(f.read(item.requestId, 3), eligibleConflict);
  for (const alteration of [{ requestId: 'outbox_tngo_reconcile_unrelated' }, { expectedVersion: 3 }, { sourceSha256: '0'.repeat(64) },
    { previousSourceSha256: '0'.repeat(64) }, { previousFingerprint: '0'.repeat(64) }, { currentFingerprint: '0'.repeat(64) }]) {
    await assert.rejects(f.acknowledge({ ...receipt, ...alteration }), eligibleConflict); assert.deepEqual(f.counts(), counts);
  }
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
});

test('request and receipt transactions roll back when any durable mutation fails or is silently suppressed', async t => {
  for (const operation of ['request', 'ack']) {
    for (const mode of ['failAt', 'skipAt']) {
      // Probe the actual transaction width, then independently exercise every mutation.
      const probe = await fixture(t); let width = 0;
      const previous = await probe.reviewed(); const batch = probe.db.batch;
      if (operation === 'request') {
        probe.db.batch = async statements => { width = statements.length; return batch(statements); };
        await probe.request(previous.event.id, 2);
      } else {
        const accepted = await probe.request(previous.event.id, 2); const item = await probe.read(accepted.request.requestId);
        probe.db.batch = async statements => { width = statements.length; return batch(statements); };
        await probe.acknowledge(probe.receipt(item, 'not_created'));
      }
      assert.ok(width >= 2);
      for (let index = 0; index < width - (mode === 'skipAt' ? 1 : 0); index++) {
        const f = await fixture(t); const old = await f.reviewed(); let item;
        if (operation === 'ack') { const accepted = await f.request(old.event.id, 2); item = await f.read(accepted.request.requestId); }
        const before = Object.fromEntries(['audit_events', 'tngo_enquiry_routing', 'outbox_events'].map(table => [table, f.raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
        f.control[mode] = index;
        await assert.rejects(operation === 'request' ? f.request(old.event.id, 2) : f.acknowledge(f.receipt(item, 'not_created')), `${operation}:${mode}:${index}`);
        for (const [table, rows] of Object.entries(before)) assert.deepEqual(f.raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(), rows, `${operation}:${mode}:${index}:${table}`);
      }
    }
  }
});

test('a concurrent consent or version change cannot commit a stale reconciliation request or receipt', async t => {
  for (const operation of ['request', 'ack']) {
    for (const mutation of ['UPDATE brand_enquiries SET consent_confirmed=0', 'UPDATE brand_enquiries SET version=3']) {
      const f = await fixture(t); const old = await f.reviewed(); let item;
      if (operation === 'ack') { const accepted = await f.request(old.event.id, 2); item = await f.read(accepted.request.requestId); }
      const counts = f.counts(); const batch = f.db.batch;
      f.db.batch = async statements => { f.raw.exec(mutation); return batch(statements); };
      await assert.rejects(operation === 'request' ? f.request(old.event.id, 2) : f.acknowledge(f.receipt(item)));
      assert.deepEqual(f.counts(), counts);
      assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM outbox_events WHERE processed_at IS NOT NULL').get().n, 0);
    }
  }
});

test('the actual owner request endpoint enforces owner, same origin and company scope before requesting a transition', async t => {
  const f = await fixture(t); const api = await f.endpoints();
  const input = { eventId: 'outbox_tngo_enquiry_guessed', expectedVersion: 2 };
  f.auth.owner = false; assert.equal((await api.owner(input)).status, 403);
  f.auth.owner = true;
  assert.equal((await api.owner(input, { headers: { origin: 'https://foreign.invalid' } })).status, 403);
  assert.equal(f.reads(), 0);
  for (const malformed of [null, [], {}, { ...input, expectedVersion: '2' }, { ...input, expectedVersion: 0 },
    ...['companyId', 'organizationId', 'routeId', 'teamId', 'leadId', 'outcome', 'sourceSha256'].map(key => ({ ...input, [key]: 'injected' })),
  ]) assert.equal((await api.owner(malformed)).status, 400, JSON.stringify(malformed));
  assert.equal((await api.owner({}, { body: '{' })).status, 400);
  assert.equal(f.reads(), 0);
  const previous = await f.reviewed(); const proper = { eventId: previous.event.id, expectedVersion: 2 };
  f.auth.organizationId = 'foreign_org';
  assert.ok([403, 404, 409].includes((await api.owner(proper)).status));
  assert.equal(f.counts().tngo_enquiry_routing, 1);
  f.auth.organizationId = 'org_tngo';
  const accepted = await api.owner(proper); assert.equal(accepted.status, 200);
  assert.equal(accepted.headers.get('cache-control'), 'private, no-store');
  assert.equal(accepted.headers.get('referrer-policy'), 'no-referrer');
  const response = await accepted.json(); assert.equal(response.replayed, false);
  assert.equal((await f.read(response.request.requestId)).current.enquiry.id, previous.event.enquiryId);
  assert.doesNotMatch(JSON.stringify(response), privatePattern);
});

test('the actual internal reconciliation operations require the dedicated token and exact metadata-only bodies', async t => {
  const f = await fixture(t); const api = await f.endpoints();
  for (const authorization of ['', 'Bearer owner-cookie', `Bearer ${'e'.repeat(64)}`, `Basic ${secret}`]) {
    assert.equal((await api.bridge({ operation: 'next-reconciliations' }, { headers: { authorization } })).status, 401);
  }
  delete api.env.TNGO_ODOO_CRM_TOKEN;
  assert.equal((await api.bridge({ operation: 'next-reconciliations' })).status, 503);
  api.env.TNGO_ODOO_CRM_TOKEN = secret;
  for (const malformed of [
    { operation: 'next-reconciliations', companyId: 1 },
    { operation: 'read-reconciliation', requestId: 'valid-id', expectedVersion: '2' },
    { operation: 'ack-reconciliation', requestId: 'valid-id', expectedVersion: 2, companyId: 1 },
    { operation: 'ack-reconciliation', requestId: 'valid-id', expectedVersion: 2, outcome: 'created' },
  ]) assert.equal((await api.bridge(malformed)).status, 400, JSON.stringify(malformed));
  assert.equal(f.reads(), 0);
  const { item } = await f.requested();
  const next = await api.bridge({ operation: 'next-reconciliations' }); assert.equal(next.status, 200);
  assert.equal(next.headers.get('cache-control'), 'private, no-store');
  assert.equal(next.headers.get('referrer-policy'), 'no-referrer');
  assert.doesNotMatch(await next.text(), privatePattern);
  const read = await api.bridge({ operation: 'read-reconciliation', requestId: item.requestId, expectedVersion: 2 });
  assert.equal(read.status, 200); assert.deepEqual(await read.json(), item);
  const acknowledged = await api.bridge({ operation: 'ack-reconciliation', ...f.receipt(item) });
  assert.equal(acknowledged.status, 200);
  assert.deepEqual(await acknowledged.json(), { acknowledged: true, replayed: false, outcome: 'existing_lead' });
});

test('missing routing configuration and database faults leave the operation unavailable with sanitized responses', async t => {
  const f = await fixture(t); const api = await f.endpoints(); const old = await f.reviewed();
  const input = { eventId: old.event.id, expectedVersion: 2 }; const counts = f.counts();
  delete api.env.TNGO_ODOO_CRM_ROUTES_JSON;
  const unavailable = await api.owner(input); assert.ok([409, 503].includes(unavailable.status));
  assert.deepEqual(f.counts(), counts);
  api.env.TNGO_ODOO_CRM_ROUTES_JSON = f.env.TNGO_ODOO_CRM_ROUTES_JSON;
  f.control.failReads = true;
  const failed = await api.owner(input); assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /secret-token|synthetic@example|SELECT|Error:/);
  assert.deepEqual(f.counts(), counts);
});

test('a failed committed-source read makes pending reconciliation unavailable rather than appearing empty', async t => {
  const f = await fixture(t); const { item } = await f.requested(); const api = await f.endpoints();
  const counts = f.counts(), events = f.raw.prepare('SELECT * FROM outbox_events ORDER BY rowid').all();
  const prepare = f.db.prepare;
  f.db.prepare = sql => {
    function wrap(statement) {
      return {
        bind(...args) { return wrap(statement.bind(...args)); },
        first: (...args) => statement.first(...args),
        run: (...args) => statement.run(...args),
        async all(...args) {
          if (sql.includes('FROM brand_enquiries e')) throw new Error('Synthetic private SQL failure synthetic@example.invalid secret-token');
          return statement.all(...args);
        },
      };
    }
    return wrap(prepare(sql));
  };
  await assert.rejects(f.next(), { code: 'DELIVERY_UNAVAILABLE', status: 503 });
  const response = await api.bridge({ operation: 'next-reconciliations' });
  assert.equal(response.status, 503); assert.equal((await response.clone().json()).error, 'DELIVERY_UNAVAILABLE');
  assert.doesNotMatch(await response.text(), /synthetic@example|secret-token|SQL|Error:/);
  const status = await api.status(item.event.enquiryId); assert.equal(status.status, 503);
  assert.doesNotMatch(await status.text(), /synthetic@example|secret-token|SQL|Error:/);
  assert.deepEqual(f.counts(), counts); assert.deepEqual(f.raw.prepare('SELECT * FROM outbox_events ORDER BY rowid').all(), events);
});

test('owner status reports only verified request availability and never grants authority from a missing or blocked source', async t => {
  const f = await fixture(t); const api = await f.endpoints();
  f.auth.owner = false; assert.equal((await api.status('brand_enquiry_missing')).status, 403);
  f.auth.owner = true; f.auth.organizationId = 'foreign_org'; assert.equal((await api.status('brand_enquiry_missing')).status, 403);
  f.auth.organizationId = 'org_tngo'; assert.equal((await api.status('not-an-enquiry')).status, 400);
  assert.equal(f.reads(), 0);
  const old = await f.pending();
  assert.deepEqual(await (await api.status(old.event.enquiryId)).json(), { available: false, reason: 'blocked' });
  assert.equal((await f.patch(old.event.enquiryId, 'reviewed', 1)).status, 200);
  const ready = await api.status(old.event.enquiryId); assert.equal(ready.status, 200);
  assert.equal(ready.headers.get('cache-control'), 'private, no-store'); assert.equal(ready.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual(await ready.clone().json(), { available: true, reason: 'ready_to_request', eventId: old.event.id, expectedVersion: 2 });
  assert.doesNotMatch(await ready.text(), privatePattern);
  const counts = f.counts(); delete api.env.TNGO_ODOO_CRM_ROUTES_JSON;
  assert.deepEqual(await (await api.status(old.event.enquiryId)).json(), { available: false, reason: 'routing_unavailable' });
  assert.deepEqual(f.counts(), counts); api.env.TNGO_ODOO_CRM_ROUTES_JSON = f.env.TNGO_ODOO_CRM_ROUTES_JSON;
  const accepted = await f.request(old.event.id, 2), item = await f.read(accepted.request.requestId);
  await f.acknowledge(f.receipt(item));
  assert.deepEqual(await (await api.status(old.event.enquiryId)).json(), { available: false, reason: 'no_reconcilable_event' });
  for (const mutation of ["UPDATE brand_enquiries SET status='closed'", "UPDATE brand_enquiries SET status='spam'", "UPDATE brand_enquiries SET status='reviewed',consent_confirmed=0"]) {
    f.raw.exec(mutation);
    assert.deepEqual(await (await api.status(old.event.enquiryId)).json(), { available: false, reason: 'blocked' });
  }
});
