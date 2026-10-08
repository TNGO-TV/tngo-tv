import assert from 'node:assert/strict';
import test from 'node:test';
import { createNativeOrderFixture, load } from './support/odoo-native-order-fixture.mjs';
import { createBusinessBucketFixture } from './support/odoo-business-bucket-fixture.mjs';

async function fixture(t, withMappings = true) {
  const native = await createNativeOrderFixture(t);
  const storage = createBusinessBucketFixture();
  const catalog = await load('lib/server/odoo-business-catalog.ts');
  const projection = await load('lib/server/odoo-order-projection.ts', { ...native.cryptoHelpers, ...native.sourceModule });
  const mappings = new Map();
  const sessions = [];
  const facade = await load('lib/server/odoo-business.ts', {
    env: { BUCKET: storage.bucket },
    getD1: () => ({ withSession(hint) { sessions.push(hint); return native.db; } }),
    ...catalog, ...native.sourceModule, ...projection,
  });
  const api = facade.createTngoBusinessInterface(withMappings ? { orderMappings: { get: async id => mappings.get(id) ?? null } } : {});
  async function paidOrder() {
    const order = await native.createOrder();
    await native.pay(order.id);
    const source = await api.orders.readNative(order.id);
    assert.ok(source, 'actual committed Stripe-test payment proof is required');
    mappings.set(order.id, {
      schemaVersion: 1, organizationId: 'org_tngo', companyId: 1, websiteId: 1,
      orderId: source.orderId, courseId: source.courseId, accountUserId: source.accountUserId,
      sourceVersion: source.sourceVersion, sourceSha256: source.sourceSha256,
      amountMinor: source.amountMinor, currency: 'USD', mode: 'test', productId: 701, partnerId: 801, revision: 1,
    });
    return { order, source };
  }
  return { ...native, ...storage, api, sessions, mappings, paidOrder };
}
const beginInput = record => ({ orderId: record.orderId, attemptId: record.attemptId, expectedVersion: record.version });
function observation(record, changes = {}) {
  return {
    companyId: 1, websiteId: 1, mode: 'test', externalReference: record.externalReference,
    sourceSha256: record.source.sourceSha256, mappingSha256: record.mappingSha256,
    result: 'found', destinationOrderId: 901, productId: record.mapping.productId, partnerId: record.mapping.partnerId,
    currency: 'USD', amountMinor: record.source.amountMinor, destinationState: 'draft', invoiceStatus: 'none', ...changes,
  };
}

test('real committed payment prepares one inert draft plan and exact replay cannot produce another create', async t => {
  const f = await fixture(t); const { order, source } = await f.paidOrder();
  const nativeBefore = f.snapshotNative();
  const prepared = await f.api.orders.prepare(order.id);
  assert.equal(prepared.record.source.sourceSha256, source.sourceSha256);
  const begun = await f.api.orders.begin(beginInput(prepared.record));
  assert.equal(begun.record.state, 'outcome_unknown');
  assert.equal(begun.createPlan.line.unitPriceMinor, source.amountMinor);
  assert.equal(begun.createPlan.mode, 'test');
  assert.equal(begun.createPlan.currency, 'USD');
  assert.equal((await f.api.orders.begin(beginInput(prepared.record))).createPlan, null);
  const receipt = await f.api.orders.reconcile({ ...beginInput(begun.record), observation: observation(begun.record) });
  assert.equal(receipt.record.state, 'reconciled');
  assert.deepEqual(f.snapshotNative(), nativeBefore, 'business persistence must not write any native payment/access/audit rows');
  assert.ok(f.sessions.length > 0 && f.sessions.every(hint => hint === 'first-primary'));
  assert.equal(f.api.capabilities.tenantTransport, 'not_configured');
  assert.ok(f.calls.filter(call => call.operation === 'put').every(call => call.key.startsWith('integrations/odoo/')));
});

test('destination confirmation or paid invoice cannot reverse native refund/dispute access revocation', async t => {
  for (const lifecycle of ['refund', 'dispute']) await t.test(lifecycle, async t => {
    const f = await fixture(t); const { order } = await f.paidOrder();
    const prepared = await f.api.orders.prepare(order.id);
    const begun = await f.api.orders.begin(beginInput(prepared.record));
    await f[lifecycle](order.id);
    const nativeBefore = f.snapshotNative();
    const expected = lifecycle === 'refund' ? 'refunded' : 'disputed';
    assert.equal(f.order(order.id).status, expected);
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_entitlements WHERE status='active'").get().n, 0);
    const receipt = await f.api.orders.reconcile({
      ...beginInput(begun.record), observation: observation(begun.record, { destinationState: 'sale', invoiceStatus: 'paid' }),
    });
    assert.equal(receipt.record.state, 'held');
    assert.equal(receipt.record.observedSource.nativePaymentStatus, expected);
    assert.equal((await f.api.orders.begin(beginInput(receipt.record))).createPlan, null);
    assert.deepEqual(f.snapshotNative(), nativeBefore);
    assert.equal((await f.api.orders.readNative(order.id)).nativePaymentStatus, expected);
  });
});

test('no mapping is inferred for a real paid order and absent book data is not reported as an empty catalogue', async t => {
  const f = await fixture(t, false); const { order } = await f.paidOrder();
  const before = f.snapshotNative();
  const books = await f.api.books.list();
  assert.equal(books.status, 'missing');
  assert.equal(books.productCount, null);
  assert.deepEqual(books.items, []);
  await assert.rejects(f.api.orders.prepare(order.id), /MAPPING_/);
  assert.equal(f.calls.filter(call => call.operation === 'put').length, 0);
  assert.deepEqual(f.snapshotNative(), before);
});

test('the server facade composes validated native book snapshots without a replacement catalogue or checkout', async t => {
  const f = await fixture(t);
  const at = new Date().toISOString();
  const scope = { organizationId: 'org_tngo', companyId: 1, websiteId: 1 };
  const snapshot = {
    schemaVersion: 1, sequence: 1, ...scope,
    catalog: { source: 'odoo_native', updatedAt: at, products: [{ productId: 501, templateId: 401, companyId: 1, websiteId: 1, kind: 'physical_book', title: 'Synthetic book fixture', sourceRevision: at, active: true, websitePublished: true, price: { status: 'available', amountMinor: 1900, currency: 'USD' }, availability: 'available' }] },
    mappings: [{ ...scope, storefrontKey: 'fixture-book', productId: 501, productRevision: at }],
    lastSync: { at, ok: true, code: 'SYNCED', productCount: 1 },
  };
  assert.equal((await f.api.books.storeSnapshot(snapshot)).code, 'STORED');
  assert.equal((await f.api.books.get('fixture-book')).status, 'ready');
  assert.equal((await f.api.books.get('missing-book')).status, 'unmapped');
  assert.equal(f.sessions.length, 0, 'book metadata must not touch the native payment database');
  assert.equal(f.records().length, 1);
  assert.equal(f.records()[0].key, 'integrations/odoo/business/catalog-state.json');
});
