import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatalogPusher } from './catalog.js';
import { validateOdooCatalogEnvelope } from './catalog-schema.js';

const origin = 'https://tngotv.com', at = '2026-09-25T12:00:00.000Z';
function state() {
  return { schemaVersion: 1, companyId: 1, websiteId: 1,
    catalog: { source: 'odoo_native', updatedAt: at, company: { id: 1, name: 'Synthetic TNGo' }, courses: [
      { odoo_course_id: 1, title: 'Synthetic course', course_type: 'training', visibility: 'public', enrollment_policy: 'public' },
    ] }, mappings: [], lastSync: { at, ok: true, code: 'SYNCED', courseCount: 1 } };
}
function journal(initial = null) {
  let saved = structuredClone(initial);
  const writes = [];
  return { writes, read: () => structuredClone(saved), transaction: async action => action({
    read: async () => structuredClone(saved), write: async value => { saved = structuredClone(value); writes.push(structuredClone(value)); },
  }) };
}

test('invalid receiver wire data never becomes pending; a corrected source can be sent next time', async () => {
  let source = state(), reads = 0, sends = 0;
  source.catalog.courses[0].title = 'First\nSecond';
  const store = journal();
  const pusher = createCatalogPusher({ origin, journalStore: store,
    sourceStore: { read: async () => { reads++; return source; } },
    client: { pushCatalog: async envelope => {
      sends++; validateOdooCatalogEnvelope(envelope);
      return { ok: true, code: 'STORED', sequence: envelope.sequence };
    } },
  });
  await assert.rejects(pusher.push(), { code: 'INVALID_SNAPSHOT' });
  assert.equal(store.read(), null); assert.equal(store.writes.length, 0); assert.equal(sends, 0);
  source = state();
  assert.deepEqual(await pusher.push(), { ok: true, code: 'STORED', sequence: 1, courseCount: 1, mappingCount: 0 });
  assert.equal(reads, 2); assert.equal(sends, 1); assert.equal(store.read().nextSequence, 2);
});

test('all receiver-only state constraints are checked before a durable pending write', async () => {
  for (const mutate of [
    value => { value.catalog.company.name = 'Invalid\tname'; },
    value => { value.catalog.courses[0].title = '   '; },
    value => { value.lastSync.courseCount = 2; },
    value => { value.lastSync = null; },
    value => { value.lastSync.at = '2026-09-25T13:00:00.000Z'; },
    value => { value.catalog.updatedAt = value.lastSync.at = '2026-02-30T12:00:00.000Z'; },
  ]) {
    const source = state(); mutate(source); const store = journal();
    const pusher = createCatalogPusher({ origin, journalStore: store, sourceStore: { read: async () => source },
      client: { pushCatalog: async () => assert.fail('invalid wire state must never be sent') } });
    await assert.rejects(pusher.push(), { code: 'INVALID_SNAPSHOT' });
    assert.equal(store.read(), null); assert.equal(store.writes.length, 0);
  }
});

test('invalid old pending state is retained for review without sending or substituting new source', async () => {
  const pending = { schemaVersion: 1, sequence: 4, state: state() };
  pending.state.catalog.courses[0].title = 'Old\ninvalid title';
  const saved = { schemaVersion: 1, origin, nextSequence: 4, pending };
  const store = journal(saved);
  const pusher = createCatalogPusher({ origin, journalStore: store,
    sourceStore: { read: async () => assert.fail('uncertain pending state must not be replaced') },
    client: { pushCatalog: async () => assert.fail('invalid pending state must not be sent') },
  });
  await assert.rejects(pusher.push(), { code: 'INVALID_STORED_STATE' });
  assert.deepEqual(store.read(), saved); assert.equal(store.writes.length, 0);
});

test('valid saved pending envelope retries byte-for-byte without canonical rewriting', async () => {
  const source = state(); source.catalog.courses.push({ ...source.catalog.courses[0], odoo_course_id: 2 }); source.lastSync.courseCount = 2;
  source.mappings = [
    { programmeId: 'z-programme', odooCourseId: 1, companyId: 1, websiteId: 1 },
    { programmeId: 'a-programme', odooCourseId: 2, companyId: 1, websiteId: 1 },
  ];
  const pending = { schemaVersion: 1, sequence: 4, state: source }, encoded = JSON.stringify(pending);
  const store = journal({ schemaVersion: 1, origin, nextSequence: 4, pending });
  const pusher = createCatalogPusher({ origin, journalStore: store,
    sourceStore: { read: async () => assert.fail('pending retry must not read source') },
    client: { pushCatalog: async envelope => {
      validateOdooCatalogEnvelope(envelope); assert.equal(JSON.stringify(envelope), encoded);
      return { ok: true, code: 'REPLAYED', sequence: 4 };
    } },
  });
  assert.equal((await pusher.push()).code, 'REPLAYED'); assert.equal(store.read().pending, null);
});

test('bridge strict schema stays identical to the application receiver schema', async () => {
  const configured = process.env.TNGO_TEST_APP_DIR;
  if (configured !== undefined && !configured) throw new Error('TNGO_TEST_APP_DIR must name the application checkout.');
  const app = configured === undefined ? fileURLToPath(new URL('../../../', import.meta.url)) : resolve(configured);
  const receiver = await readFile(resolve(app, 'lib/server/odoo-catalog-schema.js'));
  assert.deepEqual(await readFile(new URL('./catalog-schema.js', import.meta.url)), receiver);
});
