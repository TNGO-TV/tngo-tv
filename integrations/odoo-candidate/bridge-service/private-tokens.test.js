import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as realFs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readBridgeToken as readRealBridgeToken } from './private-tokens.js';

// Exercise the unchanged production reader with an injected virtual filesystem.
// This does not establish acceptance of the candidate workspace's real ancestors.
async function fixture(operation) {
  const uid = process.getuid();
  const directory = '/trusted/bridge';
  const files = new Map([
    ['/trusted', { kind: 'directory', uid: 0, mode: 0o755, nlink: 1 }],
    [directory, { kind: 'directory', uid, mode: 0o700, nlink: 1 }],
    [`${directory}/catalog-token`, { kind: 'file', uid, mode: 0o600, nlink: 1, content: 'a'.repeat(64) + '\n' }],
    [`${directory}/enquiries-token`, { kind: 'file', uid, mode: 0o600, nlink: 1, content: 'b'.repeat(64) }],
    [`${directory}/commerce-token`, { kind: 'file', uid, mode: 0o600, nlink: 1, content: 'c'.repeat(64) }],
  ]);
  const stat = filename => {
    const record = files.get(filename);
    if (!record) throw new Error('synthetic unavailable file');
    return { ...record, size: Buffer.byteLength(record.content ?? ''), isFile: () => record.kind === 'file',
      isDirectory: () => record.kind === 'directory', isSymbolicLink: () => record.kind === 'symlink' };
  };
  const opened = [];
  const fs = { lstat: async filename => stat(filename), open: async (filename, flags) => {
    opened.push(filename); assert.ok(flags & constants.O_NOFOLLOW);
    let offset = 0;
    return { stat: async () => stat(filename), close: async () => {}, read: async (target, start, length) => {
      const source = Buffer.from(files.get(filename).content); const size = Math.min(length, source.length - offset);
      source.copy(target, start, offset, offset + size); offset += size; return { bytesRead: size };
    } };
  } };
  const key = '__token_fs_' + crypto.randomUUID().replaceAll('-', '');
  globalThis[key] = fs;
  const source = (await readFile(new URL('./private-tokens.js', import.meta.url), 'utf8'))
    .replace("import * as fs from 'node:fs/promises';", `const fs = globalThis[${JSON.stringify(key)}];`)
    .replace("from './errors.js'", `from '${new URL('./errors.js', import.meta.url).href}'`);
  try {
    const { readBridgeToken } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    await operation({ readBridgeToken, directory, files, opened });
  } finally { delete globalThis[key]; }
}

const linuxOnly = { skip: process.platform !== 'linux' };
const privateTestRoot = process.env.TNGO_BRIDGE_TOKEN_TEST_ROOT;
test('real Linux token loader accepts private fixture files and rejects malformed tokens and links', {
  skip: process.platform !== 'linux' ? 'Private token loader requires Linux.'
    : !privateTestRoot ? 'Set TNGO_BRIDGE_TOKEN_TEST_ROOT to an existing safe non-live test root to opt into real filesystem acceptance.' : false,
}, async () => {
  // Read metadata before creating anything. The loader's ownership/mode guard is
  // unchanged; unsafe supplied roots fail this test rather than being repaired.
  assert.equal(process.geteuid(), process.getuid(), 'Fixture requires matching real/effective uid.');
  assert.ok(path.isAbsolute(privateTestRoot) && path.normalize(privateTestRoot) === privateTestRoot
    && privateTestRoot !== '/', 'Supply an absolute normalized non-live test root.');
  let ancestor = '/';
  for (const component of privateTestRoot.split('/').filter(Boolean)) {
    ancestor = path.join(ancestor, component);
    const stat = await realFs.lstat(ancestor);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink() && [0, process.getuid()].includes(stat.uid)
      && !(stat.mode & 0o022), 'Fixture ancestry must satisfy the unchanged production ownership/mode policy.');
  }
  const directory = await realFs.mkdtemp(path.join(privateTestRoot, '.tngo-bridge-token-test-'));
  const catalog = path.join(directory, 'catalog-token'), enquiries = path.join(directory, 'enquiries-token');
  const createFixtureFile = async (filename, contents) => {
    const handle = await realFs.open(filename, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await handle.writeFile(contents); } finally { await handle.close(); }
  };
  try {
    // Fixed synthetic values are never installed credentials. Every reader call
    // supplies this newly created directory; no default/home key path is used.
    await createFixtureFile(catalog, 'a'.repeat(64) + '\n');
    await createFixtureFile(enquiries, 'b'.repeat(64));
    assert.equal(await readRealBridgeToken('catalog', directory), 'a'.repeat(64));
    assert.equal(await readRealBridgeToken('enquiries', directory), 'b'.repeat(64));
    assert.equal(await readFile(catalog, 'utf8'), 'a'.repeat(64) + '\n');
    await assert.rejects(readRealBridgeToken('api-key', directory), { code: 'INVALID_ARGUMENT' });
    for (const contents of ['z'.repeat(64), 'a'.repeat(63), 'a'.repeat(66), 'a'.repeat(64) + '\r']) {
      await realFs.unlink(catalog);
      await createFixtureFile(catalog, contents);
      await assert.rejects(readRealBridgeToken('catalog', directory), { code: 'UNSAFE_STORAGE' });
      assert.equal(await readFile(catalog, 'utf8'), contents, 'Rejected fixture contents must remain unchanged.');
    }
    await realFs.unlink(catalog);
    await realFs.symlink(enquiries, catalog);
    await assert.rejects(readRealBridgeToken('catalog', directory), { code: 'UNSAFE_STORAGE' });
    await realFs.unlink(catalog);
    await realFs.link(enquiries, catalog);
    await assert.rejects(readRealBridgeToken('catalog', directory), { code: 'UNSAFE_STORAGE' });
    await realFs.unlink(catalog);
    assert.equal(await readRealBridgeToken('enquiries', directory), 'b'.repeat(64));
    const linkedDirectory = path.join(directory, 'linked-directory');
    await realFs.symlink(directory, linkedDirectory);
    await assert.rejects(readRealBridgeToken('enquiries', linkedDirectory), { code: 'UNSAFE_STORAGE' });
  } finally {
    // Remove only the unique fixture created by this test, never the supplied root.
    await realFs.rm(directory, { recursive: true, force: true });
  }
});
test('dedicated virtual token files are read with no-follow handles and never read api-key', linuxOnly, () => fixture(async ({ readBridgeToken, directory, opened }) => {
  assert.equal(await readBridgeToken('catalog', directory), 'a'.repeat(64));
  assert.equal(await readBridgeToken('enquiries', directory), 'b'.repeat(64));
  assert.equal(await readBridgeToken('commerce', directory), 'c'.repeat(64));
  await assert.rejects(readBridgeToken('api-key', directory), { code: 'INVALID_ARGUMENT' });
  assert.deepEqual(opened, [`${directory}/catalog-token`, `${directory}/enquiries-token`, `${directory}/commerce-token`]);
}));
test('virtual filesystem rejects unsafe modes, ownership, links, ancestors and token contents', linuxOnly, async () => {
  for (const mutate of [
    f => { f.get('/trusted/bridge/catalog-token').mode = 0o644; },
    f => { f.get('/trusted/bridge/catalog-token').nlink = 2; },
    f => { f.get('/trusted/bridge/catalog-token').kind = 'symlink'; },
    f => { f.get('/trusted/bridge/catalog-token').uid = process.getuid() + 1; },
    f => { f.get('/trusted/bridge/catalog-token').content = 'Z'.repeat(64); },
    f => { f.get('/trusted/bridge/catalog-token').content = 'a'.repeat(66); },
    f => { f.get('/trusted/bridge').mode = 0o750; },
    f => { f.get('/trusted').mode = 0o777; },
    f => { f.get('/trusted').kind = 'symlink'; },
  ]) await fixture(async ({ readBridgeToken, directory, files }) => {
    mutate(files); await assert.rejects(readBridgeToken('catalog', directory), { code: 'UNSAFE_STORAGE' });
  });
});
