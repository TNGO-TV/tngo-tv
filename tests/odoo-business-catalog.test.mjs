import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './helpers/studios-fixture.mjs';

const api = await load('lib/server/odoo-business-catalog.ts');
const at = '2026-10-07T12:00:00.000Z';
const later = '2026-10-07T12:01:00.000Z';
const older = '2026-10-07T11:59:00.000Z';
const scope = { organizationId: 'org_tngo', companyId: 1, websiteId: 1 };
const book = (productId = 11) => ({ productId, templateId: 10, companyId: 1, websiteId: 1,
  kind: 'physical_book', title: 'Synthetic book fixture', sourceRevision: at,
  active: true, websitePublished: true, price: { status: 'available', amountMinor: 2500, currency: 'USD' }, availability: 'available' });
const mapping = (storefrontKey = 'fixture-book', productId = 11) => ({ ...scope, storefrontKey, productId, productRevision: at });
const envelope = () => ({ schemaVersion: 1, sequence: 1, ...scope,
  catalog: { source: 'odoo_native', updatedAt: at, products: [book()] }, mappings: [mapping()],
  lastSync: { at, ok: true, code: 'SYNCED', productCount: 1 } });
const options = { now: Date.parse(at) };

function bucketFixture() {
  let object = null, revision = 0;
  const calls = { get: [], put: [] }, control = { unavailable: false, throwAfterCommit: false };
  const bucket = {
    async get(key) {
      calls.get.push(key);
      if (control.unavailable) throw Error('storage unavailable');
      if (!object) return null;
      const captured = { ...object };
      return { etag: captured.etag, size: new TextEncoder().encode(captured.text).byteLength,
        uploaded: new Date(at), json: async () => JSON.parse(captured.text) };
    },
    async put(key, text, opts) {
      calls.put.push({ key, text, opts });
      const expected = opts.onlyIf.etagMatches;
      const absent = opts.onlyIf instanceof Headers && opts.onlyIf.get('if-none-match') === '*';
      assert.ok(expected || absent, 'every persistence attempt is conditional');
      assert.deepEqual(opts.httpMetadata, { contentType: 'application/json', cacheControl: 'private, no-store' });
      if ((expected && object?.etag !== expected) || (absent && object)) return null;
      object = { text, etag: `revision-${++revision}` };
      if (control.throwAfterCommit) { control.throwAfterCommit = false; throw Error('response lost after commit'); }
      return { etag: object.etag };
    },
  };
  return { bucket, calls, control, data: () => object && JSON.parse(object.text),
    corrupt(value) { object = { text: typeof value === 'string' ? value : JSON.stringify(value), etag: `revision-${++revision}` }; } };
}

test('strict scoped native book snapshot accepts explicit formats and unavailable prices without inventing values', () => {
  const value = envelope();
  value.catalog.products.push({ ...book(12), kind: 'digital_book', price: { status: 'unavailable' }, availability: 'unknown' });
  value.lastSync.productCount = 2;
  const result = api.validateOdooBusinessCatalogEnvelope(value);
  assert.equal(result.catalog.products[1].kind, 'digital_book');
  assert.deepEqual(result.catalog.products[1].price, { status: 'unavailable' });
  assert.equal(result.catalog.products[1].availability, 'unknown');
  value.catalog.products[0].title = 'Mutated input';
  assert.equal(result.catalog.products[0].title, 'Synthetic book fixture', 'validated data is copied');
});

test('foreign scope, guessed classification, unsafe prices, mappings and unknown data fail before persistence', async () => {
  const mutations = [
    v => { v.organizationId = 'foreign'; }, v => { v.companyId = 2; }, v => { v.websiteId = 2; },
    v => { v.catalog.products[0].companyId = 2; }, v => { v.catalog.products[0].websiteId = 2; },
    v => { v.mappings[0].organizationId = 'foreign'; }, v => { v.mappings[0].companyId = 2; },
    v => { v.mappings[0].websiteId = 2; }, v => { v.catalog.products[0].kind = 'service'; },
    v => { v.catalog.products[0].kind = ['physical_book']; },
    v => { v.catalog.products[0].price.currency = 'ZAR'; }, v => { v.catalog.products[0].price.amountMinor = 25.5; },
    v => { v.catalog.products[0].price.amountMinor = -1; }, v => { v.catalog.products[0].price.amountMinor = Number.MAX_SAFE_INTEGER + 1; },
    v => { v.catalog.products[0].price = { status: 'unavailable', amountMinor: 0 }; },
    v => { v.catalog.products[0].sourceRevision = '2026-02-31T00:00:00.000Z'; },
    v => { v.catalog.products[0].sourceRevision = later; }, v => { v.catalog.products[0].inventory = 999; },
    v => { v.catalog.products[0].downloadUrl = 'https://private.invalid/book.pdf'; }, v => { v.token = 'secret'; },
    v => { v.catalog.products.push(book()); v.lastSync.productCount++; },
    v => { v.mappings.push(mapping('other-key')); }, v => { v.mappings.push(mapping('fixture-book', 12)); },
    v => { v.lastSync.productCount = 0; }, v => { v.lastSync.message = 'private diagnostic'; },
    v => { v.sequence = 0; }, v => { v.sequence = Number.MAX_SAFE_INTEGER + 1; },
  ];
  for (const mutate of mutations) {
    const value = envelope(), f = bucketFixture(); mutate(value);
    await assert.rejects(api.storeOdooBusinessCatalogSnapshot(f.bucket, value), { code: 'INVALID_SNAPSHOT' });
    assert.equal(f.calls.get.length, 0); assert.equal(f.calls.put.length, 0);
  }
});

test('payload, list and stored-object bounds fail closed', async () => {
  const value = envelope(); value.catalog.products = Array.from({ length: 800 }, (_, index) => ({ ...book(index + 1), title: 'x'.repeat(500) }));
  value.lastSync.productCount = 800;
  assert.throws(() => api.validateOdooBusinessCatalogEnvelope(value), { code: 'PAYLOAD_TOO_LARGE' });
  value.catalog.products = Array.from({ length: 1001 }, (_, index) => book(index + 1));
  value.lastSync.productCount = 1001;
  assert.throws(() => api.validateOdooBusinessCatalogEnvelope(value), { code: 'INVALID_SNAPSHOT' });
  const f = bucketFixture(); f.corrupt('x'.repeat(api.ODOO_BUSINESS_CATALOG_MAX_BYTES + 1));
  assert.equal((await api.getOdooBookCatalog(f.bucket, options)).status, 'invalid');
  f.corrupt('{broken');
  assert.equal((await api.getOdooBookCatalog(f.bucket, options)).status, 'invalid');
});

test('conditional persistence supports exact canonical replay, higher mappings and conflicting sequence detection', async () => {
  const f = bucketFixture(), value = envelope();
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'STORED');
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'REPLAYED');
  const reordered = Object.fromEntries(Object.entries(value).reverse());
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, reordered)).code, 'REPLAYED');
  const changed = structuredClone(value); changed.mappings[0].storefrontKey = 'new-key';
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, changed)).code, 'SEQUENCE_CONFLICT');
  changed.sequence = 2;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, changed)).code, 'STORED');
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'STALE_SEQUENCE');
  assert.equal(f.calls.put.length, 2);
  assert.equal(f.calls.put[1].opts.onlyIf.etagMatches, 'revision-1');
  assert.ok(f.calls.get.every(key => key === api.ODOO_BUSINESS_CATALOG_KEY));
  assert.ok(f.calls.put.every(call => call.key === api.ODOO_BUSINESS_CATALOG_KEY));
});

test('source revisions cannot regress or change content silently under a higher sequence', async () => {
  const f = bucketFixture(); await api.storeOdooBusinessCatalogSnapshot(f.bucket, envelope());
  for (const field of ['title', 'kind', 'price', 'templateId', 'active']) {
    const value = envelope(); value.sequence = 2; value.catalog.updatedAt = later; value.lastSync.at = later;
    value.catalog.products[0][field] = { title: 'Changed', kind: 'digital_book', price: { status: 'available', amountMinor: 100, currency: 'USD' }, templateId: 22, active: false }[field];
    assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'SOURCE_REVISION_CONFLICT');
  }
  let value = envelope(); value.sequence = 2; value.catalog.products[0].sourceRevision = older;
  value.catalog.updatedAt = later; value.lastSync.at = later;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'STALE_PRODUCT_REVISION');
  value = envelope(); value.sequence = 2; value.catalog.updatedAt = older; value.catalog.products[0].sourceRevision = older; value.lastSync.at = older;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'STALE_SNAPSHOT');
  value = envelope(); value.sequence = 2; value.catalog.products = []; value.lastSync.productCount = 0;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'SOURCE_REVISION_CONFLICT');
  value = envelope(); value.sequence = 2; value.catalog.updatedAt = later; value.lastSync.at = later;
  value.catalog.products[0].sourceRevision = later; value.catalog.products[0].price.amountMinor = 3000;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'STORED');
  const held = await api.getOdooBookByStorefrontKey(f.bucket, 'fixture-book', { now: Date.parse(later) });
  assert.deepEqual(held, { storefrontKey: 'fixture-book', status: 'stale_mapping', product: null });
  value.sequence = 3; value.mappings[0].productRevision = later;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, value)).code, 'STORED');
  assert.equal((await api.getOdooBookByStorefrontKey(f.bucket, 'fixture-book', { now: Date.parse(later) })).product.price.amountMinor, 3000);
});

test('concurrent first and update writers cannot overwrite the winner', async () => {
  const f = bucketFixture(), first = envelope();
  const created = await Promise.all([api.storeOdooBusinessCatalogSnapshot(f.bucket, first), api.storeOdooBusinessCatalogSnapshot(f.bucket, first)]);
  assert.deepEqual(created.map(item => item.code).sort(), ['STORED', 'WRITE_CONFLICT']);
  const a = envelope(), b = envelope(); a.sequence = 2; b.sequence = 2;
  a.mappings[0].storefrontKey = 'winner-a'; b.mappings[0].storefrontKey = 'winner-b';
  const updated = await Promise.all([api.storeOdooBusinessCatalogSnapshot(f.bucket, a), api.storeOdooBusinessCatalogSnapshot(f.bucket, b)]);
  assert.deepEqual(updated.map(item => item.code).sort(), ['STORED', 'WRITE_CONFLICT']);
  const winner = updated[0].ok ? a : b, loser = updated[0].ok ? b : a;
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, winner)).code, 'REPLAYED');
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, loser)).code, 'SEQUENCE_CONFLICT');
});

test('lost write receipt reconciles by exact replay without a second write', async () => {
  const f = bucketFixture(); f.control.throwAfterCommit = true;
  await assert.rejects(api.storeOdooBusinessCatalogSnapshot(f.bucket, envelope()), { code: 'STORAGE_UNAVAILABLE' });
  assert.equal(f.data().sequence, 1);
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, envelope())).code, 'REPLAYED');
  assert.equal(f.calls.put.length, 1);
});

test('missing, unavailable, invalid, stale and refresh failures withhold data and unknown counts', async () => {
  const assertHeld = result => { assert.equal(result.productCount, null); assert.equal(result.mappingCount, null); assert.deepEqual(result.items, []); };
  const f = bucketFixture(); let result = await api.getOdooBookCatalog(f.bucket, options);
  assert.equal(result.status, 'missing'); assertHeld(result);
  f.control.unavailable = true; result = await api.getOdooBookCatalog(f.bucket, options);
  assert.equal(result.status, 'unavailable'); assertHeld(result); f.control.unavailable = false;
  const foreign = envelope(); foreign.catalog.products[0].companyId = 2; f.corrupt(foreign);
  result = await api.getOdooBookCatalog(f.bucket, options); assert.equal(result.status, 'invalid'); assertHeld(result);
  f.corrupt(envelope());
  for (const now of [Date.parse(at) - 1, Date.parse(at) + api.ODOO_BUSINESS_CATALOG_MAX_AGE_MS + 1]) {
    result = await api.getOdooBookCatalog(f.bucket, { now }); assert.equal(result.status, 'stale'); assertHeld(result);
  }
  const failure = envelope(); failure.sequence = 2; failure.lastSync = { at: later, ok: false, code: 'TIMEOUT' };
  assert.equal((await api.storeOdooBusinessCatalogSnapshot(f.bucket, failure)).code, 'STORED');
  result = await api.getOdooBookCatalog(f.bucket, { now: Date.parse(later) });
  assert.equal(result.status, 'refresh_failed'); assertHeld(result);
  const empty = envelope(); empty.catalog.products = []; empty.mappings = []; empty.lastSync.productCount = 0;
  f.corrupt(empty); result = await api.getOdooBookCatalog(f.bucket, options);
  assert.equal(result.status, 'ready'); assert.equal(result.productCount, 0); assert.equal(result.mappingCount, 0);
});

test('only explicit exact mappings expose published available products; unavailable prices and stock remain withheld', async () => {
  const f = bucketFixture(); await api.storeOdooBusinessCatalogSnapshot(f.bucket, envelope());
  assert.equal((await api.getOdooBookByStorefrontKey(f.bucket, 'fixture-book', options)).product.productId, 11);
  assert.deepEqual(await api.getOdooBookByStorefrontKey(f.bucket, 'unknown-book', options), { storefrontKey: 'unknown-book', status: 'unmapped', product: null });
  for (const [mutate, expected] of [
    [v => { v.mappings[0].productId = 12; }, 'stale_mapping'],
    [v => { v.mappings[0].productRevision = older; }, 'stale_mapping'],
    [v => { v.catalog.products[0].active = false; }, 'unavailable_product'],
    [v => { v.catalog.products[0].websitePublished = false; }, 'unavailable_product'],
    [v => { v.catalog.products[0].availability = 'unavailable'; }, 'unavailable_product'],
    [v => { v.catalog.products[0].availability = 'unknown'; }, 'availability_unknown'],
    [v => { v.catalog.products[0].price = { status: 'unavailable' }; }, 'price_unavailable'],
  ]) {
    const value = envelope(); mutate(value); f.corrupt(value);
    const result = await api.getOdooBookByStorefrontKey(f.bucket, 'fixture-book', options);
    assert.equal(result.status, expected); assert.equal(result.product, null);
  }
  const unmapped = envelope(); unmapped.mappings = []; f.corrupt(unmapped);
  assert.deepEqual((await api.getOdooBookCatalog(f.bucket, options)).items, []);
});

test('server-only guard and invalid read options prevent storage access', async () => {
  const f = bucketFixture();
  for (const opts of [{ now: NaN }, { now: -1 }, { maxAgeMs: 0 }, { maxAgeMs: 31 * api.ODOO_BUSINESS_CATALOG_MAX_AGE_MS }, { companyId: 2 }]) {
    await assert.rejects(api.getOdooBookCatalog(f.bucket, opts), { code: 'INVALID_ARGUMENT' });
  }
  await assert.rejects(api.getOdooBookByStorefrontKey(f.bucket, '../private', options), { code: 'INVALID_ARGUMENT' });
  globalThis.window = {};
  try {
    assert.throws(() => api.validateOdooBusinessCatalogEnvelope(envelope()), { code: 'SERVER_ONLY' });
    await assert.rejects(api.readOdooBusinessCatalogSnapshot(f.bucket), { code: 'SERVER_ONLY' });
    await assert.rejects(api.storeOdooBusinessCatalogSnapshot(f.bucket, envelope()), { code: 'SERVER_ONLY' });
    await assert.rejects(api.getOdooBookCatalog(f.bucket, options), { code: 'SERVER_ONLY' });
    await assert.rejects(api.getOdooBookByStorefrontKey(f.bucket, 'fixture-book', options), { code: 'SERVER_ONLY' });
  } finally { delete globalThis.window; }
  assert.equal(f.calls.get.length, 0); assert.equal(f.calls.put.length, 0);
});
