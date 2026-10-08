import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createBridgeClient, MAX_CATALOG_BYTES } from './client.js';
import { routingFixture } from '../test-support/routing.js';

const catalogToken = 'a'.repeat(64), enquiriesToken = 'b'.repeat(64);
const envelope = { schemaVersion: 1, sequence: 1, state: { fixture: true } };
const event = { id: 'outbox_tngo_enquiry_fixture', enquiryId: 'brand_enquiry_fixture', version: 1 };
const config = { origin: 'https://tngo.tv', catalogToken, enquiriesToken, routing: routingFixture };
const json = value => Response.json(value);

test('transport only permits exact trusted HTTPS origins and dedicated valid tokens', () => {
  for (const origin of ['http://tngo.tv', 'https://tngo.tv/', 'https://tngo.tv:443', 'https://tngo.tv.evil.test', 'https://user@tngo.tv', 'https://tngo.tv/path', 'https://localhost', 'https://tngo-tv.odoo.com']) {
    assert.throws(() => createBridgeClient({ ...config, origin }), { code: 'CONFIGURATION_ERROR' });
  }
  for (const change of [{ catalogToken: enquiriesToken }, { enquiriesToken: 'short' }, { timeoutMs: 0 }, { maxResponseBytes: 65537 }, { url: 'https://evil.test' }]) {
    assert.throws(() => createBridgeClient({ ...config, ...change }), { code: 'CONFIGURATION_ERROR' });
  }
});

test('catalog sends one exact POST and validates its monotonic receipt', async () => {
  let calls = 0;
  const client = createBridgeClient({ ...config, fetch: async (url, options) => {
    calls++; assert.equal(url, 'https://tngo.tv/api/internal/odoo/catalog');
    assert.equal(options.headers.Authorization, `Bearer ${catalogToken}`);
    assert.equal(options.redirect, 'manual'); assert.equal(options.credentials, 'omit');
    assert.equal(options.method, 'POST'); assert.deepEqual(JSON.parse(options.body), envelope);
    return json({ ok: true, code: 'STORED', sequence: 1 });
  } });
  assert.deepEqual(await client.pushCatalog(envelope), { ok: true, code: 'STORED', sequence: 1 });
  assert.equal(calls, 1);
  const wrong = createBridgeClient({ ...config, fetch: async () => json({ ok: true, code: 'STORED', sequence: 2 }) });
  await assert.rejects(wrong.pushCatalog(envelope), { code: 'INVALID_RESPONSE' });
});

test('redirects and response URL mismatches cannot move the bearer credential', async () => {
  for (const response of [new Response(null, { status: 302, headers: { location: 'https://evil.test' } }), Object.defineProperty(json({}), 'redirected', { value: true }), Object.defineProperty(json({}), 'url', { value: 'https://evil.test' })]) {
    let calls = 0;
    const client = createBridgeClient({ ...config, fetch: async () => { calls++; return response; } });
    await assert.rejects(client.pushCatalog(envelope), { code: 'REDIRECT_BLOCKED' });
    assert.equal(calls, 1);
  }
});

test('request and streamed response limits stop without retrying', async () => {
  let calls = 0;
  const large = createBridgeClient({ ...config, fetch: async () => { calls++; return json({}); } });
  await assert.rejects(large.pushCatalog({ ...envelope, state: { content: 'x'.repeat(MAX_CATALOG_BYTES) } }), { code: 'PAYLOAD_TOO_LARGE' });
  assert.equal(calls, 0);
  let cancelled = false;
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(100)); }, cancel() { cancelled = true; } }), { headers: { 'content-type': 'application/json' } });
  const capped = createBridgeClient({ ...config, maxResponseBytes: 50, fetch: async () => response });
  await assert.rejects(capped.pushCatalog(envelope), { code: 'RESPONSE_TOO_LARGE' }); assert.equal(cancelled, true);
});

test('timeout cancels a stalled reader and also a response that arrives late', async () => {
  let cancelled = false;
  const client = createBridgeClient({ ...config, timeoutMs: 10, fetch: async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(client.pushCatalog(envelope), { code: 'TIMEOUT' });
  assert.equal(cancelled, true);
  let finish, lateCancelled = false;
  const late = createBridgeClient({ ...config, timeoutMs: 10, fetch: () => new Promise(resolve => { finish = resolve; }) });
  await assert.rejects(late.pushCatalog(envelope), { code: 'TIMEOUT' });
  finish(new Response(new ReadableStream({ cancel() { lateCancelled = true; } }), { headers: { 'content-type': 'application/json' } }));
  await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(lateCancelled, true);
});

test('network bodies and exceptions are never echoed, known conflicts stop unchanged', async () => {
  const secret = 'private-message-and-token';
  for (const response of [() => { throw Error(secret); }, () => new Response(secret, { status: 500, headers: { 'content-type': 'application/json' } }), () => new Response(JSON.stringify({ code: secret }), { status: 500, headers: { 'content-type': 'application/json' } })]) {
    const client = createBridgeClient({ ...config, fetch: async () => response() });
    await assert.rejects(client.pushCatalog(envelope), error => !String(error).includes(secret) && ['NETWORK_ERROR', 'INVALID_RESPONSE', 'HTTP_FAILED'].includes(error.code));
  }
  const conflict = createBridgeClient({ ...config, fetch: async () => new Response(JSON.stringify({ ok: false, code: 'STALE_SEQUENCE', currentSequence: 8 }), { status: 409, headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(conflict.pushCatalog(envelope), { code: 'STALE_SEQUENCE' });
});

test('CRM next/read/ack have fixed operations and verify source identity and digest', async () => {
  const enquiry = { persisted: true, id: event.enquiryId, organizationId: 'org_tngo', version: 1, consentConfirmed: true, routing: { destination: 'tngo', routeId: 'tngo.advertising' } };
  const sourceSha256 = createHash('sha256').update(JSON.stringify(enquiry)).digest('hex');
  const bodies = [];
  const client = createBridgeClient({ ...config, fetch: async (url, options) => {
    assert.equal(url, 'https://tngo.tv/api/internal/odoo/enquiries'); assert.equal(options.headers.Authorization, `Bearer ${enquiriesToken}`);
    const body = JSON.parse(options.body); bodies.push(body);
    return json(body.operation === 'next' ? { events: [event] } : body.operation === 'read' ? { event, enquiry, sourceSha256 } : { acknowledged: true, replayed: false });
  } });
  assert.deepEqual(await client.nextEnquiries(), [event]);
  assert.deepEqual(await client.readEnquiry(event), { event, enquiry, sourceSha256 });
  assert.deepEqual(await client.ackEnquiry(event, { sourceSha256, leadId: 42 }), { acknowledged: true, replayed: false });
  assert.deepEqual(bodies, [{ operation: 'next' }, { operation: 'read', eventId: event.id, expectedVersion: 1 }, { operation: 'ack', eventId: event.id, expectedVersion: 1, sourceSha256, leadId: 42 }]);
  const invalid = createBridgeClient({ ...config, fetch: async () => json({ event, enquiry, sourceSha256: 'c'.repeat(64) }) });
  await assert.rejects(invalid.readEnquiry(event), { code: 'INVALID_RESPONSE' });
});

test('CRM metadata rejects duplicates, personal fields and excessive batches', async () => {
  for (const events of [[event, event], [{ ...event, replyEmail: 'private@example.test' }], Array.from({ length: 11 }, (_, n) => ({ id: `outbox_tngo_enquiry_${n}`, enquiryId: `brand_enquiry_${n}`, version: 1 }))]) {
    const client = createBridgeClient({ ...config, fetch: async () => json({ events }) });
    await assert.rejects(client.nextEnquiries(), { code: 'INVALID_RESPONSE' });
  }
});

test('both app error envelopes retain only allowed codes and conflicting codes fail closed', async () => {
  for (const code of ['ACK_CONFLICT', 'DELIVERY_UNAVAILABLE', 'INVALID_REQUEST', 'INVALID_JSON', 'SOURCE_UNAVAILABLE']) {
    for (const error of [{ error: code, message: 'Never relay this text' }, { code }, { error: code, code }]) {
      const client = createBridgeClient({ ...config, fetch: async () => new Response(JSON.stringify(error), { status: 409, headers: { 'content-type': 'application/json' } }) });
      await assert.rejects(client.nextEnquiries(), reason => reason.code === code && reason.message === code);
    }
  }
  for (const error of [{ code: 'ACK_CONFLICT', error: 'SOURCE_UNAVAILABLE' }, { error: 'private error text' }, { code: 'ACK_CONFLICT', error: 'private error text' }]) {
    const client = createBridgeClient({ ...config, fetch: async () => new Response(JSON.stringify(error), { status: 409, headers: { 'content-type': 'application/json' } }) });
    await assert.rejects(client.nextEnquiries(), { code: 'HTTP_FAILED' });
  }
});

test('normal enquiry reads accept all configured symbolic routes and reject absent mappings without defaults', async () => {
  for (const route of routingFixture.routes) {
    const enquiry = { persisted: true, id: event.enquiryId, organizationId: 'org_tngo', version: 1, consentConfirmed: true, routing: { destination: 'tngo', routeId: route.routeId } };
    const sourceSha256 = createHash('sha256').update(JSON.stringify(enquiry)).digest('hex');
    const client = createBridgeClient({ ...config, fetch: async () => json({ event, enquiry, sourceSha256 }) });
    assert.equal((await client.readEnquiry(event)).enquiry.routing.routeId, route.routeId);
    const missing = createBridgeClient({ ...config, routing: { ...routingFixture, routes: routingFixture.routes.filter(candidate => candidate.routeId !== route.routeId) }, fetch: async () => json({ event, enquiry, sourceSha256 }) });
    await assert.rejects(missing.readEnquiry(event), { code: 'ROUTING_UNAVAILABLE' });
  }
  assert.throws(() => createBridgeClient({ ...config, routing: undefined }), { code: 'ROUTING_UNAVAILABLE' });
  assert.doesNotThrow(() => createBridgeClient({ origin: config.origin, catalogToken }));
});

test('reconciliation transport binds request, both versions and both exact source digests before its separate ack', async () => {
  const pending = { requestId: 'reconcile_tngo_enquiry_' + 'a'.repeat(64), previousEvent: event,
    event: { id: 'outbox_tngo_enquiry_current', enquiryId: event.enquiryId, version: 2 } };
  const record = version => ({ persisted: true, id: event.enquiryId, organizationId: 'org_tngo', version, consentConfirmed: true,
    routing: { destination: 'tngo', routeId: 'tngo.creator' } });
  const snapshot = enquiry => ({ enquiry, sourceSha256: createHash('sha256').update(JSON.stringify(enquiry)).digest('hex') });
  const read = { ...pending, previous: snapshot(record(1)), current: snapshot(record(2)) };
  const receipt = { sourceSha256: read.current.sourceSha256, previousSourceSha256: read.previous.sourceSha256,
    previousFingerprint: 'b'.repeat(64), currentFingerprint: 'c'.repeat(64), outcome: 'existing_lead', leadId: 51 };
  const bodies = [];
  const client = createBridgeClient({ ...config, fetch: async (url, options) => {
    assert.equal(url, 'https://tngo.tv/api/internal/odoo/enquiries');
    assert.equal(options.headers.Authorization, `Bearer ${enquiriesToken}`);
    const body = JSON.parse(options.body); bodies.push(body);
    return json(body.operation === 'next-reconciliations' ? { requests: [pending] }
      : body.operation === 'read-reconciliation' ? read : { acknowledged: true, replayed: false, outcome: body.outcome });
  } });
  assert.deepEqual(await client.nextReconciliations(), [pending]);
  assert.deepEqual(await client.readReconciliation(pending), read);
  assert.deepEqual(await client.ackReconciliation(pending, receipt), { acknowledged: true, replayed: false, outcome: 'existing_lead' });
  assert.deepEqual(bodies, [{ operation: 'next-reconciliations' },
    { operation: 'read-reconciliation', requestId: pending.requestId, expectedVersion: 2 },
    { operation: 'ack-reconciliation', requestId: pending.requestId, expectedVersion: 2, ...receipt }]);
  for (const changed of [
    { ...read, current: { ...read.current, sourceSha256: 'f'.repeat(64) } },
    { ...read, previous: { ...read.previous, sourceSha256: 'f'.repeat(64) } },
    { ...read, previousEvent: { ...event, version: 2 } },
    { ...read, requestId: 'reconcile_tngo_enquiry_' + 'd'.repeat(64) },
  ]) await assert.rejects(createBridgeClient({ ...config, fetch: async () => json(changed) }).readReconciliation(pending), { code: 'INVALID_RESPONSE' });
  for (const changed of [{ ...receipt, leadId: null }, { ...receipt, outcome: 'not_created' }, { ...receipt, previousSourceSha256: 'bad' }, { ...receipt, companyId: 2 }]) {
    await assert.rejects(client.ackReconciliation(pending, changed), { code: 'INVALID_ARGUMENT' });
  }
  const duplicate = createBridgeClient({ ...config, fetch: async () => json({ requests: [pending, pending] }) });
  await assert.rejects(duplicate.nextReconciliations(), { code: 'INVALID_RESPONSE' });
});
