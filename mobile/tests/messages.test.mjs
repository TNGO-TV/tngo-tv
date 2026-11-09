import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMessageInbox, parseMessageHistory, parseMessageSent } from '../src/messages-data.ts';
import { socialPathAllowed } from '../src/social-data.ts';
import { createTransport } from '../src/transport.ts';
import { invitationWebURL } from '../src/invite-url.ts';

const peer = { id: 'peer', name: 'Title', type: 'viewer' };
const message = { id: 'message', sequence: 1, senderId: 'peer', body: 'Message', createdAt: '2026-11-09T00:00:00Z', sharedFlare: true, flare: null };
test('native message paths allow only scoped reads and explicit send/read/mute mutations', () => {
  for (const path of ['/api/social/messages', '/api/social/messages/peer', '/api/social/messages/peer?before=12']) assert.equal(socialPathAllowed(path, false, 'GET'), true);
  for (const path of ['/api/social/messages/peer', '/api/social/messages/peer/read', '/api/social/messages/peer/mute']) assert.equal(socialPathAllowed(path, true, 'POST'), true);
  for (const path of ['/api/social/messages?accountUserId=another', '/api/social/messages/peer?before=-1', '/api/social/messages/peer?before=1&before=2', '/api/social/messages/peer/delete', '/api/social/messages/peer/../moderation']) assert.equal(socialPathAllowed(path, false, 'GET'), false);
  assert.equal(socialPathAllowed('/api/social/messages', true, 'POST'), false);
  assert.equal(socialPathAllowed('/api/social/messages/peer/read', true, 'PUT'), false);
});
test('message projections validate identities, counts, ordering and missing shared content', () => {
  const inbox = parseMessageInbox({ contacts: [peer], conversations: [{ ...peer, id: 'conversation', profile_id: 'peer', preview: 'Message', unread: 1 }], unread: 1 });
  assert.equal(inbox.unread, 1);assert.equal(inbox.contacts[0].id, 'peer');
  assert.equal(parseMessageSent({ message }).flare, null);
  const history = { profile: peer, items: [message], next: null, muted: false };
  assert.equal(parseMessageHistory(history).items[0].sharedFlare, true);
  for (const bad of [{ ...history, items: [message, message] }, { ...history, items: [{ ...message, sequence: 2 }, message] }, { ...history, items: [{ ...message, createdAt: 'invalid' }] }, { ...history, muted: 'false' }]) assert.throws(() => parseMessageHistory(bad));
  assert.throws(() => parseMessageInbox({ contacts: [peer, peer], conversations: [], unread: 0 }));
});
test('native sends require a session, omit browser identity, and never automatically replay a failed message', async () => {
  let calls = 0;
  const input = { id: crypto.randomUUID(), body: 'Message', flareId: null };
  const api = createTransport('https://tngo.tv', async () => 'local-token', async (url, options) => {
    calls++;assert.equal(url.pathname, '/api/social/messages/peer');assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Origin, undefined);assert.equal(options.headers.Authorization, 'Bearer local-token');
    assert.deepEqual(JSON.parse(options.body), input);throw new TypeError('connection lost');
  });
  await assert.rejects(api.request('/api/social/messages/peer', parseMessageSent, { body: input, idempotencyKey: input.id }));
  assert.equal(calls, 1);api.clear();
});
test('the final app scheme opens only canonical fragment-bound invitation links', () => {
  const token = 'a'.repeat(43);
  assert.equal(invitationWebURL('tngo://invite#invite=' + token), 'https://tngo.tv/invite#invite=' + token);
  assert.equal(invitationWebURL('tngo://invite?role=owner#invite=' + token), null);
});
