import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createFileStore } from './file-store.js';

const privateTestRoot = process.env.TNGO_PRIVATE_FS_TEST_ROOT;
const linuxOnly = { skip: process.platform !== 'linux' ? 'Linux only' : !privateTestRoot ? 'Real private filesystem acceptance requires an explicitly supplied trusted test root; not verified in this sandbox.' : false };
if (privateTestRoot && !path.isAbsolute(privateTestRoot)) throw new Error('TNGO_PRIVATE_FS_TEST_ROOT must be absolute.');
async function fixture(operation) {
  const directory = await fs.mkdtemp(path.join(privateTestRoot, '.tngo-catalog-test-'));
  try { await operation(directory); } finally { await fs.rm(directory, { recursive: true, force: true }); }
}

test('Linux store writes private atomic state and enforces one writer', linuxOnly, async () => fixture(async root => {
  const directory = path.join(root, 'catalog'), store = createFileStore(directory);
  assert.equal(await store.read(), null);
  await store.transaction(async tx => { await tx.write({ synthetic: 'first' }); });
  assert.deepEqual(await store.read(), { synthetic: 'first' });
  assert.equal((await fs.stat(directory)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(path.join(directory, 'catalog-state.json'))).mode & 0o777, 0o600);
  let release;
  const hold = store.transaction(() => new Promise(resolve => { release = resolve; }));
  let failed;
  const observed = hold.catch(error => { failed = error; });
  while (!release && !failed) await new Promise(resolve => setImmediate(resolve));
  if (failed) throw failed;
  void observed;
  await assert.rejects(createFileStore(directory).transaction(async () => {}), { code: 'WRITER_BUSY' });
  release(); await hold;
  await store.transaction(async tx => { await tx.write({ synthetic: 'second' }); });
  assert.deepEqual(await store.read(), { synthetic: 'second' });
  assert.deepEqual(await fs.readdir(directory), ['catalog-state.json']);
}));

test('Linux store rejects directory/file symlinks, hardlinks and unsafe permissions', linuxOnly, async () => fixture(async root => {
  const directory = path.join(root, 'catalog'), store = createFileStore(directory);
  await store.transaction(async tx => { await tx.write({ synthetic: true }); });
  const filename = path.join(directory, 'catalog-state.json');
  await fs.chmod(filename, 0o644);
  await assert.rejects(store.read(), { code: 'UNSAFE_STORAGE' });
  await fs.chmod(filename, 0o600);
  await fs.link(filename, path.join(root, 'hardlink'));
  await assert.rejects(store.read(), { code: 'UNSAFE_STORAGE' });
  await fs.unlink(path.join(root, 'hardlink'));
  await fs.rename(filename, path.join(root, 'target'));
  await fs.symlink(path.join(root, 'target'), filename);
  await assert.rejects(store.read(), { code: 'UNSAFE_STORAGE' });
  await fs.symlink(directory, path.join(root, 'linked'));
  await assert.rejects(createFileStore(path.join(root, 'linked')).read(), { code: 'UNSAFE_STORAGE' });
  await fs.chmod(directory, 0o750);
  await assert.rejects(store.read(), { code: 'UNSAFE_STORAGE' });
}));

test('Linux store preserves prior file when transaction fails before replacement', linuxOnly, async () => fixture(async root => {
  const directory = path.join(root, 'catalog'), store = createFileStore(directory);
  await store.transaction(async tx => { await tx.write({ synthetic: 'good' }); });
  await assert.rejects(store.transaction(async () => { throw new Error('synthetic failure'); }), { code: 'STORE_FAILED' });
  assert.deepEqual(await store.read(), { synthetic: 'good' });
  assert.deepEqual(await fs.readdir(directory), ['catalog-state.json']);
}));
