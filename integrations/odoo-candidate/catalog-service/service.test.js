import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalogService } from './index.js';
import { CatalogServiceError } from './errors.js';
import { main } from './cli.js';

const SECRET = 'synthetic-never-persisted-secret';
const TIME = '2026-09-25T00:00:00.000Z';
const LATER = '2026-09-25T01:00:00.000Z';
const course = (id = 1) => ({ odoo_course_id: id, title: `Course ${id}`, course_type: 'training', visibility: 'public', enrollment_policy: 'public' });
const page = (courses = [], next = false) => ({ schema_version: 1, source: 'odoo_native', company_id: 1, website_id: 1, courses, next_after_id: next });
const code = expected => error => error instanceof CatalogServiceError && error.code === expected;

function memoryStore(initial = null) {
  let value = structuredClone(initial), locked = false;
  const store = {
    writes: [],
    async read() { return structuredClone(value); },
    async transaction(operation) {
      if (locked) throw new CatalogServiceError('WRITER_BUSY');
      locked = true;
      try {
        return await operation({ read: store.read, async write(next) {
          if (store.rejectWrite?.(next)) throw new CatalogServiceError('STORE_FAILED');
          store.writes.push(structuredClone(next)); value = structuredClone(next);
        } });
      } finally { locked = false; }
    },
  };
  return store;
}

function fakeClient(responses = [page()], identity = { id: 1, name: 'TNGo Media' }) {
  let index = 0;
  return {
    calls: [],
    async readCompanyIdentity() { return identity; },
    async getNativeCoursePage(input) {
      this.calls.push(input);
      const response = responses[index++];
      if (response instanceof Error) throw response;
      return response;
    },
  };
}

async function seeded() {
  const store = memoryStore();
  await createCatalogService({ store, client: fakeClient([page([course(1), course(2)])]), now: () => TIME }).sync();
  return store;
}

test('complete snapshot verifies identity, follows native cursor, and strips extra data', async () => {
  const store = memoryStore();
  const client = fakeClient([page([{ ...course(1), private: SECRET }], 1), page([course(2)])], { id: 1, name: 'TNGo Media', apiKey: SECRET });
  const service = createCatalogService({ store, client, now: () => TIME });
  const result = await service.sync();
  assert.equal(result.ok, true);
  assert.equal(result.snapshot.courseCount, 2);
  assert.equal(store.writes.length, 1);
  assert.deepEqual(client.calls, [{ limit: 100, afterId: 0 }, { limit: 100, afterId: 1 }]);
  assert.deepEqual(await service.getSnapshot(), { source: 'odoo_native', updatedAt: TIME, company: { id: 1, name: 'TNGo Media' }, courses: [course(1), course(2)] });
  assert.ok(!JSON.stringify(await store.read()).includes(SECRET));
  assert.deepEqual(await service.getMappings(), []);
});

test('empty published catalog is a valid complete snapshot', async () => {
  const store = memoryStore();
  const service = createCatalogService({ store, client: fakeClient(), now: () => TIME });
  assert.equal((await service.sync()).ok, true);
  assert.deepEqual((await service.getSnapshot()).courses, []);
});

test('partial traversal and raw API errors preserve last good snapshot with sanitized status', async () => {
  const store = await seeded();
  const original = (await store.read()).catalog;
  const error = Object.assign(new Error(SECRET), { code: 'AUTHENTICATION_FAILED', status: 401, debug: SECRET });
  const service = createCatalogService({ store, client: fakeClient([page([course(3)], 3), error]), now: () => LATER });
  const result = await service.sync();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'AUTHENTICATION_FAILED');
  assert.deepEqual((await store.read()).catalog, original);
  assert.deepEqual(result.lastSync, { at: LATER, ok: false, code: 'AUTHENTICATION_FAILED', status: 401 });
  assert.ok(!JSON.stringify(result).includes(SECRET));
  assert.ok(!JSON.stringify(await store.read()).includes(SECRET));
});

test('wrong company identity never reaches native page reads', async () => {
  const store = await seeded(), client = fakeClient([], { id: 2, name: 'Other company' });
  const before = (await store.read()).catalog;
  const result = await createCatalogService({ store, client, now: () => LATER }).sync();
  assert.equal(result.code, 'INVALID_RESPONSE');
  assert.equal(client.calls.length, 0);
  assert.deepEqual((await store.read()).catalog, before);
});

test('wrong scope, duplicated IDs, malformed DTOs and nonadvancing cursors cannot replace snapshot', async () => {
  for (const response of [
    { ...page([course()]), company_id: 2 }, { ...page([course()]), website_id: 2 },
    { ...page([course()]), source: 'addon' }, page([course(), course()]),
    page([{ ...course(), enrollment_policy: 'unknown' }]), page([], 1), page([course()], 2),
  ]) {
    const store = await seeded(), before = (await store.read()).catalog;
    const result = await createCatalogService({ store, client: fakeClient([response]), now: () => LATER }).sync();
    assert.equal(result.code, 'INVALID_RESPONSE');
    assert.deepEqual((await store.read()).catalog, before);
  }
});

test('pagination cap leaves prior snapshot intact', async () => {
  const store = await seeded(), before = (await store.read()).catalog;
  const service = createCatalogService({ store, client: fakeClient([page([course(3)], 3)]), now: () => LATER });
  assert.equal((await service.sync({ maxPages: 1 })).code, 'PAGINATION_LIMIT');
  assert.deepEqual((await store.read()).catalog, before);
});

test('staging write failure preserves snapshot and records a storage failure', async () => {
  const store = await seeded(), before = (await store.read()).catalog;
  store.rejectWrite = value => value.catalog.updatedAt === LATER;
  const result = await createCatalogService({ store, client: fakeClient([page([course(3)])]), now: () => LATER }).sync();
  assert.equal(result.code, 'STORE_FAILED');
  assert.deepEqual((await store.read()).catalog, before);
  assert.equal((await store.read()).lastSync.code, 'STORE_FAILED');
});

test('mappings are explicit strings and reject collisions, stale IDs and scope overrides', async () => {
  const store = await seeded(), service = createCatalogService({ store });
  assert.deepEqual((await service.setMapping({ programmeId: 'programme-a', odooCourseId: 1 })).mapping,
    { programmeId: 'programme-a', odooCourseId: 1, companyId: 1, websiteId: 1 });
  await assert.rejects(service.setMapping({ programmeId: 'programme-b', odooCourseId: 1 }), code('MAPPING_COLLISION'));
  await assert.rejects(service.setMapping({ programmeId: 'programme-b', odooCourseId: 99 }), code('STALE_MAPPING'));
  for (const input of [
    { programmeId: 1, odooCourseId: 2 }, { programmeId: ' padded ', odooCourseId: 2 },
    { programmeId: 'programme-b', odooCourseId: '2' }, { programmeId: 'programme-b', odooCourseId: 2, companyId: 2 },
  ]) await assert.rejects(service.setMapping(input), code('INVALID_ARGUMENT'));
  await service.setMapping({ programmeId: 'programme-a', odooCourseId: 2 });
  assert.equal((await service.getMappings())[0].odooCourseId, 2);
  assert.equal((await service.getMappings()).length, 1);
});

test('inactive/unpublished/absent mapped courses become stale without deleting the mapping', async () => {
  const store = await seeded(), service = createCatalogService({ store });
  await service.setMapping({ programmeId: 'programme-a', odooCourseId: 1 });
  const mappings = (await store.read()).mappings;
  const result = await createCatalogService({ store, client: fakeClient([page([course(2)])]), now: () => LATER }).sync();
  assert.equal(result.staleMappings.length, 1);
  assert.equal(result.staleMappings[0].reason, 'not_in_current_published_catalog');
  assert.deepEqual((await store.read()).mappings, mappings);
  await assert.rejects(service.setMapping({ programmeId: 'programme-b', odooCourseId: 1 }), code('STALE_MAPPING'));
  await service.removeMapping({ programmeId: 'programme-a' });
  assert.deepEqual(await service.getMappings(), []);
});

test('mapping requires snapshot and stored collisions fail closed', async () => {
  await assert.rejects(createCatalogService({ store: memoryStore() }).setMapping({ programmeId: 'programme-a', odooCourseId: 1 }), code('SNAPSHOT_REQUIRED'));
  const source = await seeded(), state = await source.read();
  state.mappings = [
    { programmeId: 'programme-a', odooCourseId: 1, companyId: 1, websiteId: 1 },
    { programmeId: 'programme-b', odooCourseId: 1, companyId: 1, websiteId: 1 },
  ];
  await assert.rejects(createCatalogService({ store: memoryStore(state) }).status(), code('INVALID_STORED_STATE'));
  state.lastSync = { at: TIME, ok: false, code: SECRET };
  state.mappings = [];
  await assert.rejects(createCatalogService({ store: memoryStore(state) }).status(), code('INVALID_STORED_STATE'));
});

test('single writer serializes sync and mapping mutations without accidental retries', async () => {
  const store = await seeded();
  let finishIdentity;
  const client = fakeClient();
  client.readCompanyIdentity = () => new Promise(resolve => { finishIdentity = resolve; });
  const service = createCatalogService({ store, client, now: () => LATER });
  const running = service.sync();
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(service.setMapping({ programmeId: 'programme-a', odooCourseId: 1 }), code('WRITER_BUSY'));
  finishIdentity({ id: 1, name: 'TNGo Media' });
  assert.equal((await running).ok, true);
});

test('CLI fixes connection scope and never emits a key/raw error', async () => {
  const lines = [], store = memoryStore();
  let seenConfig;
  const exitCode = await main(['sync'], { storeFactory: () => store, keyReader: async () => SECRET,
    clientFactory: config => { seenConfig = config; return fakeClient(); }, output: value => lines.push(value) });
  assert.equal(exitCode, 0);
  assert.deepEqual(seenConfig, { origin: 'https://tngo-tv.odoo.com', companyId: 1, websiteId: 1, apiKey: SECRET });
  assert.ok(!lines.join('').includes(SECRET));
  for (const argv of [['sync', '--key', SECRET], ['sync', '--website-id', '2'], ['sync']]) {
    const output = [];
    assert.equal(await main(argv, { storeFactory: () => store, keyReader: async () => { throw new Error(SECRET); }, output: value => output.push(value) }), 1);
    assert.ok(!output.join('').includes(SECRET));
  }
  let reads = 0;
  assert.equal(await main(['status'], { storeFactory: () => store, keyReader: async () => { reads++; return SECRET; }, output: () => {} }), 0);
  assert.equal(reads, 0);
});
