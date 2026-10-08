import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrmExporter, CrmExportError } from './index.js';

const routing = { schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
  verifiedAt: '2026-01-01T00:00:00.000Z', evidenceSha256: 'a'.repeat(64),
  routes: [{ routeId: 'tngo.advertising', teamId: 106, stageId: 215 }] };

const enquiry = () => ({
  persisted: true, id: 'enquiry-test-1', organizationId: 'org_tngo', publicReference: 'TN-TEST-001',
  channelId: 'channel-test', recipientLabel: 'TNGo business', senderName: 'Synthetic Sender',
  replyEmail: 'synthetic@example.test', country: 'United States', subject: 'Synthetic enquiry',
  message: '<script>alert("synthetic")</script> & message\nNext line', consentConfirmed: true,
  createdAt: '2026-09-24T10:00:00.000Z', status: 'new', version: 1,
  routing: { destination: 'tngo', routeId: 'tngo.advertising', recordedAt: '2026-09-24T10:00:00.000Z' },
});
function fixture(options = {}) {
  const entries = new Map(), events = [], state = { enquiry: enquiry(), rows: [] };
  let queue = Promise.resolve();
  const store = { withLock(operation) {
    const result = queue.then(() => operation({
      async read(key) { events.push('read'); return structuredClone(entries.get(key) ?? null); },
      async write(key, entry) { events.push(entry.status); entries.set(key, structuredClone(entry)); },
    }));
    queue = result.catch(() => {});
    return result;
  } };
  const client = {
    async verifyRouting() { events.push('verify'); },
    async findByReference(reference, routeId) {
      assert.equal(reference, `org_tngo:enquiry:${state.enquiry.id}`); assert.equal(routeId, state.enquiry.routing.routeId);
      events.push('find'); return structuredClone(state.rows);
    },
    async createLead(values, routeId) {
      assert.equal(routeId, state.enquiry.routing.routeId);
      events.push('create'); state.values = structuredClone(values);
      state.rows = [{ id: 41, company_id: [1, 'TNGo'], team_id: [values.team_id, 'Synthetic team'], x_tngo_enquiry_ref: values.x_tngo_enquiry_ref, x_tngo_enquiry_hash: values.x_tngo_enquiry_hash }];
      return 41;
    },
    ...options.client,
  };
  const service = createCrmExporter({ source: { async get(id) { events.push('get'); assert.equal(id, state.enquiry.id); return state.enquiry; }, ...options.source }, store: options.store ?? store, client, routing });
  return { service, entries, events, state, client };
}
const rejects = (promise, expected) => assert.rejects(promise, error => {
  assert.ok(error instanceof CrmExportError);
  assert.equal(error.code, expected);
  assert.equal(error.message, expected);
  assert.equal(error.cause, undefined);
  assert.ok(!JSON.stringify(error).includes('synthetic@example.test'));
  return true;
});

test('exports only committed routed data with fixed IDs, escaped HTML and no ledger PII', async () => {
  const f = fixture();
  f.state.enquiry.partner_id = 999; f.state.enquiry.company_id = 2;
  assert.deepEqual(await f.service.exportEnquiry('enquiry-test-1'), { status: 'created', leadId: 41 });
  assert.deepEqual(f.events, ['verify', 'get', 'read', 'prepared', 'find', 'creating', 'create', 'find', 'complete']);
  const v = f.state.values;
  assert.deepEqual([v.company_id, v.team_id, v.stage_id, v.type], [1, 106, 215, 'opportunity']);
  assert.equal(v.user_id, false);
  assert.equal(v.x_tngo_enquiry_ref, 'org_tngo:enquiry:enquiry-test-1');
  assert.match(v.x_tngo_enquiry_hash, /^[a-f0-9]{64}$/);
  assert.match(v.description, /&lt;script&gt;alert\(&quot;synthetic&quot;\)&lt;\/script&gt; &amp; message<br>Next line/);
  assert.ok(!v.description.includes('<script>')); assert.equal(v.partner_id, undefined);
  assert.deepEqual(Object.keys(v).sort(), ['company_id', 'contact_name', 'description', 'email_from', 'name', 'stage_id', 'team_id', 'type', 'user_id', 'x_tngo_enquiry_hash', 'x_tngo_enquiry_ref'].sort());
  const [[key, entry]] = f.entries;
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.deepEqual(entry, { fingerprint: v.x_tngo_enquiry_hash, status: 'complete', leadId: 41 });
  assert.ok(!JSON.stringify([...f.entries]).includes('enquiry-test-1'));
  assert.ok(!JSON.stringify([...f.entries]).includes('synthetic@example.test'));
});

test('optional native country stays empty without inventing a location', async () => {
  const f = fixture();
  f.state.enquiry.country = '';
  assert.equal((await f.service.exportEnquiry('enquiry-test-1')).status, 'created');
  assert.match(f.state.values.description, /Country: <\/li>/);
  assert.ok(!f.state.values.description.includes('United States'));
  for (const country of [null, undefined, '\u0000', 'x'.repeat(129)]) {
    const invalid = fixture(); invalid.state.enquiry.country = country;
    await rejects(invalid.service.exportEnquiry('enquiry-test-1'), 'INVALID_ENQUIRY');
    assert.ok(!invalid.events.includes('create'));
  }
});

test('same reference reconciles without another create, including concurrent calls', async () => {
  const f = fixture();
  const results = await Promise.all([f.service.exportEnquiry('enquiry-test-1'), f.service.exportEnquiry('enquiry-test-1')]);
  assert.deepEqual(results.map(r => r.status), ['created', 'reconciled']);
  assert.equal(f.events.filter(e => e === 'create').length, 1);
});

test('reconciles an existing lead even when local ledger is absent', async () => {
  const first = fixture(); await first.service.exportEnquiry('enquiry-test-1');
  const f = fixture(); f.state.rows = first.state.rows;
  assert.deepEqual(await f.service.exportEnquiry('enquiry-test-1'), { status: 'reconciled', leadId: 41 });
  assert.ok(!f.events.includes('create'));
});

test('rejects public payloads, extra arguments, wrong identity and uncommitted records', async () => {
  for (const args of [[enquiry()], [''], ['has space'], ['enquiry-test-1', {}]]) {
    const f = fixture(); await rejects(f.service.exportEnquiry(...args), 'INVALID_ARGUMENT'); assert.equal(f.events.length, 0);
  }
  for (const delta of [{ persisted: false }, { organizationId: 'other-org' }, { id: 'different-id' }, { version: 0 }, { createdAt: 'today' }, { status: 'unknown' }, { replyEmail: 'invalid' }, { message: '' }]) {
    const f = fixture({ source: { get: async () => ({ ...enquiry(), ...delta }) } });
    await rejects(f.service.exportEnquiry('enquiry-test-1'), 'INVALID_ENQUIRY'); assert.ok(!f.events.includes('find'));
  }
});

test('requires explicit TNGo route and consent; historic manufacturer rows cannot export', async () => {
  for (const routing of [undefined, {}, { destination: 'manufacturer' }, { ...enquiry().routing, routeId: '' }, { ...enquiry().routing, recordedAt: 'unknown' }]) {
    const f = fixture(); f.state.enquiry.routing = routing;
    await rejects(f.service.exportEnquiry('enquiry-test-1'), 'NOT_ROUTED_TO_TNGO'); assert.ok(!f.events.includes('find'));
  }
  const f = fixture(); f.state.enquiry.consentConfirmed = false;
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'CONSENT_REQUIRED');
  for (const status of ['spam', 'closed']) {
    const f = fixture(); f.state.enquiry.status = status;
    await rejects(f.service.exportEnquiry('enquiry-test-1'), 'INELIGIBLE_ENQUIRY');
  }
});

test('changed committed content cannot update a lead or reuse the old export', async () => {
  const f = fixture(); await f.service.exportEnquiry('enquiry-test-1');
  f.state.enquiry.message = 'Changed committed message'; f.state.enquiry.version++;
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'ENQUIRY_CHANGED');
  assert.equal(f.events.filter(e => e === 'create').length, 1);
});

test('uncertain create keeps creating checkpoint and empty retries never create again', async () => {
  const f = fixture({ client: { async createLead() { throw new Error('synthetic@example.test secret'); } } });
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'ODOO_FAILED');
  assert.equal([...f.entries.values()][0].status, 'creating');
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'RECONCILIATION_REQUIRED');
  assert.equal(f.events.filter(e => e === 'creating').length, 1);
});

test('server-created lead is reconciled after the create response is lost', async () => {
  const f = fixture(), create = f.client.createLead;
  f.client.createLead = async (values, routeId) => { await create(values, routeId); throw new Error('lost reply'); };
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'ODOO_FAILED');
  assert.deepEqual(await f.service.exportEnquiry('enquiry-test-1'), { status: 'reconciled', leadId: 41 });
  assert.equal(f.events.filter(e => e === 'create').length, 1);
});

test('successful create with missing readback also remains reconciliation-only', async () => {
  const f = fixture({ client: { async createLead() { return 41; } } });
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'RECONCILIATION_REQUIRED');
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'RECONCILIATION_REQUIRED');
  assert.equal([...f.entries.values()][0].status, 'creating');
});

test('duplicate, wrong-company/team, wrong-reference, wrong-hash or replaced leads fail closed', async () => {
  for (const mutation of [
    rows => rows.push({ ...rows[0], id: 42 }),
    rows => { rows[0].company_id = [2, 'Other']; },
    rows => { rows[0].team_id = [999, 'Other']; },
    rows => { delete rows[0].team_id; },
    rows => { rows[0].x_tngo_enquiry_ref = 'another-ref'; },
    rows => { rows[0].x_tngo_enquiry_hash = '0'.repeat(64); },
    rows => { rows[0].id = 42; },
  ]) {
    const f = fixture(); await f.service.exportEnquiry('enquiry-test-1'); mutation(f.state.rows);
    await rejects(f.service.exportEnquiry('enquiry-test-1'), f.state.rows.length > 1 ? 'DUPLICATE_LEAD' : 'LEAD_MISMATCH');
    assert.equal(f.events.filter(e => e === 'create').length, 1);
  }
});

test('completed lead disappearance never triggers replacement', async () => {
  const f = fixture(); await f.service.exportEnquiry('enquiry-test-1'); f.state.rows = [];
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'RECONCILIATION_REQUIRED');
  assert.equal(f.events.filter(e => e === 'create').length, 1);
});

test('failed checkpoint cannot send a create; malformed ledger fails before Odoo', async () => {
  const f = fixture({ store: { withLock: operation => operation({ read: async () => null, write: async () => { throw new Error('synthetic@example.test'); } }) } });
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'STORE_FAILED'); assert.ok(!f.events.includes('create'));
  const g = fixture({ store: { withLock: operation => operation({ read: async () => ({ status: 'creating', fingerprint: 'x', email: 'synthetic@example.test' }) }) } });
  await rejects(g.service.exportEnquiry('enquiry-test-1'), 'INVALID_STORED_STATE'); assert.ok(!g.events.includes('find'));
});

test('source and transport exception details cannot cross the exporter boundary', async () => {
  const f = fixture({ source: { get: async () => { throw new Error('synthetic@example.test'); } } });
  await rejects(f.service.exportEnquiry('enquiry-test-1'), 'SOURCE_FAILED');
  const g = fixture({ client: { findByReference: async () => { throw new Error('synthetic@example.test'); } } });
  await rejects(g.service.exportEnquiry('enquiry-test-1'), 'ODOO_FAILED');
});
