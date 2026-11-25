import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransport } from '../src/transport.ts';
import { parseStoryUpload } from '../src/story-data.ts';
import { socialPathAllowed } from '../src/social-data.ts';
test('native Story routes permit authenticated create/status/publish without opening unrelated mutations', () => {
  for (const path of ['/api/social/stories', '/api/social/stories/story/status', '/api/social/stories/story/publish']) assert.equal(socialPathAllowed(path, true, 'POST'), true);
  for (const path of ['/api/social/stories/story/delete', '/api/social/stories?profile=another', '/api/social/stories/story/publish?visibility=public']) assert.equal(socialPathAllowed(path, true, 'POST'), false);
  assert.equal(socialPathAllowed('/api/social/stories/story/publish', true, 'PUT'), false);
});
test('native Story upload sends private MP4 bytes once with a stable retry key and no browser identity', async () => {
  let calls = 0;
  const bytes = new Uint8Array([0, 0, 0, 12, 102, 116, 121, 112, 105, 115, 111, 109]);
  const api = createTransport('https://tngo.tv', async () => 'local-token', async (url, options) => {
    calls++;assert.equal(url.pathname, '/api/social/stories');assert.equal(options.headers['Content-Type'], 'video/mp4');
    assert.equal(options.headers['Idempotency-Key'], 'story-request-1234');assert.equal(options.headers.Origin, undefined);
    assert.equal(options.credentials, 'omit');assert.deepEqual(new Uint8Array(options.body), bytes);
    return Response.json({ id: 'story', status: 'processing' });
  });
  assert.equal((await api.request('/api/social/stories', parseStoryUpload, { body: bytes, idempotencyKey: 'story-request-1234' })).status, 'processing');assert.equal(calls, 1);
});
test('binary Story writes stay bounded and require a session; arbitrary binary endpoints stay closed', async () => {
  let calls = 0;
  const api = createTransport('https://tngo.tv', async () => null, async () => { calls++;throw Error('Unexpected transport'); });
  for (const [path, bytes, auth] of [['/api/social/stories', new Uint8Array(20 * 1024 * 1024 + 1)], ['/api/social/stories', new Uint8Array(4), 'optional'], ['/api/social/messages/peer', new Uint8Array(4)], ['/api/social/stories', new Uint8Array(0)]]) await assert.rejects(api.request(path, parseStoryUpload, { body: bytes, auth, idempotencyKey: 'story-request-1234' }));
  await assert.rejects(api.request('/api/social/stories', parseStoryUpload, { body: new Uint8Array(4), idempotencyKey: 'story-request-1234' }), e => e.code === 'AUTH_REQUIRED');assert.equal(calls, 0);
});
test('Story processing state accepts only scoped IDs and explicit server states', () => {
  assert.equal(parseStoryUpload({ id: 'story', status: 'draft' }).status, 'draft');
  for (const value of [{ id: '../peer', status: 'draft' }, { id: 'story', status: 'ready' }, { id: 'story', status: 'error', error: 'https://private.invalid' }]) assert.throws(() => parseStoryUpload(value));
});
