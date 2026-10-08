import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrmExporter, CrmExportError } from './index.js';
import { hash, snapshot } from './enquiry-snapshot.js';
import { validEntry } from './journal.js';

const routing = { schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
  verifiedAt: '2026-01-01T00:00:00.000Z', evidenceSha256: 'a'.repeat(64),
  routes: ['creator', 'teaching', 'advertising', 'brand'].map((intent, index) => ({ routeId: `tngo.${intent}`, teamId: 104 + index, stageId: 205 + index })),
};
const requestId = 'reconcile_tngo_enquiry_synthetic-1';
const initial = () => ({ persisted: true, id: 'brand_enquiry_synthetic', organizationId: 'org_tngo', publicReference: 'TNGO-SYNTHETIC',
  channelId: 'channel_tngo_originals', recipientLabel: 'Synthetic TNGo Advertising', senderName: 'Synthetic Sender',
  replyEmail: 'synthetic@example.invalid', country: '', subject: 'Synthetic enquiry', message: 'Synthetic enquiry for local tests only.',
  consentConfirmed: true, createdAt: '2026-01-01T00:00:00.000Z', status: 'new', version: 1,
  routing: { destination: 'tngo', routeId: 'tngo.advertising', recordedAt: '2026-01-01T00:00:00.000Z' },
});
const fingerprint = enquiry => hash(JSON.stringify(snapshot(enquiry, enquiry.id)));
const part = enquiry => ({ enquiry: structuredClone(enquiry), sourceSha256: hash(JSON.stringify(enquiry)) });
const event = enquiry => ({ id: `outbox_tngo_enquiry_synthetic-v${enquiry.version}`, enquiryId: enquiry.id, version: enquiry.version });

function fixture() {
  const original = initial(), entries = new Map(), calls = [];
  const state = { enquiry: structuredClone(original), request: null, rows: [], createOutcome: 'normal', findFailures: 0,
    writes: 0, failWriteAt: -1, persistedFailureAt: -1, verificationFails: false };
  const key = hash(`org_tngo:enquiry:${original.id}`);
  let locked = false;
  const store = { async withLock(operation) {
    assert.equal(locked, false); locked = true;
    try { return await operation({
      async read(actual) { assert.equal(actual, key); calls.push('journal-read'); return structuredClone(entries.get(key) ?? null); },
      async write(actual, entry) {
        assert.equal(actual, key); assert.equal(validEntry(entry), true); state.writes++; calls.push(`write:${entry.status}`);
        if (state.writes === state.failWriteAt) throw Error('private journal failure synthetic@example.invalid');
        entries.set(key, structuredClone(entry));
        if (state.writes === state.persistedFailureAt) throw Error('private result lost after durable write');
      },
    }); } finally { locked = false; }
  } };
  const source = {
    async get(id) { assert.equal(locked, true); assert.equal(id, original.id); calls.push('source'); return structuredClone(state.enquiry); },
    async getReconciliation(id, requested) { assert.equal(locked, true); assert.equal(id, original.id); assert.equal(requested, state.request.requestId); calls.push('reconciliation-source'); return structuredClone(state.request); },
  };
  const client = {
    async verifyRouting() {
      assert.equal(locked, false); calls.push('verify');
      if (state.verificationFails) throw Error('private routing verification failure');
    },
    async findByReference(reference, routeId) {
      assert.equal(locked, true); assert.equal(reference, `org_tngo:enquiry:${original.id}`); calls.push('find');
      assert.equal(routeId, state.enquiry.routing.routeId);
      if (state.findFailures-- > 0) throw Error('private lookup failure');
      return structuredClone(state.rows);
    },
    async createLead(values, routeId) {
      assert.equal(locked, true); assert.equal(entries.get(key).status, 'creating'); calls.push('create');
      assert.equal(routeId, state.enquiry.routing.routeId);
      const configured = routing.routes.find(item => item.routeId === routeId);
      assert.deepEqual([values.company_id, values.team_id, values.stage_id], [1, configured.teamId, configured.stageId]);
      if (state.createOutcome === 'reject') throw Error('private create result unknown');
      if (state.createOutcome !== 'missing') state.rows = [{ id: 701, company_id: [1, 'Synthetic TNGo'], team_id: [values.team_id, 'Synthetic team'],
        x_tngo_enquiry_ref: values.x_tngo_enquiry_ref, x_tngo_enquiry_hash: values.x_tngo_enquiry_hash }];
      if (state.createOutcome === 'lost') throw Error('private create reply lost');
      return 701;
    },
  };
  const exporter = createCrmExporter({ source, store, client, routing });
  function authorize(previous = original, current = { ...previous, status: 'reviewed', version: previous.version + 1,
    routing: { ...previous.routing, recordedAt: '2026-01-02T00:00:00.000Z' } }, requested = requestId) {
    state.enquiry = structuredClone(current);
    state.request = { requestId: requested, previousEvent: event(previous), event: event(current), previous: part(previous), current: part(current) };
    return state.request;
  }
  return { original, key, entries, calls, state, exporter, source, store, client, authorize,
    export: () => exporter.exportEnquiry(original.id), reconcile: () => exporter.reconcileEnquiry(original.id, state.request.requestId) };
}

async function rejects(operation, code) {
  await assert.rejects(operation, error => {
    assert.ok(error instanceof CrmExportError); assert.equal(error.code, code); assert.equal(error.message, code);
    assert.equal(error.cause, undefined); assert.doesNotMatch(JSON.stringify(error), /synthetic@example|private|SELECT/); return true;
  });
}

test('lost create followed by moderation confirms the original lead without rewriting its marker', async () => {
  const f = fixture(); f.state.createOutcome = 'lost';
  await rejects(f.export(), 'ODOO_FAILED'); assert.equal(f.entries.get(f.key).status, 'creating');
  const oldMarker = f.state.rows[0].x_tngo_enquiry_hash; const originalRows = structuredClone(f.state.rows);
  f.authorize(); const receipt = await f.reconcile();
  assert.deepEqual(receipt, { outcome: 'existing_lead', leadId: 701, previousFingerprint: fingerprint(f.original),
    currentFingerprint: fingerprint(f.state.enquiry), previousSourceSha256: hash(JSON.stringify(f.original)),
    sourceSha256: hash(JSON.stringify(f.state.enquiry)), requestId });
  assert.notEqual(receipt.previousFingerprint, receipt.previousSourceSha256);
  assert.equal(f.entries.get(f.key).fingerprint, oldMarker); assert.equal(f.entries.get(f.key).status, 'complete');
  assert.equal(f.entries.get(f.key).transitions.length, 1); assert.deepEqual(f.state.rows, originalRows);
  assert.equal(f.calls.filter(value => value === 'create').length, 1);
  assert.equal((await f.export()).status, 'reconciled'); assert.deepEqual(f.state.rows, originalRows);
  assert.doesNotMatch(JSON.stringify(f.entries.get(f.key)), /Synthetic Sender|synthetic@example|Synthetic enquiry/);
});

test('lost app acknowledgement replays the exact durable transition without another lead lookup', async () => {
  const f = fixture(); await f.export(); f.authorize(); const receipt = await f.reconcile();
  const finds = f.calls.filter(value => value === 'find').length, writes = f.state.writes;
  assert.deepEqual(await f.reconcile(), receipt); assert.equal(f.state.writes, writes);
  assert.equal(f.calls.filter(value => value === 'find').length, finds);
  f.state.request.event.id = 'outbox_tngo_enquiry_conflicting-event';
  await rejects(f.reconcile(), 'ENQUIRY_CHANGED'); assert.equal(f.state.writes, writes);
});

test('legacy creating/complete or absent journal with absent lead remains held', async () => {
  for (const status of ['creating', 'complete', null]) {
    const f = fixture();
    if (status) f.entries.set(f.key, { fingerprint: fingerprint(f.original), status, ...(status === 'complete' ? { leadId: 701 } : {}) });
    f.authorize(); await rejects(f.reconcile(), 'RECONCILIATION_REQUIRED');
    assert.equal(f.state.writes, 0); assert.equal(f.calls.includes('create'), false);
    assert.equal(f.entries.get(f.key)?.status ?? null, status);
  }
});

test('a durable prepared attempt can resolve not-created before a separate current-version export', async () => {
  const f = fixture(); f.state.findFailures = 1;
  await rejects(f.export(), 'ODOO_FAILED'); assert.equal(f.entries.get(f.key).status, 'prepared');
  assert.equal(f.calls.includes('create'), false);
  f.authorize(); const receipt = await f.reconcile();
  assert.equal(receipt.outcome, 'not_created'); assert.equal(receipt.leadId, null);
  const prepared = structuredClone(f.entries.get(f.key));
  assert.equal(prepared.status, 'prepared'); assert.equal(prepared.fingerprint, receipt.currentFingerprint);
  assert.equal(prepared.transitions[0].previousFingerprint, receipt.previousFingerprint);
  assert.equal(f.calls.includes('create'), false);
  assert.equal((await f.export()).status, 'created');
  assert.equal(f.calls.filter(value => value === 'create').length, 1);
  assert.equal(f.state.rows[0].x_tngo_enquiry_hash, receipt.currentFingerprint);
  assert.deepEqual(f.entries.get(f.key).transitions, prepared.transitions);
  assert.deepEqual(await f.reconcile(), receipt, 'historical no-create receipt stays idempotent after the authorized new attempt');
});

test('pre-create checkpoint failures preserve certainty and never send create', async () => {
  for (const [property, at, expectedStatus] of [['failWriteAt', 1, null], ['persistedFailureAt', 1, 'prepared'],
    ['failWriteAt', 2, 'prepared'], ['persistedFailureAt', 2, 'creating']]) {
    const f = fixture(); f.state[property] = at;
    await rejects(f.export(), 'STORE_FAILED');
    assert.equal(f.calls.includes('create'), false); assert.equal(f.entries.get(f.key)?.status ?? null, expectedStatus);
    f.authorize();
    if (expectedStatus === 'prepared') assert.equal((await f.reconcile()).outcome, 'not_created');
    else await rejects(f.reconcile(), 'RECONCILIATION_REQUIRED');
  }
});

test('failed and uncertain reconciliation writes safely retry one original lead', async () => {
  for (const property of ['failWriteAt', 'persistedFailureAt']) {
    const f = fixture(); f.state.createOutcome = 'lost'; await rejects(f.export(), 'ODOO_FAILED'); f.authorize();
    f.state[property] = f.state.writes + 1;
    await rejects(f.reconcile(), 'STORE_FAILED');
    const receipt = await f.reconcile(); assert.equal(receipt.outcome, 'existing_lead');
    assert.equal(f.entries.get(f.key).transitions.length, 1);
    assert.equal(f.calls.filter(value => value === 'create').length, 1);
  }
});

test('failed complete checkpoint after verified create is reconciled after moderation', async () => {
  const f = fixture(); f.state.failWriteAt = 3;
  await rejects(f.export(), 'STORE_FAILED'); assert.equal(f.entries.get(f.key).status, 'creating');
  f.authorize(); assert.equal((await f.reconcile()).outcome, 'existing_lead');
  assert.equal(f.calls.filter(value => value === 'create').length, 1);
});

test('duplicates, wrong company/team/reference/hash and changed recorded lead ID cannot reconcile', async () => {
  for (const [mutate, code] of [
    [rows => rows.push({ ...rows[0], id: 702 }), 'DUPLICATE_LEAD'],
    [rows => { rows[0].company_id = [2, 'Other']; }, 'LEAD_MISMATCH'],
    [rows => { rows[0].team_id = [999, 'Other']; }, 'LEAD_MISMATCH'],
    [rows => { delete rows[0].team_id; }, 'LEAD_MISMATCH'],
    [rows => { rows[0].x_tngo_enquiry_ref = 'org_tngo:enquiry:another'; }, 'LEAD_MISMATCH'],
    [rows => { rows[0].x_tngo_enquiry_hash = '0'.repeat(64); }, 'LEAD_MISMATCH'],
    [rows => { rows[0].id = 702; }, 'LEAD_MISMATCH'],
  ]) {
    const f = fixture(); await f.export(); f.authorize(); mutate(f.state.rows);
    await rejects(f.reconcile(), code); assert.equal(f.entries.get(f.key).transitions, undefined);
    assert.equal(f.calls.filter(value => value === 'create').length, 1);
  }
});

test('native routing verification failure prevents source reads, journal work and recovery', async () => {
  const f = fixture(); f.state.verificationFails = true;
  await rejects(f.export(), 'ODOO_FAILED');
  assert.deepEqual(f.calls, ['verify']); assert.equal(f.state.writes, 0);
  f.authorize(); await rejects(f.reconcile(), 'ODOO_FAILED');
  assert.deepEqual(f.calls, ['verify', 'verify']); assert.equal(f.entries.size, 0);
});

test('lead stage progression is compatible when the original configured team and marker remain intact', async () => {
  const f = fixture(); await f.export(); f.state.rows[0].stage_id = [999, 'Later stage'];
  f.authorize(); assert.equal((await f.reconcile()).outcome, 'existing_lead');
  assert.equal(f.calls.filter(value => value === 'create').length, 1);
});

test('changed content/intent, closed/spam/withdrawn and malformed authorization fail before lead lookup', async () => {
  const mutations = [
    request => { request.current.enquiry.message += ' changed'; },
    request => { request.current.enquiry.replyEmail = 'other@example.invalid'; },
    request => { request.current.enquiry.recipientLabel = 'Other recipient'; },
    request => { request.current.enquiry.routing.routeId = 'tngo.brand'; },
    request => { request.current.enquiry.organizationId = 'other'; },
    request => { request.current.enquiry.status = 'closed'; },
    request => { request.current.enquiry.status = 'spam'; },
    request => { request.current.enquiry.consentConfirmed = false; },
    request => { request.previous.enquiry.status = 'closed'; },
    request => { request.previous.enquiry.consentConfirmed = false; },
    request => { request.current.enquiry.extra = 'not an envelope field'; },
    request => { request.current.enquiry.version = 1; request.event.version = 1; },
    request => { request.event.enquiryId = 'brand_enquiry_foreign'; },
    request => { request.event.version = 7; },
    request => { request.previousEvent.id = request.event.id; },
    request => { request.requestId = 'reconcile_tngo_enquiry_other'; },
  ];
  for (const mutate of mutations) {
    const f = fixture(); f.entries.set(f.key, { fingerprint: fingerprint(f.original), status: 'prepared' });
    f.authorize(); mutate(f.state.request);
    for (const side of ['previous', 'current']) f.state.request[side].sourceSha256 = hash(JSON.stringify(f.state.request[side].enquiry));
    await assert.rejects(f.exporter.reconcileEnquiry(f.original.id, requestId), CrmExportError);
    assert.equal(f.calls.includes('find'), false); assert.equal(f.state.writes, 0);
  }
  const f = fixture(); f.authorize(); f.state.request.current.sourceSha256 = '0'.repeat(64);
  await rejects(f.reconcile(), 'ENQUIRY_CHANGED'); assert.equal(f.calls.includes('find'), false);
});

test('successive authorized versions retain one original remote fingerprint and append history', async () => {
  const f = fixture(); await f.export(); const marker = f.entries.get(f.key).fingerprint;
  f.authorize(); await f.reconcile(); const second = structuredClone(f.state.enquiry);
  f.authorize(second, { ...second, status: 'forwarded', version: 3,
    routing: { ...second.routing, recordedAt: '2026-01-03T00:00:00.000Z' } }, 'reconcile_tngo_enquiry_synthetic-2');
  assert.equal((await f.reconcile()).outcome, 'existing_lead');
  assert.equal(f.entries.get(f.key).fingerprint, marker); assert.equal(f.entries.get(f.key).transitions.length, 2);
  assert.equal((await f.export()).status, 'reconciled'); assert.equal(f.calls.filter(value => value === 'create').length, 1);
});

test('malformed journal transitions and unsupported routing fail without provider calls', async () => {
  const f = fixture(); await f.export(); f.authorize(); await f.reconcile();
  const valid = structuredClone(f.entries.get(f.key)); assert.equal(validEntry(valid), true);
  for (const mutate of [
    entry => { entry.transitions[0].sourceSha256 = 'not a hash'; },
    entry => { entry.transitions.push(structuredClone(entry.transitions[0])); },
    entry => { entry.transitions[0].leadId = 999; },
    entry => { entry.transitions[0].email = 'private@example.invalid'; },
    entry => { entry.fingerprint = entry.transitions[0].currentFingerprint; },
  ]) { const entry = structuredClone(valid); mutate(entry); assert.equal(validEntry(entry), false); }
  assert.throws(() => createCrmExporter({ source: f.source, store: f.store, client: f.client }), { code: 'ROUTING_UNAVAILABLE' });
  const unavailable = fixture(); unavailable.state.enquiry.routing.routeId = 'manufacturer.sales';
  await rejects(unavailable.export(), 'ROUTING_UNAVAILABLE'); assert.equal(unavailable.state.writes, 0); assert.equal(unavailable.calls.includes('find'), false);
});
