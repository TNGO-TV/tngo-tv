import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { routingFixture } from '../test-support/routing.js';

async function injectedReader(change = {}) {
  const filename = '/operator/verified-routes.json';
  const file = { uid: process.getuid(), nlink: 1, mode: 0o644, content: JSON.stringify(routingFixture), kind: 'file', ...change };
  const metadata = () => ({ ...file, size: Buffer.byteLength(file.content), isFile: () => file.kind === 'file', isSymbolicLink: () => file.kind === 'symlink' });
  let closed = false, opened = 0;
  const fs = { lstat: async path => path === '/operator'
    ? { uid: 0, mode: change.ancestorMode ?? 0o755, isDirectory: () => true, isSymbolicLink: () => false }
    : metadata(), open: async (path, flags) => {
    assert.equal(path, filename); assert.ok(flags & constants.O_NOFOLLOW); opened++;
    let offset = 0;
    return { stat: async () => metadata(), close: async () => { closed = true; }, read: async (target, start, length) => {
      const source = Buffer.from(file.content); const size = Math.min(length, source.length - offset);
      source.copy(target, start, offset, offset + size); offset += size; return { bytesRead: size };
    } };
  } };
  const key = '__routing_fs_' + crypto.randomUUID().replaceAll('-', '');
  globalThis[key] = fs;
  const source = (await readFile(new URL('./routing-config.js', import.meta.url), 'utf8'))
    .replace("import * as fs from 'node:fs/promises';", `const fs = globalThis[${JSON.stringify(key)}];`)
    .replace("from './errors.js'", `from '${new URL('./errors.js', import.meta.url).href}'`)
    .replace("from '../routing.js'", `from '${new URL('../routing.js', import.meta.url).href}'`);
  try {
    const { readRoutingConfigurationFile } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    return { read: () => readRoutingConfigurationFile(filename), get closed() { return closed; }, get opened() { return opened; } };
  } finally { delete globalThis[key]; }
}

test('nonsecret routing reader uses a bounded no-follow read and returns only validated receipt data', { skip: process.platform !== 'linux' }, async () => {
  const fixture = await injectedReader();
  assert.deepEqual(await fixture.read(), routingFixture);
  assert.equal(fixture.opened, 1); assert.equal(fixture.closed, true);
});
test('routing reader rejects unsafe storage, oversized or malformed evidence without credential reads', { skip: process.platform !== 'linux' }, async () => {
  for (const change of [{ mode: 0o666 }, { nlink: 2 }, { kind: 'symlink' }, { uid: process.getuid() + 1 },
    { ancestorMode: 0o777 }, { content: 'x'.repeat(8193) }, { content: '{}' }, { content: 'invalid' }]) {
    const fixture = await injectedReader(change);
    await assert.rejects(fixture.read(), { code: 'ROUTING_UNAVAILABLE' });
  }
});
