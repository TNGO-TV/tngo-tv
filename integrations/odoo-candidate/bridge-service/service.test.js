import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createCatalogPusher } from './catalog.js';
import { createEnquiryBridge } from './enquiries.js';
import { BridgeError } from './errors.js';
import { main } from './cli.js';
import { routingFixture } from '../test-support/routing.js';

const origin = 'https://tngo.tv', time = '2026-09-25T12:00:00.000Z';
const state = () => ({ schemaVersion: 1, companyId: 1, websiteId: 1,
  catalog: { source: 'odoo_native', updatedAt: time, company: { id: 1, name: 'TNGo' }, courses: [{ odoo_course_id: 1, title: 'Course', course_type: 'training', visibility: 'members', enrollment_policy: 'invite' }] },
  mappings: [{ programmeId: 'course_1', odooCourseId: 1, companyId: 1, websiteId: 1 }], lastSync: { at: time, ok: true, code: 'SYNCED', courseCount: 1 } });
function memory(initial = null) {
  let saved = structuredClone(initial), locked = false;
  return { writes: [], failCompleted: false, read: async () => structuredClone(saved), async transaction(operation) {
    if (locked) throw new BridgeError('WRITER_BUSY'); locked = true;
    try { return await operation({ read: this.read, write: async value => {
      if (this.failCompleted && value.pending === null) throw new Error('private disk error');
      saved = structuredClone(value); this.writes.push(structuredClone(value));
    } }); } finally { locked = false; }
  } };
}

test('catalog captures one atomic state and persists pending before network', async () => {
  let reads = 0; const journal = memory();
  const source = state(); source.unrelatedPrivateField = 'must never send';
  const pusher = createCatalogPusher({ origin, sourceStore: { read: async () => { reads++; return source; } }, journalStore: journal,
    client: { pushCatalog: async envelope => {
      assert.deepEqual((await journal.read()).pending, envelope);
      assert.equal(envelope.sequence, 1); assert.deepEqual(envelope.state, state());
      return { ok: true, code: 'STORED', sequence: 1 };
    } } });
  assert.deepEqual(await pusher.push(), { ok: true, code: 'STORED', sequence: 1, courseCount: 1, mappingCount: 1 });
  assert.equal(reads, 1); assert.equal((await journal.read()).nextSequence, 2); assert.equal((await journal.read()).pending, null);
});

test('uncertain push resumes exact journaled envelope even when source changed', async () => {
  const journal = memory(), sent = []; let reads = 0, fail = true;
  const pusher = createCatalogPusher({ origin, sourceStore: { read: async () => { reads++; const value = state(); value.catalog.company.name = `Read ${reads}`; return value; } }, journalStore: journal,
    client: { pushCatalog: async envelope => { sent.push(structuredClone(envelope)); if (fail) throw new BridgeError('TIMEOUT'); return { ok: true, code: 'REPLAYED', sequence: envelope.sequence }; } } });
  await assert.rejects(pusher.push(), { code: 'TIMEOUT' }); fail = false;
  assert.equal((await pusher.push()).code, 'REPLAYED');
  assert.deepEqual(sent[0], sent[1]); assert.equal(reads, 1);
});

test('post-success journal failure retains pending for safe replay', async () => {
  const journal = memory(); journal.failCompleted = true;
  const sequences = [];
  const pusher = createCatalogPusher({ origin, sourceStore: { read: async () => state() }, journalStore: journal,
    client: { pushCatalog: async envelope => { sequences.push(envelope.sequence); return { ok: true, code: sequences.length === 1 ? 'STORED' : 'REPLAYED', sequence: envelope.sequence }; } } });
  await assert.rejects(pusher.push(), { code: 'BRIDGE_FAILED' });
  assert.equal((await journal.read()).pending.sequence, 1); journal.failCompleted = false;
  await pusher.push(); assert.deepEqual(sequences, [1, 1]);
});

test('missing source, wrong scope and changed journal origin never send', async () => {
  for (const raw of [null, { ...state(), companyId: 2 }]) {
    const journal = memory(); let calls = 0;
    const pusher = createCatalogPusher({ origin, sourceStore: { read: async () => raw }, journalStore: journal, client: { pushCatalog: async () => { calls++; } } });
    await assert.rejects(pusher.push()); assert.equal(calls, 0); assert.equal(journal.writes.length, 0);
  }
  const pusher = createCatalogPusher({ origin, sourceStore: { read: async () => state() }, journalStore: memory({ schemaVersion: 1, origin: 'https://tngotv.com', nextSequence: 1, pending: null }), client: { pushCatalog: async () => assert.fail() } });
  await assert.rejects(pusher.push(), { code: 'INVALID_STORED_STATE' });
});

test('stale sequence is not repaired automatically and pending remains', async () => {
  const journal = memory(); let calls = 0;
  const pusher = createCatalogPusher({ origin, sourceStore: { read: async () => state() }, journalStore: journal, client: { pushCatalog: async () => { calls++; throw new BridgeError('STALE_SEQUENCE'); } } });
  await assert.rejects(pusher.push(), { code: 'STALE_SEQUENCE' });
  assert.equal(calls, 1); assert.equal((await journal.read()).nextSequence, 1); assert.ok((await journal.read()).pending);
});

function enquiryFixture() {
  const event = { id: 'outbox_tngo_enquiry_fixture', enquiryId: 'brand_enquiry_fixture', version: 1 };
  const enquiry = { persisted: true, id: event.enquiryId, organizationId: 'org_tngo', publicReference: 'TNGo-example', channelId: 'channel_tngo', recipientLabel: 'TNGo Advertising', senderName: 'Synthetic Sender', replyEmail: 'synthetic@example.test', country: '', subject: 'Synthetic request', message: 'An explicitly routed synthetic enquiry.', consentConfirmed: true, createdAt: time, status: 'new', version: 1, routing: { destination: 'tngo', routeId: 'tngo.advertising', recordedAt: time } };
  let locked = false, rows = [];
  const entries = new Map(), calls = [], options = { failCreate: false, failAck: false, readVersion: 1 };
  const crmStore = { async withLock(operation) {
    assert.equal(locked, false); locked = true; calls.push('lock');
    try { return await operation({ read: async key => structuredClone(entries.get(key) ?? null), write: async (key, value) => { entries.set(key, structuredClone(value)); calls.push(value.status); } }); }
    finally { locked = false; calls.push('unlock'); }
  } };
  const odooClient = { async verifyRouting() { return { verified: true }; }, async findByReference() { calls.push('find'); return rows; }, async createLead(values) {
    calls.push('create'); if (options.failCreate) throw Error('private upstream body');
    rows = [{ id: 41, company_id: [1, 'TNGo'], team_id: [values.team_id, 'Synthetic route'], x_tngo_enquiry_ref: values.x_tngo_enquiry_ref, x_tngo_enquiry_hash: values.x_tngo_enquiry_hash }]; return 41;
  } };
  const client = { async nextEnquiries() { return [event]; }, async readEnquiry(received) {
    assert.equal(locked, true, 'fresh app source read must happen inside existing exporter journal lock');
    calls.push('read'); assert.deepEqual(received, event);
    const record = { ...enquiry, version: options.readVersion };
    return { event, enquiry: record, sourceSha256: createHash('sha256').update(JSON.stringify(record)).digest('hex') };
  }, async ackEnquiry(received, receipt) {
    calls.push('ack'); assert.equal(locked, false); assert.deepEqual(received, event); assert.equal(receipt.leadId, 41);
    assert.equal([...entries.values()][0].status, 'complete');
    assert.equal(receipt.sourceSha256, createHash('sha256').update(JSON.stringify(enquiry)).digest('hex'));
    if (options.failAck) throw new BridgeError('TIMEOUT'); return { acknowledged: true, replayed: false };
  } };
  return { bridge: createEnquiryBridge({ client, crmStore, odooClient, routing: routingFixture }), client, crmStore, odooClient, calls, options, entries };
}

test('CRM exports fresh committed source under journal lock before acknowledging', async () => {
  const f = enquiryFixture();
  assert.deepEqual(await f.bridge.run(), { ok: true, code: 'ENQUIRIES_PROCESSED', acknowledged: 1, created: 1, reconciled: 0, held: 0 });
  assert.deepEqual(f.calls, ['lock', 'read', 'prepared', 'find', 'creating', 'create', 'find', 'complete', 'unlock', 'ack']);
  assert.ok(!JSON.stringify([...f.entries]).includes('Synthetic')); assert.ok(!JSON.stringify([...f.entries]).includes('@'));
});

test('uncertain CRM create stops without ack or automatic replacement', async () => {
  const f = enquiryFixture(); f.options.failCreate = true;
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' });
  assert.ok(!f.calls.includes('ack')); assert.equal([...f.entries.values()][0].status, 'creating');
  await assert.rejects(f.bridge.run(), { code: 'RECONCILIATION_REQUIRED' });
  assert.equal(f.calls.filter(value => value === 'create').length, 1);
});

test('uncertain ack reruns reconciliation, then retries ack with the same source digest', async () => {
  const f = enquiryFixture(); f.options.failAck = true;
  await assert.rejects(f.bridge.run(), { code: 'TIMEOUT' });
  f.options.failAck = false;
  assert.equal((await f.bridge.run()).reconciled, 1);
  assert.equal(f.calls.filter(value => value === 'create').length, 1);
  assert.equal(f.calls.filter(value => value === 'ack').length, 2);
});

test('changed source stops before CRM lookups or ack', async () => {
  const f = enquiryFixture(); f.options.readVersion = 2;
  await assert.rejects(f.bridge.run());
  assert.ok(!f.calls.includes('find')); assert.ok(!f.calls.includes('create')); assert.ok(!f.calls.includes('ack'));
});

test('a definite fresh-read rejection holds only that item and still delivers the next valid enquiry', async () => {
  for (const code of ['SOURCE_UNAVAILABLE', 'EVENT_UNAVAILABLE']) {
    const f = enquiryFixture(), read = f.client.readEnquiry;
    const held = { id: 'outbox_tngo_enquiry_held', enquiryId: 'brand_enquiry_held', version: 1 };
    const valid = { id: 'outbox_tngo_enquiry_fixture', enquiryId: 'brand_enquiry_fixture', version: 1 };
    f.client.nextEnquiries = async () => [held, valid];
    f.client.readEnquiry = async event => { if (event.id === held.id) throw new BridgeError(code); return read(event); };
    assert.deepEqual(await f.bridge.run(), { ok: true, code: 'ENQUIRIES_PROCESSED', acknowledged: 1, created: 1, reconciled: 0, held: 1 });
    assert.equal(f.entries.size, 1); assert.equal(f.calls.filter(value => value === 'create').length, 1); assert.equal(f.calls.filter(value => value === 'ack').length, 1);
  }
});

test('network/auth read failures and ambiguous creates still stop the whole pass', async () => {
  for (const code of ['NETWORK_ERROR', 'TIMEOUT', 'UNAUTHORIZED', 'DELIVERY_UNAVAILABLE']) {
    const f = enquiryFixture(); let reads = 0;
    f.client.nextEnquiries = async () => [{ id: 'outbox_tngo_enquiry_first', enquiryId: 'brand_enquiry_first', version: 1 }, { id: 'outbox_tngo_enquiry_second', enquiryId: 'brand_enquiry_second', version: 1 }];
    f.client.readEnquiry = async () => { reads++; throw new BridgeError(code); };
    await assert.rejects(f.bridge.run()); assert.equal(reads, 1); assert.ok(!f.calls.includes('create')); assert.ok(!f.calls.includes('ack'));
  }
  const f = enquiryFixture(); f.options.failCreate = true;
  f.client.nextEnquiries = async () => [{ id: 'outbox_tngo_enquiry_fixture', enquiryId: 'brand_enquiry_fixture', version: 1 }, { id: 'outbox_tngo_enquiry_second', enquiryId: 'brand_enquiry_second', version: 1 }];
  await assert.rejects(f.bridge.run(), { code: 'ODOO_FAILED' });
  assert.equal(f.calls.filter(value => value === 'read').length, 1); assert.equal(f.calls.filter(value => value === 'create').length, 1); assert.ok(!f.calls.includes('ack'));
});

test('CLI never accepts token values or arbitrary origins and prints static failures only', async () => {
  let reads = 0, output = '';
  const dependencies = { output: text => { output += text; }, tokenReader: async () => { reads++; throw new Error('secret value'); } };
  assert.equal(await main(['push-catalog', '--origin', 'https://evil.test'], dependencies), 1);
  assert.equal(await main(['push-catalog', '--origin', origin, '--token', 'secret value'], dependencies), 1);
  assert.equal(reads, 0); assert.ok(!output.includes('secret value'));
  output = ''; assert.equal(await main(['push-catalog', '--origin', origin], dependencies), 1);
  assert.deepEqual(JSON.parse(output), { ok: false, code: 'BRIDGE_FAILED' });
});

test('enquiry commands require valid routing before any token or API-key read', async () => {
  for (const command of ['export-enquiries', 'reconcile-enquiries']) {
    const calls = []; let output = '';
    const dependencies = { output: value => { output += value; }, routingReader: async () => { calls.push('routing'); return {}; },
      tokenReader: async () => { calls.push('token'); return 'b'.repeat(64); }, keyReader: async () => { calls.push('key'); return 'synthetic-key'; } };
    assert.equal(await main([command, '--origin', origin], dependencies), 1);
    assert.deepEqual(calls, []); assert.deepEqual(JSON.parse(output), { ok: false, code: 'ROUTING_UNAVAILABLE' });
    output = '';
    assert.equal(await main([command, '--origin', origin, '--routing-config', '/operator/routing.json'], dependencies), 1);
    assert.deepEqual(calls, ['routing']); assert.deepEqual(JSON.parse(output), { ok: false, code: 'ROUTING_UNAVAILABLE' });
  }
});

test('CLI passes one trusted receipt to both transports and the selected bounded enquiry operation', async () => {
  for (const command of ['export-enquiries', 'reconcile-enquiries']) {
    const calls = []; let output = '';
    const appClient = { nextEnquiries: async () => { calls.push('next'); return []; }, readEnquiry() {}, ackEnquiry() {},
      nextReconciliations: async () => { calls.push('next-reconciliations'); return []; }, readReconciliation() {}, ackReconciliation() {} };
    const dependencies = {
      output: value => { output += value; }, routingReader: async filename => { assert.equal(filename, '/operator/routing.json'); calls.push('routing'); return routingFixture; },
      tokenReader: async kind => { assert.equal(kind, 'enquiries'); calls.push('token'); return 'b'.repeat(64); },
      keyReader: async () => { calls.push('key'); return 'synthetic-key'; }, crmStore: () => ({ withLock() { assert.fail('empty queue must not write a journal'); } }),
      bridgeClient: config => { assert.deepEqual(config.routing, routingFixture); assert.equal(config.enquiriesToken, 'b'.repeat(64)); return appClient; },
      crmClient: config => { assert.deepEqual(config.routing, routingFixture); assert.equal(config.apiKey, 'synthetic-key');
        return { verifyRouting: async () => { calls.push('verify'); }, findByReference() {}, createLead() {} }; },
    };
    assert.equal(await main([command, '--origin', origin, '--routing-config', '/operator/routing.json'], dependencies), 0);
    assert.deepEqual(calls, ['routing', 'token', 'key', 'verify', command === 'export-enquiries' ? 'next' : 'next-reconciliations']);
    assert.equal(JSON.parse(output).code, command === 'export-enquiries' ? 'ENQUIRIES_PROCESSED' : 'RECONCILIATIONS_PROCESSED');
    assert.ok(!output.includes('synthetic-key') && !output.includes('teamId'));
  }
});
