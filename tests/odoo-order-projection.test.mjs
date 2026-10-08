import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './helpers/studios-fixture.mjs';

const cryptoHelpers = await load('lib/server/crypto.ts');
const sourceModule = await load('lib/server/odoo-academy-order-source.ts', cryptoHelpers);
const projection = await load('lib/server/odoo-order-projection.ts', { ...cryptoHelpers, ...sourceModule });
const { createOdooOrderProjection } = projection;
const AT = '2026-10-07T10:00:00.000Z';

async function fixture() {
  let source = {
    schemaVersion: 1, organizationId: 'org_tngo', companyId: 1, websiteId: 1,
    orderId: 'academy_order_local', courseId: 'course_local', accountUserId: 'clerk:local',
    sourceVersion: 3, createRequestSha256: 'a'.repeat(64), amountMinor: 12345,
    currency: 'USD', provider: 'stripe', mode: 'test', nativePaymentStatus: 'paid',
    paidAt: AT, refundedAt: null, disputedAt: null, createdAt: AT, updatedAt: AT,
  };
  source.sourceSha256 = await sourceModule.nativeAcademyOrderSourceSha256(source);
  let mapping = {
    schemaVersion: 1, organizationId: 'org_tngo', companyId: 1, websiteId: 1,
    orderId: source.orderId, courseId: source.courseId, accountUserId: source.accountUserId,
    sourceVersion: source.sourceVersion, sourceSha256: source.sourceSha256,
    amountMinor: source.amountMinor, currency: 'USD', mode: 'test', productId: 21, partnerId: 34, revision: 1,
  };
  let sequence = 0, time = Date.parse(AT), beforePut, afterPut, getFailure, metadata = {};
  const objects = new Map(), puts = [], gets = [];
  const bucket = {
    async get(key) {
      gets.push(key); if (getFailure) throw getFailure;
      const item = objects.get(key); if (!item) return null;
      return { etag: item.etag, size: Buffer.byteLength(item.body), ...metadata, json: async () => JSON.parse(item.body) };
    },
    async put(key, body, options) {
      if (beforePut) await beforePut(key, body, options);
      const previous = objects.get(key);
      if (options.onlyIf instanceof Headers) {
        assert.equal(options.onlyIf.get('if-none-match'), '*'); if (previous) return null;
      } else if (options.onlyIf.etagMatches !== previous?.etag) return null;
      assert.equal(options.httpMetadata.cacheControl, 'private, no-store');
      const etag = `etag-${++sequence}`;
      objects.set(key, { etag, body }); puts.push({ key, body, options });
      if (afterPut) await afterPut(key, body, options);
      return { etag };
    },
  };
  const readers = { source: { get: async () => structuredClone(source) }, mappings: { get: async () => structuredClone(mapping) } };
  const options = { bucket, ...readers, now: () => ++time };
  const service = createOdooOrderProjection(options);
  return {
    service, options, objects, puts, gets, readers,
    source: () => source, mapping: () => mapping,
    async changeSource(patch) { source = { ...source, ...patch }; source.sourceSha256 = await sourceModule.nativeAcademyOrderSourceSha256(source); },
    changeMapping(patch) { mapping = { ...mapping, ...patch }; },
    repin() { mapping = { ...mapping, orderId: source.orderId, courseId: source.courseId, accountUserId: source.accountUserId,
      sourceVersion: source.sourceVersion, sourceSha256: source.sourceSha256, amountMinor: source.amountMinor }; },
    beforePut(fn) { beforePut = fn; }, afterPut(fn) { afterPut = fn; },
    getFailure(error) { getFailure = error; }, metadata(value) { metadata = value; },
    tamper(fn) { for (const item of objects.values()) { const record = JSON.parse(item.body); fn(record); item.body = JSON.stringify(record); } },
  };
}
const beginInput = record => ({ orderId: record.orderId, attemptId: record.attemptId, expectedVersion: record.version });
const found = (record, patch = {}) => ({
  companyId: 1, websiteId: 1, mode: 'test', externalReference: record.externalReference,
  sourceSha256: record.source.sourceSha256, mappingSha256: record.mappingSha256,
  result: 'found', destinationOrderId: 77, productId: record.mapping.productId, partnerId: record.mapping.partnerId,
  currency: 'USD', amountMinor: record.source.amountMinor, destinationState: 'draft', invoiceStatus: 'none', ...patch,
});
const missing = record => Object.fromEntries(Object.entries(found(record)).filter(([key]) =>
  ['companyId', 'websiteId', 'mode', 'externalReference', 'sourceSha256', 'mappingSha256'].includes(key)).concat([['result', 'not_found']]));

test('prepared draft uses explicit historical mappings, stable private key and exact replay', async () => {
  const f = await fixture(); const first = await f.service.prepare(f.source().orderId);
  assert.equal(first.record.state, 'prepared'); assert.equal(first.record.version, 1);
  assert.deepEqual(await f.service.prepare(first.record.orderId), { record: first.record, replayed: true });
  assert.equal(f.puts.length, 1);
  assert.match(f.puts[0].key, /^integrations\/odoo\/academy-order-reconciliation\/[a-f0-9]{64}\.json$/);
  const begun = await f.service.begin(beginInput(first.record));
  assert.equal(begun.record.state, 'outcome_unknown'); assert.equal(begun.record.attemptId, first.record.attemptId);
  assert.deepEqual(begun.createPlan.line, { productId: 21, quantity: 1, unitPriceMinor: 12345 });
  assert.equal(begun.createPlan.partnerId, 34); assert.equal(begun.createPlan.currency, 'USD');
  assert.equal(begun.createPlan.state, 'draft'); assert.equal(begun.createPlan.mode, 'test');
  assert.equal(begun.createPlan.nativePaymentStatus, 'paid');
  assert.equal(f.puts.length, 2); assert.equal(f.puts[1].options.onlyIf.etagMatches, 'etag-1');
  const repeat = await f.service.begin(beginInput(first.record));
  assert.equal(repeat.replayed, true); assert.equal(repeat.createPlan, null); assert.equal(f.puts.length, 2);
  const result = await f.service.reconcile({ ...beginInput(begun.record), observation: found(begun.record) });
  assert.equal(result.record.state, 'reconciled');
  assert.equal((await f.service.reconcile({ ...beginInput(begun.record), observation: found(begun.record) })).replayed, true);
  assert.equal((await f.service.begin(beginInput(first.record))).createPlan, null);
});

test('competing prepares and begins use CAS and at most one begin returns a create plan', async () => {
  const f = await fixture();
  const prepared = await Promise.allSettled([f.service.prepare(f.source().orderId), f.service.prepare(f.source().orderId)]);
  assert.equal(prepared.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(prepared.find(result => result.status === 'rejected').reason.code, 'WRITE_CONFLICT');
  const { record } = await f.service.prepare(f.source().orderId);
  const results = await Promise.allSettled([f.service.begin(beginInput(record)), f.service.begin(beginInput(record))]);
  assert.equal(results.filter(result => result.status === 'fulfilled' && result.value.createPlan).length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'WRITE_CONFLICT');
  assert.equal((await f.service.begin(beginInput(record))).createPlan, null);
});

test('write accepted before timeout leaves outcome unknown and missing destination never unlocks create', async () => {
  const f = await fixture(); const { record } = await f.service.prepare(f.source().orderId);
  f.afterPut(() => { throw new Error('private bucket URL'); });
  await assert.rejects(f.service.begin(beginInput(record)), { code: 'STORAGE_UNAVAILABLE' });
  f.afterPut(null);
  const retry = await f.service.begin(beginInput(record));
  assert.equal(retry.record.state, 'outcome_unknown'); assert.equal(retry.createPlan, null);
  const checked = await f.service.reconcile({ ...beginInput(retry.record), observation: missing(retry.record) });
  assert.equal(checked.record.state, 'outcome_unknown');
  assert.equal((await f.service.begin(beginInput(checked.record))).createPlan, null);
  assert.equal((await f.service.prepare(record.orderId)).record.attemptId, record.attemptId);
});

test('source, historical price and mapping revisions cannot silently replace a prepared or unknown attempt', async () => {
  for (const begun of [false, true]) for (const mutation of ['source', 'price', 'product', 'partner', 'revision']) {
    const f = await fixture(); let { record } = await f.service.prepare(f.source().orderId);
    if (begun) record = (await f.service.begin(beginInput(record))).record;
    if (mutation === 'source') await f.changeSource({ sourceVersion: 4, updatedAt: '2026-10-07T11:00:00.000Z' });
    else if (mutation === 'price') await f.changeSource({ amountMinor: 98765, sourceVersion: 4 });
    else f.changeMapping({ [mutation === 'product' ? 'productId' : mutation === 'partner' ? 'partnerId' : 'revision']: 99 });
    const result = await f.service.begin(beginInput(record));
    assert.equal(result.record.state, 'held', mutation); assert.equal(result.createPlan, null);
    assert.equal(result.record.attemptId, record.attemptId); assert.equal(result.record.externalReference, record.externalReference);
    assert.deepEqual(result.record.source, record.source); assert.deepEqual(result.record.mapping, record.mapping);
    assert.equal((await f.service.get(record.orderId)).state, 'held');
    assert.equal((await f.service.prepare(record.orderId)).record.attemptId, record.attemptId);
  }
});

test('source changes during durable begin withhold its plan and never permit another attempt', async () => {
  const f = await fixture(); const { record } = await f.service.prepare(f.source().orderId);
  f.afterPut(async (_key, body) => {
    if (JSON.parse(body).state === 'outcome_unknown') await f.changeSource({ sourceVersion: 4, updatedAt: '2026-10-07T11:00:00.000Z' });
  });
  const begun = await f.service.begin(beginInput(record));
  assert.equal(begun.record.state, 'held'); assert.equal(begun.createPlan, null);
  assert.ok(begun.record.begunAt); assert.equal((await f.service.begin(beginInput(record))).createPlan, null);
});

test('refunds and disputes are preserved as holds, including later confirmed or invoiced destinations', async () => {
  for (const status of ['refunded', 'disputed']) {
    const f = await fixture(); const original = await f.service.prepare(f.source().orderId);
    const begun = await f.service.begin(beginInput(original.record));
    await f.changeSource({ nativePaymentStatus: status, sourceVersion: 4, updatedAt: '2026-10-07T11:00:00.000Z',
      [status === 'refunded' ? 'refundedAt' : 'disputedAt']: '2026-10-07T11:00:00.000Z' });
    const result = await f.service.reconcile({ ...beginInput(begun.record), observation: found(begun.record, { destinationState: 'sale', invoiceStatus: 'posted' }) });
    assert.equal(result.record.state, 'held'); assert.equal(result.record.holdCode, 'NATIVE_NOT_PAID');
    assert.equal(result.record.observedSource.nativePaymentStatus, status); assert.equal(f.source().nativePaymentStatus, status);
    assert.equal((await f.service.begin(beginInput(result.record))).createPlan, null);
    await assert.rejects(f.service.reconcile({ ...beginInput(result.record), observation: found(result.record) }), { code: 'DESTINATION_CONFLICT' });
    const fresh = await fixture(); await fresh.changeSource({ ...f.source() }); fresh.repin();
    assert.equal((await fresh.service.prepare(fresh.source().orderId)).record.state, 'held');
  }
});

test('foreign company, live, non-USD, malformed enums and unmapped prices fail before preparing', async () => {
  for (const patch of [{ companyId: 2 }, { websiteId: 2 }, { mode: 'live' }, { currency: 'EUR' }, { nativePaymentStatus: ['paid'] }, { amountMinor: 1.5 }]) {
    const f = await fixture(); await f.changeSource(patch); f.repin();
    await assert.rejects(f.service.prepare(f.source().orderId), { code: 'SOURCE_INVALID' }); assert.equal(f.puts.length, 0);
  }
  for (const patch of [{ companyId: 2 }, { websiteId: 2 }, { mode: 'live' }, { currency: 'EUR' }, { amountMinor: 1 },
    { sourceVersion: 2 }, { sourceSha256: 'b'.repeat(64) }, { courseId: 'other' }, { accountUserId: 'other' },
    { productId: 0 }, { partnerId: -1 }, { revision: 0 }, { method: 'action_confirm' }]) {
    const f = await fixture(); f.changeMapping(patch);
    await assert.rejects(f.service.prepare(f.source().orderId), { code: 'MAPPING_INVALID' }); assert.equal(f.puts.length, 0);
  }
});

test('reconciliation pins exact external identity, amounts and scope and denies arbitrary methods', async () => {
  const f = await fixture(); const prepared = await f.service.prepare(f.source().orderId);
  const { record } = await f.service.begin(beginInput(prepared.record));
  for (const patch of [{ companyId: 2 }, { websiteId: 2 }, { mode: 'live' }, { externalReference: 'another' },
    { sourceSha256: 'b'.repeat(64) }, { mappingSha256: 'b'.repeat(64) }, { productId: 1 }, { partnerId: 1 },
    { amountMinor: 1 }, { currency: 'EUR' }, { destinationState: ['draft'] }, { invoiceStatus: ['none'] },
    { destinationOrderId: -1 }, { method: 'action_post' }]) {
    await assert.rejects(f.service.reconcile({ ...beginInput(record), observation: found(record, patch) }), { code: 'OBSERVATION_INVALID' });
  }
  await assert.rejects(f.service.begin({ ...beginInput(record), attemptId: 'other' }), { code: 'ATTEMPT_CONFLICT' });
  const accepted = await f.service.reconcile({ ...beginInput(record), observation: found(record) });
  await assert.rejects(f.service.reconcile({ ...beginInput(accepted.record), observation: found(record, { destinationOrderId: 78 }) }), { code: 'DESTINATION_CONFLICT' });
  assert.equal(Object.keys(f.service).sort().join(','), 'begin,get,prepare,reconcile');
});

test('malformed storage metadata and impossible lifecycle records fail closed without writes', async () => {
  for (const metadata of [{ etag: undefined }, { etag: '' }, { size: NaN }, { size: 0 }, { size: 999999 }]) {
    const f = await fixture(); await f.service.prepare(f.source().orderId); f.metadata(metadata);
    await assert.rejects(f.service.prepare(f.source().orderId), { code: 'INVALID_STORED_RECORD' }); assert.equal(f.puts.length, 1);
  }
  for (const mutate of [r => { r.version = 2; }, r => { r.reconciledAt = r.createdAt; }, r => { r.begunAt = r.createdAt; },
    r => { r.state = 'outcome_unknown'; r.version = 2; r.begunAt = r.createdAt; r.destination = found(r); },
    r => { r.mapping.productId++; }, r => { r.updatedAt = '2000-01-01T00:00:00.000Z'; }]) {
    const f = await fixture(); await f.service.prepare(f.source().orderId); f.tamper(mutate);
    await assert.rejects(f.service.prepare(f.source().orderId), { code: 'INVALID_STORED_RECORD' }); assert.equal(f.puts.length, 1);
  }
  const f = await fixture(); f.getFailure(new Error('private bucket hostname'));
  await assert.rejects(f.service.get(f.source().orderId), error => error.code === 'STORAGE_UNAVAILABLE' && !error.message.includes('hostname'));
});

test('browser use and direct payload mutation cannot obtain a new operation', async () => {
  const f = await fixture(); const prepared = await f.service.prepare(f.source().orderId);
  prepared.record.mapping.productId = 999;
  assert.equal((await f.service.get(f.source().orderId)).mapping.productId, 21);
  globalThis.window = {};
  try {
    assert.throws(() => createOdooOrderProjection(f.options), { code: 'SERVER_ONLY' });
    await assert.rejects(f.service.get(f.source().orderId), { code: 'SERVER_ONLY' });
    await assert.rejects(f.service.prepare(f.source().orderId), { code: 'SERVER_ONLY' });
    await assert.rejects(f.service.begin(beginInput(prepared.record)), { code: 'SERVER_ONLY' });
    await assert.rejects(f.service.reconcile({ ...beginInput(prepared.record), observation: found(prepared.record) }), { code: 'SERVER_ONLY' });
  } finally { delete globalThis.window; }
});

test('competing destination observations cannot change the winning external order binding', async () => {
  const f = await fixture(); const prepared = await f.service.prepare(f.source().orderId);
  const { record } = await f.service.begin(beginInput(prepared.record));
  const results = await Promise.allSettled([77, 78].map(destinationOrderId =>
    f.service.reconcile({ ...beginInput(record), observation: found(record, { destinationOrderId }) })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'WRITE_CONFLICT');
  const current = await f.service.get(record.orderId);
  const wrongId = current.destination.destinationOrderId === 77 ? 78 : 77;
  await assert.rejects(f.service.reconcile({ ...beginInput(current), observation: found(current, { destinationOrderId: wrongId }) }), { code: 'DESTINATION_CONFLICT' });
  assert.equal((await f.service.begin(beginInput(current))).createPlan, null);
});

test('native identities up to 200 characters remain hash-keyed and unrelated destination states cannot grant payment', async () => {
  const f = await fixture(); await f.changeSource({ orderId: 'order_' + 'a'.repeat(150), accountUserId: 'clerk:' + 'é'.repeat(150) }); f.repin();
  const prepared = await f.service.prepare(f.source().orderId); const begun = await f.service.begin(beginInput(prepared.record));
  const native = structuredClone(f.source());
  const result = await f.service.reconcile({ ...beginInput(begun.record), observation: found(begun.record, { destinationState: 'sale', invoiceStatus: 'paid' }) });
  assert.equal(result.record.state, 'held'); assert.equal(result.record.holdCode, 'DESTINATION_NOT_DRAFT');
  assert.deepEqual(f.source(), native); assert.equal(f.puts.every(put => !put.key.includes('é')), true);
  assert.throws(() => createOdooOrderProjection({ ...f.options, transport: { execute: () => assert.fail('no RPC allowed') } }), { code: 'CONFIGURATION_ERROR' });
});

test("paired partial-refund source is accepted as a hold without authorizing full-gross draft creation",async()=>{
 const f=await fixture();await f.changeSource({refundedMinor:501,refundEvidenceSha256:"e".repeat(64)});f.repin();
 const p=await f.service.prepare(f.source().orderId);
 assert.equal(p.record.state,"held");assert.equal(p.record.holdCode,"NATIVE_PARTIALLY_REFUNDED");
 assert.equal((await f.service.begin(beginInput(p.record))).createPlan,null);
 assert.equal((await f.service.get(p.record.orderId)).source.refundedMinor,501);
});
test("legacy prepared records retain their original source while recording partial then cumulative full refund holds",async()=>{
 const f=await fixture(),p=await f.service.prepare(f.source().orderId),original=p.record.source;
 await f.changeSource({refundedMinor:501,refundEvidenceSha256:"e".repeat(64),sourceVersion:4});
 const held=await f.service.prepare(p.record.orderId);
 assert.equal(held.record.holdCode,"NATIVE_PARTIALLY_REFUNDED");assert.deepEqual(held.record.source,original);
 assert.equal(held.record.observedSource.refundedMinor,501);assert.equal((await f.service.begin(beginInput(held.record))).createPlan,null);
 await f.changeSource({nativePaymentStatus:"refunded",refundedMinor:12345,refundEvidenceSha256:"f".repeat(64),sourceVersion:5,refundedAt:AT});
 const full=await f.service.prepare(p.record.orderId);
 assert.equal(full.record.holdCode,"NATIVE_NOT_PAID");assert.equal(full.record.observedSource.refundedMinor,12345);
 assert.deepEqual(full.record.source,original);assert.equal((await f.service.get(p.record.orderId)).state,"held");
});
test("unpaired, invalid, excessive or status-inconsistent refund fields cannot become projection evidence",async()=>{
 for(const patch of [
  {refundedMinor:501},{refundEvidenceSha256:"e".repeat(64)},
  {refundedMinor:0,refundEvidenceSha256:"e".repeat(64)},
  {refundedMinor:1.5,refundEvidenceSha256:"e".repeat(64)},
  {refundedMinor:12346,refundEvidenceSha256:"e".repeat(64)},
  {refundedMinor:12345,refundEvidenceSha256:"e".repeat(64)},
  {refundedMinor:501,refundEvidenceSha256:"bad"},
  {nativePaymentStatus:"refunded",refundedAt:AT,refundedMinor:501,refundEvidenceSha256:"e".repeat(64)}
 ]){
  const f=await fixture();await f.changeSource(patch);f.repin();
  await assert.rejects(f.service.prepare(f.source().orderId),/SOURCE_INVALID/);assert.equal(f.puts.length,0);
 }
});
