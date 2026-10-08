import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCrmFileStore } from './file-store.js';
import { createCrmExporter } from './index.js';
import { hash, snapshot } from './enquiry-snapshot.js';
import { CrmExportError } from './errors.js';
import { CatalogServiceError, fail as catalogFail } from '../catalog-service/errors.js';

const key = 'a'.repeat(64), entry = { fingerprint: 'b'.repeat(64), status: 'creating' };
const fixtureBase = process.env.TNGO_CRM_TEST_ROOT ?? fileURLToPath(new URL('../../../', import.meta.url));
async function unsafeFixtureReason() {
  if (!path.isAbsolute(fixtureBase)) return 'TNGO_CRM_TEST_ROOT must be an absolute trusted test directory.';
  let ancestor = '/';
  for (const component of fixtureBase.split('/').filter(Boolean)) {
    ancestor = path.join(ancestor, component);
    const stat = await fs.lstat(ancestor);
    if (!stat.isDirectory() || stat.isSymbolicLink() || ![0, process.getuid()].includes(stat.uid) || (stat.mode & 0o022)) {
      return 'Real private-filesystem verification unavailable: fixture ancestry fails production ownership/mode policy; no filesystem test writes attempted.';
    }
  }
  return null;
}
const fixtureReason = process.platform === 'linux' ? await unsafeFixtureReason() : 'Private filesystem adapter requires Linux.';
if (process.env.TNGO_CRM_TEST_ROOT && process.platform === 'linux' && fixtureReason) throw Error(fixtureReason);
const linuxOnly = { skip: fixtureReason ?? false };
async function fixture(operation) {
  // Do not weaken production ancestry checks or use the live home journal.
  const reason = await unsafeFixtureReason(); if (reason) throw Error(reason);
  const root = await fs.mkdtemp(path.join(fixtureBase, '.tngo-crm-test-'));
  try { await operation(path.join(root, 'crm')); } finally { await fs.rm(root, { recursive: true, force: true }); }
}

function exporterFixture(directory) {
  const enquiry = { persisted: true, id: 'brand_enquiry_disk_fixture', organizationId: 'org_tngo', publicReference: 'TNGO-DISK-FIXTURE',
    channelId: 'channel_tngo_originals', recipientLabel: 'Synthetic TNGo', senderName: 'Synthetic Sender', replyEmail: 'fixture@example.invalid',
    country: '', subject: 'Synthetic restart fixture', message: 'Synthetic local restart test only.', consentConfirmed: true,
    createdAt: '2026-01-01T00:00:00.000Z', status: 'new', version: 1,
    routing: { destination: 'tngo', routeId: 'tngo.advertising', recordedAt: '2026-01-01T00:00:00.000Z' } };
  const routing = { schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
    verifiedAt: '2026-01-01T00:00:00.000Z', evidenceSha256: 'a'.repeat(64),
    routes: [{ routeId: 'tngo.advertising', teamId: 106, stageId: 215 }] };
  const reference = `org_tngo:enquiry:${enquiry.id}`, journalKey = hash(reference), fingerprint = hash(JSON.stringify(snapshot(enquiry, enquiry.id)));
  const state = { creates: 0, finds: 0, visibleRows: [], createdRow: null };
  const client = {
    async verifyRouting() {},
    async findByReference(actualReference, routeId) {
      assert.equal(actualReference, reference); assert.equal(routeId, enquiry.routing.routeId);
      state.finds++; return structuredClone(state.visibleRows);
    },
    async createLead(values, routeId) {
      assert.equal(routeId, enquiry.routing.routeId);
      assert.deepEqual([values.company_id, values.team_id, values.stage_id], [1, 106, 215]);
      assert.equal(values.x_tngo_enquiry_ref, reference); assert.equal(values.x_tngo_enquiry_hash, fingerprint);
      const persisted = JSON.parse(await fs.readFile(path.join(directory, 'catalog-state.json'), 'utf8'));
      assert.deepEqual(persisted.entries[journalKey], { fingerprint, status: 'creating' }, 'the real pre-create checkpoint must already be readable');
      state.creates++;
      state.createdRow = { id: 701, company_id: [1, 'Synthetic TNGo'], team_id: [106, 'Synthetic advertising'],
        x_tngo_enquiry_ref: reference, x_tngo_enquiry_hash: fingerprint };
      throw new Error('Synthetic create reply lost; remote outcome is unknown');
    },
  };
  const restart = () => createCrmExporter({ routing, client, store: createCrmFileStore(directory),
    source: { async get(id) { assert.equal(id, enquiry.id); return structuredClone(enquiry); } } });
  return { state, restart, id: enquiry.id, journalKey, fingerprint };
}

test('CRM Linux journal persists checkpoints privately across adapter instances', linuxOnly, () => fixture(async directory => {
  await createCrmFileStore(directory).withLock(async tx => {
    assert.equal(await tx.read(key), null);
    await tx.write(key, entry);
  });
  await createCrmFileStore(directory).withLock(async tx => {
    assert.deepEqual(await tx.read(key), entry);
    await tx.write(key, { ...entry, status: 'complete', leadId: 41 });
  });
  const filename = path.join(directory, 'catalog-state.json');
  const state = JSON.parse(await fs.readFile(filename, 'utf8'));
  assert.deepEqual(state, { schemaVersion: 1, entries: { [key]: { ...entry, status: 'complete', leadId: 41 } } });
  assert.equal((await fs.stat(filename)).mode & 0o777, 0o600);
  assert.equal((await fs.stat(directory)).mode & 0o777, 0o700);
}));

test('CRM Linux store enforces cross-instance writer lock and preserves service error codes', linuxOnly, () => fixture(async directory => {
  let release, failed;
  const held = createCrmFileStore(directory).withLock(() => new Promise(resolve => { release = resolve; }));
  held.catch(error => { failed = error; });
  while (!release && !failed) await new Promise(resolve => setImmediate(resolve));
  if (failed) throw failed;
  await assert.rejects(createCrmFileStore(directory).withLock(async () => {}), { code: 'WRITER_BUSY' });
  release(); await held;
  await assert.rejects(createCrmFileStore(directory).withLock(async tx => {
    await tx.write(key, entry); throw new CrmExportError('RECONCILIATION_REQUIRED');
  }), { code: 'RECONCILIATION_REQUIRED' });
  await createCrmFileStore(directory).withLock(async tx => assert.deepEqual(await tx.read(key), entry));
}));

test('CRM Linux store rejects PII/unknown fields and malformed existing journal', linuxOnly, () => fixture(async directory => {
  const store = createCrmFileStore(directory);
  await store.withLock(async tx => { await tx.write(key, entry); });
  await assert.rejects(store.withLock(tx => tx.write(key, { ...entry, email: 'synthetic@example.test' })), { code: 'INVALID_STORED_STATE' });
  await assert.rejects(store.withLock(tx => tx.write('raw-enquiry-id', entry)), { code: 'INVALID_STORED_STATE' });
  const filename = path.join(directory, 'catalog-state.json');
  const exporter = exporterFixture(directory);
  for (const [contents, code] of [
    [JSON.stringify({ schemaVersion: 1, entries: { [key]: { ...entry, email: 'synthetic@example.test' } } }), 'INVALID_STORED_STATE'],
    ['{"schemaVersion":2,"entries":', 'STORE_FAILED'],
    ['null', 'STORE_FAILED'],
    ['{}', 'INVALID_STORED_STATE'],
    [JSON.stringify({ schemaVersion: 2 }), 'INVALID_STORED_STATE'],
    [JSON.stringify({ schemaVersion: 2, entries: null }), 'INVALID_STORED_STATE'],
    [JSON.stringify({ schemaVersion: 2, entries: { [key]: { fingerprint: entry.fingerprint, status: 'complete' } } }), 'INVALID_STORED_STATE'],
    [JSON.stringify({ schemaVersion: 2, entries: { [key]: { status: 'creating' } } }), 'INVALID_STORED_STATE'],
  ]) {
    await fs.writeFile(filename, contents);
    await assert.rejects(exporter.restart().exportEnquiry(exporter.id), { code });
    assert.equal(await fs.readFile(filename, 'utf8'), contents, 'malformed creation evidence must not be reset or overwritten');
    assert.equal(exporter.state.creates, 0); assert.equal(exporter.state.finds, 0);
  }
}));

test('actual private adapter with virtual filesystem distinguishes absent journal from existing JSON null', async () => {
  // Exercise the real decoder and read checks with injected file metadata/bytes.
  // This is a virtual unit test, not OS permissions, locking or fsync acceptance.
  const directory = '/virtual-crm', filename = `${directory}/catalog-state.json`;
  const fileStat = { uid: 1000, mode: 0o600, nlink: 1, isFile: () => true, isSymbolicLink: () => false };
  const directoryStat = { uid: 1000, mode: 0o700, isDirectory: () => true, isSymbolicLink: () => false };
  const state = { contents: undefined, opens: 0, closes: 0 };
  const virtualFs = {
    async lstat(name) {
      if (name === directory) return directoryStat;
      assert.equal(name, filename);
      if (state.contents === undefined) throw Object.assign(new Error('Synthetic absent file'), { code: 'ENOENT' });
      return fileStat;
    },
    async open(name, flags) {
      assert.equal(name, filename); assert.equal(flags, constants.O_RDONLY | constants.O_NOFOLLOW);
      assert.notEqual(state.contents, undefined); state.opens++;
      const bytes = Buffer.from(state.contents); let offset = 0;
      return {
        stat: async () => fileStat,
        async read(target, start, maximum) {
          const count = Math.min(maximum, bytes.length - offset);
          bytes.copy(target, start, offset, offset + count); offset += count;
          return { bytesRead: count };
        },
        async close() { state.closes++; },
      };
    },
  };
  const original = await fs.readFile(new URL('../catalog-service/file-store.js', import.meta.url), 'utf8');
  const body = original.replace(/^import\s[\s\S]*?;\s*$/gm, '');
  const token = `__crm_virtual_file_adapter_${randomUUID().replaceAll('-', '')}`;
  const dependencies = { fs: virtualFs, constants, path, randomUUID, CatalogServiceError, fail: catalogFail,
    userInfo: () => { throw new Error('Home or credentials must not be consulted'); },
    process: { platform: 'linux', getuid: () => 1000, geteuid: () => 1000, pid: 123 } };
  globalThis[token] = dependencies;
  let adapter;
  try {
    const code = `const {${Object.keys(dependencies).join(',')}}=globalThis[${JSON.stringify(token)}];\n${body}`;
    adapter = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  } finally { delete globalThis[token]; }
  assert.equal(await adapter.createFileStore(directory).read(), null);
  assert.equal(state.opens, 0, 'a genuinely absent journal is not opened');
  for (const contents of ['null', ' null\n', '{"schemaVersion":2,"entries":']) {
    state.contents = contents;
    await assert.rejects(adapter.createFileStore(directory).read(), { code: 'INVALID_STORED_STATE' });
    assert.equal(state.closes, state.opens);
  }
  const valid = { schemaVersion: 2, entries: { [key]: entry } };
  state.contents = JSON.stringify(valid);
  assert.deepEqual(await adapter.createFileStore(directory).read(), valid);
  assert.equal(state.closes, state.opens);
});

test('CRM real journal holds an unknown create across exporter restarts and completes only the original visible lead', linuxOnly, () => fixture(async directory => {
  const f = exporterFixture(directory);
  await assert.rejects(f.restart().exportEnquiry(f.id), { code: 'ODOO_FAILED' });
  assert.equal(f.state.creates, 1);
  await createCrmFileStore(directory).withLock(async tx => {
    assert.deepEqual(await tx.read(f.journalKey), { fingerprint: f.fingerprint, status: 'creating' });
  });
  // Construct another exporter and file adapter: no transaction-local state is retained.
  await assert.rejects(f.restart().exportEnquiry(f.id), { code: 'RECONCILIATION_REQUIRED' });
  assert.equal(f.state.creates, 1); assert.equal(f.state.visibleRows.length, 0);
  await createCrmFileStore(directory).withLock(async tx => {
    assert.deepEqual(await tx.read(f.journalKey), { fingerprint: f.fingerprint, status: 'creating' });
  });
  f.state.visibleRows = [structuredClone(f.state.createdRow)];
  assert.deepEqual(await f.restart().exportEnquiry(f.id), { status: 'reconciled', leadId: 701 });
  await createCrmFileStore(directory).withLock(async tx => {
    assert.deepEqual(await tx.read(f.journalKey), { fingerprint: f.fingerprint, status: 'complete', leadId: 701 });
  });
  assert.deepEqual(await f.restart().exportEnquiry(f.id), { status: 'reconciled', leadId: 701 });
  assert.equal(f.state.creates, 1); assert.equal(f.state.visibleRows[0].x_tngo_enquiry_hash, f.fingerprint);
}));

test('CRM durable adapter rejects unsupported platforms explicitly', { skip: process.platform === 'linux' }, async () => {
  await assert.rejects(createCrmFileStore().withLock(async () => {}), { code: 'LINUX_REQUIRED' });
});

test('CRM journal reads legacy entries and durably appends version-two recovery history', linuxOnly, () => fixture(async directory => {
  const store = createCrmFileStore(directory), secondKey = 'c'.repeat(64);
  await store.withLock(tx => tx.write(key, entry));
  const transition = { requestId: 'reconcile_tngo_enquiry_fixture', previousEventId: 'outbox_tngo_enquiry_previous', eventId: 'outbox_tngo_enquiry_current',
    outcome: 'existing_lead', leadId: 41, previousFingerprint: entry.fingerprint, currentFingerprint: 'c'.repeat(64),
    previousSourceSha256: 'd'.repeat(64), sourceSha256: 'e'.repeat(64) };
  const recovered = { ...entry, status: 'complete', leadId: 41, transitions: [transition] };
  await store.withLock(async tx => { assert.deepEqual(await tx.read(key), entry); await tx.write(key, recovered); await tx.write(secondKey, { fingerprint: 'f'.repeat(64), status: 'prepared' }); });
  await createCrmFileStore(directory).withLock(async tx => {
    assert.deepEqual(await tx.read(key), recovered); assert.equal((await tx.read(secondKey)).status, 'prepared');
  });
  const saved = JSON.parse(await fs.readFile(path.join(directory, 'catalog-state.json'), 'utf8'));
  assert.equal(saved.schemaVersion, 2); assert.deepEqual(saved.entries[key], recovered);
  await assert.rejects(store.withLock(tx => tx.write(key, { ...recovered, transitions: [{ ...transition, email: 'private@example.invalid' }] })), { code: 'INVALID_STORED_STATE' });
  await store.withLock(async tx => assert.deepEqual(await tx.read(key), recovered));
}));
