import assert from 'node:assert/strict';
import test from 'node:test';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testRequest } from './helpers/tngo-enquiry-fixture.mjs';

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
  const patch = (id, body, options = {}) => route.PATCH(new Request('https://tngo.tv/api/studio/brand-enquiries/' + id, {
    method: 'PATCH', headers: { origin: 'https://tngo.tv', 'content-type': 'application/json', ...options.headers },
    body: options.rawBody ?? JSON.stringify(body),
  }), { params: Promise.resolve({ enquiryId: id }) });
  async function pending() {
    assert.equal((await f.post()).status, 201);
    return { enquiryId: f.raw.prepare('SELECT id FROM brand_enquiries ORDER BY rowid DESC LIMIT 1').get().id };
  }
  return { ...f, auth, patch, pending, reads: () => reads };
}

function addManufacturerEnquiry(f) {
  f.raw.prepare(`INSERT INTO brand_enquiries(id,public_reference,organization_id,channel_id,recipient_label,recipient_email,
    sender_name,reply_email,country,subject,message,message_sha256,create_idempotency_key,create_request_sha256,status,version,consent_confirmed,created_at,updated_at)
    VALUES('brand_enquiry_manufacturer','MANUFACTURER-TEST','org_tngo','channel_tngo_originals','Manufacturer contact','contact@example.invalid',
      'Synthetic Sender','sender@example.invalid','','Product question','Synthetic manufacturer enquiry.',?,'manufacturer-test-key',?,'new',1,1,?,?)`)
    .run('a'.repeat(64), 'b'.repeat(64), new Date().toISOString(), new Date().toISOString());
}

test('actual review and forwarding retain the original routing proof and outbox evidence', async t => {
  const f = await fixture(t); const item = await f.pending();
  const evidenceBefore = {
    routing: f.raw.prepare('SELECT * FROM tngo_enquiry_routing').all(),
    events: f.raw.prepare('SELECT * FROM outbox_events').all(),
  };
  for (const [expectedVersion, status] of [[1, 'reviewed'], [2, 'forwarded']]) {
    const response = await f.patch(item.enquiryId, { status, expectedVersion });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { enquiry: { id: item.enquiryId, status, version: expectedVersion + 1 } });
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  }
  assert.deepEqual(f.raw.prepare('SELECT * FROM tngo_enquiry_routing').all(), evidenceBefore.routing);
  assert.deepEqual(f.raw.prepare('SELECT * FROM outbox_events').all(), evidenceBefore.events);
  const audits = f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='brand_enquiry.status_changed' ORDER BY rowid").all();
  assert.deepEqual(audits.map(row => JSON.parse(row.payload_json)), [
    { fromStatus: 'new', toStatus: 'reviewed', fromVersion: 1, toVersion: 2 },
    { fromStatus: 'reviewed', toStatus: 'forwarded', fromVersion: 2, toVersion: 3 },
  ]);
  assert.doesNotMatch(JSON.stringify(audits), /Synthetic Person|synthetic@example|sourceSha256|leadId/);
  assert.equal(f.reads(), 2);
});
test('closed, spam and withdrawn consent update status without new routing or outbox records', async t => {
  for (const status of ['closed', 'spam', 'reviewed', 'forwarded']) {
    const f = await fixture(t); const item = await f.pending();
    if (status === 'reviewed' || status === 'forwarded') f.raw.exec('UPDATE brand_enquiries SET consent_confirmed=0');
    const response = await f.patch(item.enquiryId, { status, expectedVersion: 1 });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).enquiry.status, status);
    assert.equal(f.counts().tngo_enquiry_routing, 1); assert.equal(f.counts().outbox_events, 1);
    assert.equal(f.raw.prepare('SELECT processed_at FROM outbox_events').get().processed_at, null);
    assert.equal(f.raw.prepare('SELECT consent_confirmed FROM brand_enquiries').get().consent_confirmed, ['closed', 'spam'].includes(status) ? 1 : 0);
  }
});
test('manufacturer processing creates no TNGo routing or outbox records', async t => {
  const f = await fixture(t);
  addManufacturerEnquiry(f);
  const response = await f.patch('brand_enquiry_manufacturer', { status: 'forwarded', expectedVersion: 1 });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enquiry: { id: 'brand_enquiry_manufacturer', status: 'forwarded', version: 2 } });
  assert.equal(f.counts().tngo_enquiry_routing, 0); assert.equal(f.counts().outbox_events, 0);
});

test('manufacturer moderation remains available before the optional TNGo routing migration', async t => {
  const f = await fixture(t, { migration: false }); addManufacturerEnquiry(f);
  assert.equal(f.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tngo_enquiry_routing'").get(), undefined);
  const response = await f.patch('brand_enquiry_manufacturer', { status: 'reviewed', expectedVersion: 1 });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enquiry: { id: 'brand_enquiry_manufacturer', status: 'reviewed', version: 2 } });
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
  f.auth.owner = false; assert.equal((await f.patch(item.enquiryId, body)).status, 403);
  f.auth.owner = true; assert.equal((await f.patch(item.enquiryId, body, { headers: { origin: 'https://foreign.invalid' } })).status, 403);
  assert.equal(f.reads(), 0);
  f.auth.organizationId = 'other'; assert.equal((await f.patch(item.enquiryId, body)).status, 404);
  f.auth.organizationId = 'org_tngo';
  assert.equal((await f.patch('brand_enquiry_missing', body)).status, 404);
  assert.equal((await f.patch(item.enquiryId, { ...body, expectedVersion: 2 })).status, 409);
  assert.equal((await f.patch(item.enquiryId, body)).status, 200);
  const counts = f.counts();
  assert.equal((await f.patch(item.enquiryId, body)).status, 409);
  assert.deepEqual(f.counts(), counts);
});

test('failed or suppressed audit/update writes cannot leave a partial moderation transaction', async t => {
  for (const [control, index] of [['failAt', 0], ['failAt', 1], ['failAt', 2], ['skipAt', 0], ['skipAt', 1]]) {
    const f = await fixture(t); const item = await f.pending();
    const counts = f.counts(); const original = f.raw.prepare('SELECT * FROM brand_enquiries').get();
    f.control[control] = index;
    const failed = await f.patch(item.enquiryId, { status: 'reviewed', expectedVersion: 1 });
    assert.ok([409, 503].includes(failed.status), `${control}:${index}`);
    assert.doesNotMatch(await failed.text(), /secret-token|synthetic@example|SELECT|Error:/);
    assert.deepEqual(f.counts(), counts);
    assert.deepEqual(f.raw.prepare('SELECT * FROM brand_enquiries').get(), original);
    f.control[control] = -1;
    assert.equal((await f.patch(item.enquiryId, { status: 'reviewed', expectedVersion: 1 })).status, 200);
  }
});

test('version or consent changed after the read cannot produce a stale status audit', async t => {
  for (const mutation of ["UPDATE brand_enquiries SET status='closed',version=2", 'UPDATE brand_enquiries SET consent_confirmed=0']) {
    const f = await fixture(t); const item = await f.pending(); const counts = f.counts();
    const batch = f.db.batch;
    f.db.batch = async statements => { f.raw.exec(mutation); return batch(statements); };
    const response = await f.patch(item.enquiryId, { status: 'reviewed', expectedVersion: 1 });
    assert.equal(response.status, 409);
    assert.deepEqual(f.counts(), counts);
    assert.notEqual(f.raw.prepare('SELECT status FROM brand_enquiries').get().status, 'reviewed');
  }
});

test('database read faults are sanitized and do not write', async t => {
  const f = await fixture(t); const item = await f.pending(); const counts = f.counts();
  f.control.failReads = true;
  const response = await f.patch(item.enquiryId, { status: 'reviewed', expectedVersion: 1 });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /secret-token|synthetic@example|SELECT|Error:/);
  assert.deepEqual(f.counts(), counts);
});

