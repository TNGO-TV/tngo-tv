import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';

test('Worker runtime authenticates one metadata request and refuses redirects without forwarding credentials', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tngo-guard-runtime-'));
  const identity = { account: 'a'.repeat(32), sha: 'b'.repeat(40), buildId: 'c'.repeat(64), phase: 'bootstrap', databaseId: 'fixture-db', origin: 'https://tngo-tv-test.fixture.workers.dev' };
  const token = 'local_fixture_only_no_real_credential';
  const metadata = { success: true, result: { bindings: [
    { name: 'DB', type: 'd1', id: 'fixture-db' },
    { name: 'BUCKET', type: 'r2_bucket', bucket_name: 'tngo-tv-test' },
  ] } };
  let mode = 'valid', requests = 0, redirectRequests = 0;
  const seen = [];
  const server = createServer((request, response) => {
    requests++;
    seen.push({ method: request.method, authorization: request.headers.authorization });
    if (request.url === '/redirect-target') { redirectRequests++; response.end('must not be requested'); return; }
    if (mode === 'redirect') {
      response.writeHead(302, { location: `http://127.0.0.1:${server.address().port}/redirect-target` }); response.end(); return;
    }
    if (mode === 'denied') { response.writeHead(403); response.end('fixture denial'); return; }
    response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(metadata));
  });
  let runtime;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const guard = (await readFile(new URL('../lib/domain/test-runtime-guard.mjs', import.meta.url), 'utf8'))
      .replace('"./test-mode-attestation.mjs"', '"./mode.mjs"');
    const modes = await readFile(new URL('../lib/domain/test-mode-attestation.mjs', import.meta.url), 'utf8');
    runtime = new Miniflare({
      // The lockfile's workerd supports this date. Keep deployment's actual
      // compatibility date untouched; this tests the real fetch implementation.
      compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], cf: false,
      modulesRoot: directory,
      modules: [
        { type: 'ESModule', path: join(directory, 'index.mjs'), contents: `import {createTestRuntimeGuard} from './guard.mjs'; export default createTestRuntimeGuard({identity:${JSON.stringify(identity)},loadApp:()=>{throw Error('Application must stay unloaded')},fetchImpl:(_url,options)=>fetch('http://127.0.0.1:${port}/fixture-settings',options)});` },
        { type: 'ESModule', path: join(directory, 'guard.mjs'), contents: guard },
        { type: 'ESModule', path: join(directory, 'mode.mjs'), contents: modes },
      ],
      bindings: { TNGO_ENVIRONMENT: 'test', TNGO_CLERK_ENABLED: 'false', STRIPE_TEST_CHECKOUT_ENABLED: 'false' },
    });
    const endpoint = identity.origin + '/_tngo/test-mode-attestation';
    const headers = { authorization: `Bearer ${token}`, 'x-tngo-attestation-nonce': 'd'.repeat(64) };
    const valid = await runtime.dispatchFetch(endpoint, { headers });
    assert.equal(valid.status, 200);
    const receipt = await valid.json();
    assert.equal(receipt.safe, true); assert.equal(receipt.sha, identity.sha); assert.equal(receipt.nonce, 'd'.repeat(64));
    assert.equal(requests, 1);
    for (mode of ['redirect', 'denied']) {
      const before = requests;
      const rejected = await runtime.dispatchFetch(endpoint, { headers });
      assert.equal(rejected.status, 403);
      assert.equal(rejected.headers.get('x-tngo-attestation-failure'), 'control_plane_rejected');
      assert.equal(await rejected.text(), '');
      assert.equal(requests, before + 1);
    }
    assert.equal(redirectRequests, 0);
    assert.deepEqual(seen, Array.from({ length: 3 }, () => ({ method: 'GET', authorization: `Bearer ${token}` })));
    const before = requests;
    assert.equal((await runtime.dispatchFetch(endpoint)).status, 403);
    assert.equal(requests, before);
    assert.equal((await runtime.dispatchFetch(identity.origin + '/')).status, 503);
  } finally {
    if (runtime) await runtime.dispose();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
