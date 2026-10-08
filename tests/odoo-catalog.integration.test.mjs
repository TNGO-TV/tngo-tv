import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import test from 'node:test';
import ts from 'typescript';
import * as schema from '../lib/server/odoo-catalog-schema.js';
import { createAcademyAdapter } from '../lib/server/odoo-academy-adapter/index.js';

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getFullText(ast)).join('\n');
  const key = '__catalogue_' + crypto.randomUUID().replaceAll('-', '');
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`); }
  finally { delete globalThis[key]; }
}
const store = await load('lib/server/odoo-catalog-store.ts', schema);
const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
const body = await load('lib/server/odoo-bridge-body.ts');
const token = 'a'.repeat(64);
const now = () => new Date().toISOString();
function state(at = now()) {
  return {
    schemaVersion: 1, companyId: 1, websiteId: 1,
    catalog: { source: 'odoo_native', updatedAt: at, company: { id: 1, name: 'TNGo' }, courses: [
      { odoo_course_id: 11, title: 'External course', course_type: 'training', visibility: 'public', enrollment_policy: 'invite' },
    ] },
    mappings: [{ programmeId: 'native-course', odooCourseId: 11, companyId: 1, websiteId: 1 }],
    lastSync: { at, ok: true, code: 'SYNCED', courseCount: 1 },
  };
}
const envelope = (sequence = 1, data = state()) => ({ schemaVersion: 1, sequence, state: data });
function bucketFixture() {
  let object = null, version = 0;
  const calls = { get: [], put: [] };
  const bucket = {
    async get(key) {
      calls.get.push(key);
      if (!object) return null;
      const current = { ...object };
      return { etag: current.etag, size: new TextEncoder().encode(current.text).byteLength,
        uploaded: new Date(current.at), json: async () => JSON.parse(current.text) };
    },
    async put(key, text, options) {
      calls.put.push({ key, text, options });
      const matches = options.onlyIf.etagMatches;
      const absent = options.onlyIf instanceof Headers && options.onlyIf.get('if-none-match') === '*';
      assert.ok(matches || absent, 'every write must be conditional');
      if ((matches && matches !== object?.etag) || (absent && object)) return null;
      object = { text, etag: `etag-${++version}`, at: now() };
      return { etag: object.etag };
    },
  };
  return { bucket, calls, data: () => object && JSON.parse(object.text), corrupt: text => { object = { text, etag: 'broken', at: now() }; } };
}
async function routeFor(bucket, secret = token) {
  return load('app/api/internal/odoo/catalog/route.ts', {
    env: { BUCKET: bucket, TNGO_ODOO_CATALOG_TOKEN: secret }, ...schema, ...store, ...auth, ...body,
  });
}
function request(value, headers = {}) {
  return new Request('https://tngo.tv/api/internal/odoo/catalog', {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(value),
  });
}

test('strict snapshot validation rejects foreign scope, collisions, unknown fields and unsafe sync metadata', () => {
  const mutations = [
    value => { value.state.companyId = 2; }, value => { value.state.websiteId = 2; },
    value => { value.state.catalog.company.id = 2; }, value => { value.state.mappings[0].websiteId = 2; },
    value => { value.state.mappings.push({ ...value.state.mappings[0], programmeId: 'another' }); },
    value => { value.state.catalog.courses[0].playbackUrl = 'secret'; },
    value => { value.apiKey = 'secret'; }, value => { value.state.lastSync.message = 'secret'; },
    value => { value.state.lastSync.courseCount = 2; }, value => { value.state.catalog.updatedAt = '2026-02-31T00:00:00.000Z'; },
    value => { value.sequence = 0; }, value => { value.state.catalog.courses[0].visibility = 'unknown'; },
  ];
  for (const mutate of mutations) { const value = envelope(); mutate(value); assert.throws(() => schema.validateOdooCatalogEnvelope(value), { code: 'INVALID_SNAPSHOT' }); }
});

test('R2 writes use one fixed private key, atomic conditions, exact replay and monotonic ordering', async () => {
  const f = bucketFixture(); const first = envelope();
  assert.deepEqual(await store.storeOdooCatalogSnapshot(f.bucket, first), { ok: true, code: 'STORED', sequence: 1 });
  assert.equal((await store.storeOdooCatalogSnapshot(f.bucket, first)).code, 'REPLAYED');
  const changed = structuredClone(first); changed.state.mappings = [];
  assert.equal((await store.storeOdooCatalogSnapshot(f.bucket, changed)).code, 'SEQUENCE_CONFLICT');
  changed.sequence = 2;
  assert.equal((await store.storeOdooCatalogSnapshot(f.bucket, changed)).code, 'STORED');
  assert.deepEqual(await store.storeOdooCatalogSnapshot(f.bucket, first), { ok: false, code: 'STALE_SEQUENCE', currentSequence: 2 });
  assert.equal(f.calls.put.length, 2);
  assert.equal(f.calls.put[1].options.onlyIf.etagMatches, 'etag-1');
  assert.ok(f.calls.get.every(key => key === 'integrations/odoo/catalog-state.json'));
  assert.ok(f.calls.put.every(call => call.key === 'integrations/odoo/catalog-state.json'));
});

test('concurrent first writers cannot both commit and an exact retry can reconcile', async () => {
  const f = bucketFixture(); const value = envelope();
  const results = await Promise.all([store.storeOdooCatalogSnapshot(f.bucket, value), store.storeOdooCatalogSnapshot(f.bucket, value)]);
  assert.deepEqual(results.map(result => result.code).sort(), ['STORED', 'WRITE_CONFLICT']);
  assert.equal((await store.storeOdooCatalogSnapshot(f.bucket, value)).code, 'REPLAYED');
});

test('higher sequence cannot replace newer source state with older or absent data', async () => {
  const f = bucketFixture(); const data = state(); await store.storeOdooCatalogSnapshot(f.bucket, envelope(1, data));
  const older = state(new Date(Date.parse(data.catalog.updatedAt) - 1000).toISOString());
  assert.equal((await store.storeOdooCatalogSnapshot(f.bucket, envelope(2, older))).code, 'STALE_SNAPSHOT');
  const absent = { schemaVersion: 1, companyId: 1, websiteId: 1, catalog: null, mappings: [], lastSync: null };
  assert.equal((await store.storeOdooCatalogSnapshot(f.bucket, envelope(2, absent))).code, 'STALE_SNAPSHOT');
  assert.equal(f.data().sequence, 1);
});

test('corrupt and unreadable stored objects cannot be overwritten silently', async () => {
  const f = bucketFixture(); f.corrupt('{broken');
  await assert.rejects(store.storeOdooCatalogSnapshot(f.bucket, envelope()), { code: 'INVALID_STORED_SNAPSHOT' });
  assert.equal(f.calls.put.length, 0);
  await assert.rejects(store.readOdooCatalogSnapshot({ get: async () => { throw Error('private provider failure'); } }), { code: 'STORAGE_UNAVAILABLE' });
  await assert.rejects(store.readOdooCatalogSnapshot({ get: async () => ({ size: schema.ODOO_CATALOG_MAX_BYTES + 1, json() { assert.fail('oversized stored object must not parse'); } }) }), { code: 'INVALID_STORED_SNAPSHOT' });
});

test('machine route rejects unconfigured or wrong credentials before reading body or storage', async () => {
  const f = bucketFixture();
  for (const secret of [undefined, '', 'short', 'A'.repeat(64)]) {
    const route = await routeFor(f.bucket, secret ?? '');
    const input = request(envelope()); const response = await route.POST(input);
    assert.equal(response.status, 503); assert.equal(input.bodyUsed, false);
    assert.equal((await response.json()).code, 'NOT_CONFIGURED');
  }
  const route = await routeFor(f.bucket);
  const input = request(envelope(), { authorization: 'Bearer ' + 'b'.repeat(64) });
  assert.equal((await route.POST(input)).status, 401); assert.equal(input.bodyUsed, false);
  assert.equal(f.calls.get.length, 0); assert.equal(f.calls.put.length, 0);
});

test('machine route bounds streamed bytes and rejects malformed or foreign snapshot bodies', async () => {
  const f = bucketFixture(); const route = await routeFor(f.bucket);
  assert.equal((await route.POST(request({ ...envelope(), unexpected: 'private' }))).status, 400);
  assert.equal((await route.POST(request(envelope(), { 'content-encoding': 'gzip' }))).status, 400);
  const oversized = request({ padding: 'x'.repeat(schema.ODOO_CATALOG_MAX_BYTES) }, { 'content-length': '1' });
  const response = await route.POST(oversized);
  assert.equal(response.status, 413); assert.deepEqual(await response.json(), { ok: false, code: 'PAYLOAD_TOO_LARGE' });
  const invalid = new Request('https://tngo.tv/api/internal/odoo/catalog', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{' });
  assert.equal((await route.POST(invalid)).status, 400);
  assert.equal(f.calls.put.length, 0);
});

test('machine route returns sanitized outcomes and preserves last good snapshot on write errors', async () => {
  const f = bucketFixture(); const route = await routeFor(f.bucket); const first = envelope();
  const stored = await route.POST(request(first)); assert.equal(stored.status, 200); assert.equal(stored.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await stored.json(), { ok: true, code: 'STORED', sequence: 1 });
  assert.equal((await (await route.POST(request(first))).json()).code, 'REPLAYED');
  f.bucket.put = async () => { throw Error('private bucket URL and token'); };
  const failed = await route.POST(request({ ...first, sequence: 2 }));
  assert.equal(failed.status, 503); assert.deepEqual(await failed.json(), { ok: false, code: 'STORAGE_UNAVAILABLE' });
  assert.equal(f.data().sequence, 1);
});

async function dashboardFor(f, nativeCourses = [{ id: 'native-course', slug: 'native-slug', title: 'Native title', shortDescription: 'Native summary', accessModel: 'paid', priceMinor: 999, testCheckoutAvailable: false }], reconcile = async state => ({ state, links: [], conflicts: [] })) {
  const dashboardModule = await load('lib/server/odoo-catalog.ts', {
    env: { BUCKET: f.bucket, TNGO_ODOO_CATALOG_TOKEN: token }, ...schema, ...store, createAcademyAdapter,
    listPublishedAcademyCourses: async () => nativeCourses,
    getPublishedAcademyCourse: async () => null,
    reconcileAcademyOdooLinks: reconcile,
  });
  return dashboardModule.getOdooCatalogDashboard();
}

test('dashboard retains native authority and withholds restricted, stale or failed-refresh metadata', async () => {
  const f = bucketFixture(); const first = state();
  await store.storeOdooCatalogSnapshot(f.bucket, envelope(1, first));
  const healthy = await dashboardFor(f);
  assert.equal(healthy.freshness, 'fresh'); assert.equal(healthy.courses[0].course.title, 'Native title');
  assert.equal(healthy.courses[0].course.priceMinor, 999); assert.equal(healthy.courses[0].odooMetadata.title, 'External course');
  assert.deepEqual((await dashboardFor(f, [])).courses, []);
  const restricted = structuredClone(first); restricted.catalog.courses[0].visibility = 'members';
  await store.storeOdooCatalogSnapshot(f.bucket, envelope(2, restricted));
  const privateResult = await dashboardFor(f); assert.equal(privateResult.restrictedMappingCount, 1);
  assert.equal(privateResult.courses[0].odooMetadata, null); assert.doesNotMatch(JSON.stringify(privateResult), /External course/);
  const failed = structuredClone(first); failed.lastSync = { at: first.catalog.updatedAt, ok: false, code: 'TIMEOUT' };
  await store.storeOdooCatalogSnapshot(f.bucket, envelope(3, failed));
  assert.equal((await dashboardFor(f)).courses[0].odooMetadata, null);
  const old = bucketFixture(); await store.storeOdooCatalogSnapshot(old.bucket, envelope(1, state(new Date(Date.now() - 86400001).toISOString())));
  const stale = await dashboardFor(old); assert.equal(stale.freshness, 'stale'); assert.equal(stale.courses[0].odooMetadata, null);
});

test('owner API rejects unauthorized users without reading catalogue state', async () => {
  let called = false;
  const route = await load('app/api/studio/odoo-catalog/route.ts', {
    requireStudioOwner: async () => ({ response: new Response(null, { status: 403 }) }),
    getOdooCatalogDashboard: async () => { called = true; },
  });
  assert.equal((await route.GET(new Request('https://tngo.tv/api/studio/odoo-catalog'))).status, 403);
  assert.equal(called, false);
});

test('owner attachments enrich the dashboard without modifying the bridge snapshot or native authority', async () => {
  const f = bucketFixture(); const snapshot = state(); snapshot.mappings = [];
  await store.storeOdooCatalogSnapshot(f.bucket, envelope(1, snapshot));
  const writes = f.calls.put.length;
  const result = await dashboardFor(f, undefined, async source => ({
    state: { ...source, mappings: [{ programmeId: 'native-course', odooCourseId: 11, companyId: 1, websiteId: 1 }] },
    links: [{ programmeId: 'native-course', odooCourseId: 11, linkedSequence: 1, linkedAt: now(), nativeStatus: 'published' }], conflicts: [],
  }));
  assert.equal(result.ownerAttachmentCount, 1);
  assert.equal(result.courses[0].metadataStatus, 'mapped');
  assert.equal(result.courses[0].course.priceMinor, 999);
  assert.equal(result.moduleReadiness, 'unknown');
  assert.equal(f.calls.put.length, writes);
  assert.deepEqual(f.data().state.mappings, []);
});

test('attachment conflicts or unavailable storage withhold enrichment while native courses remain intact', async () => {
  const f = bucketFixture(); await store.storeOdooCatalogSnapshot(f.bucket, envelope());
  const conflict = await dashboardFor(f, undefined, async source => ({
    state: { ...source, mappings: [] }, links: [],
    conflicts: [{ programmeId: 'native-course', odooCourseId: 11, code: 'mapping_conflict' }],
  }));
  assert.equal(conflict.attachmentConflictCount, 1);
  assert.equal(conflict.courses[0].odooMetadata, null);
  const unavailable = await dashboardFor(f, undefined, async () => { throw Error('table unavailable'); });
  assert.equal(unavailable.attachmentStoreAvailable, false);
  assert.equal(unavailable.ownerAttachmentCount, null);
  assert.equal(unavailable.courses[0].odooMetadata, null);
  assert.equal(unavailable.courses[0].course.title, 'Native title');
  assert.equal(unavailable.nativeCoursesAvailable, true);
});

test('a failed first sync is reported as failed rather than awaiting a first catalogue', async () => {
  const f = bucketFixture();
  await store.storeOdooCatalogSnapshot(f.bucket, envelope(1, { schemaVersion: 1, companyId: 1, websiteId: 1, catalog: null, mappings: [], lastSync: { at: now(), ok: false, code: 'TIMEOUT' } }));
  const result = await dashboardFor(f);
  assert.equal(result.freshness, 'refresh_failed');
  assert.equal(result.lastSync.code, 'TIMEOUT');
  assert.equal(result.courses[0].odooMetadata, null);
});

test('public asset route cannot resolve the catalogue storage key as an asset', async () => {
  const route = await load('app/api/v1/partners/assets/[assetId]/route.ts', {
    getD1: () => assert.fail('invalid asset ID must not reach database'),
    getMediaBucket: () => assert.fail('catalogue key must not reach public bucket read'),
    apiError: (_code, _message, status) => new Response(null, { status }),
  });
  for (const assetId of ['integrations/odoo/catalog-state.json', 'integrations%2Fodoo%2Fcatalog-state.json']) {
    const response = await route.GET(new Request('https://tngo.tv/api/v1/partners/assets/invalid'), { params: Promise.resolve({ assetId }) });
    assert.equal(response.status, 404);
  }
});
