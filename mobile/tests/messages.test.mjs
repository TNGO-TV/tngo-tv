import test from "node:test";
import assert from "node:assert/strict";
import { parseMessageInbox, parseMessageHistory, parseMessageSent } from "../src/messages-data.ts";
import { socialPathAllowed } from "../src/social-data.ts";
import { createTransport } from "../src/transport.ts";
import { invitationWebURL } from "../src/invite-url.ts";

const peer = { id: "peer", name: "Title", type: "viewer" };
const message = {
  id: "message",
  sequence: 1,
  senderId: "peer",
  body: "Message",
  createdAt: "2026-11-09T00:00:00Z",
  sharedFlare: true,
  flare: null,
};
test("native message paths allow only scoped reads and explicit send/read/mute mutations", () => {
  for (const path of [
    "/api/social/messages",
    "/api/social/messages/peer",
    "/api/social/messages/peer?before=12",
  ])
    assert.equal(socialPathAllowed(path, false, "GET"), true);
  for (const path of [
    "/api/social/messages/peer",
    "/api/social/messages/peer/read",
    "/api/social/messages/peer/mute",
  ])
    assert.equal(socialPathAllowed(path, true, "POST"), true);
  for (const path of [
    "/api/social/messages?accountUserId=another",
    "/api/social/messages/peer?before=-1",
    "/api/social/messages/peer?before=1&before=2",
    "/api/social/messages/peer/delete",
    "/api/social/messages/peer/../moderation",
  ])
    assert.equal(socialPathAllowed(path, false, "GET"), false);
  assert.equal(socialPathAllowed("/api/social/messages", true, "POST"), false);
  assert.equal(socialPathAllowed("/api/social/messages/peer/read", true, "PUT"), false);
});
test("message projections validate identities, counts, ordering and missing shared content", () => {
  const inbox = parseMessageInbox({
    contacts: [peer],
    conversations: [
      { ...peer, id: "conversation", profile_id: "peer", preview: "Message", unread: 1 },
    ],
    unread: 1,
  });
  assert.equal(inbox.unread, 1);
  assert.equal(inbox.contacts[0].id, "peer");
  assert.equal(parseMessageSent({ message }).flare, null);
  const history = { profile: peer, items: [message], next: null, muted: false };
  assert.equal(parseMessageHistory(history).items[0].sharedFlare, true);
  for (const bad of [
    { ...history, items: [message, message] },
    { ...history, items: [{ ...message, sequence: 2 }, message] },
    { ...history, items: [{ ...message, createdAt: "invalid" }] },
    { ...history, muted: "false" },
  ])
    assert.throws(() => parseMessageHistory(bad));
  assert.throws(() => parseMessageInbox({ contacts: [peer, peer], conversations: [], unread: 0 }));
});
test("native sends require a session, omit browser identity, and never automatically replay a failed message", async () => {
  let calls = 0;
  const input = { id: crypto.randomUUID(), body: "Message", flareId: null };
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-token",
    async (url, options) => {
      calls++;
      assert.equal(url.pathname, "/api/social/messages/peer");
      assert.equal(options.credentials, "omit");
      assert.equal(options.headers.Origin, undefined);
      assert.equal(options.headers.Authorization, "Bearer local-token");
      assert.deepEqual(JSON.parse(options.body), input);
      throw new TypeError("connection lost");
    },
  );
  await assert.rejects(
    api.request("/api/social/messages/peer", parseMessageSent, {
      body: input,
      idempotencyKey: input.id,
    }),
  );
  assert.equal(calls, 1);
  api.clear();
});
test("the final app scheme opens only canonical fragment-bound invitation links", () => {
  const token = "a".repeat(43);
  assert.equal(
    invitationWebURL("tngo://invite#invite=" + token),
    "https://tngo.tv/invite#invite=" + token,
  );
  assert.equal(invitationWebURL("tngo://invite?role=owner#invite=" + token), null);
});

import * as e2ee from "../src/e2ee-crypto.ts";
import { openAccountE2eeData, clearAccountE2eeData } from "../src/e2ee-storage.ts";
import { createE2eeTransport } from "../src/messages-data.ts";
function storageDriver() {
  const secrets = new Map(),
    files = new Map();
  return {
    secrets,
    files,
    entropy: e2ee.randomBytes,
    async readSecret(k) {
      return secrets.get(k) ?? null;
    },
    async writeSecret(k, v) {
      secrets.set(k, v);
    },
    async deleteSecret(k) {
      secrets.delete(k);
    },
    async readFile(a, n) {
      return files.get(a + "/" + n) ?? null;
    },
    async writeFile(a, n, v) {
      files.set(a + "/" + n, v);
    },
    async removeFiles(a) {
      for (const k of files.keys()) if (k.startsWith(a + "/")) files.delete(k);
    },
  };
}
test("account-scoped private material stays in SecureStore driver and history files are encrypted; expiry and wipe isolate accounts", async () => {
  const driver = storageDriver(),
    a = await openAccountE2eeData("test:alice", driver),
    b = await openAccountE2eeData("test:bob", driver);
  await a.update(
    (s) => ({
      ...s,
      history: [
        {
          id: "m",
          conversationId: "g",
          body: "synthetic private history",
          createdAt: 100,
          expiresAt: 200,
        },
      ],
    }),
    100,
  );
  assert.ok([...driver.files.values()].every((v) => !v.includes("synthetic private history")));
  const alice = await a.device();
  assert.ok([...driver.files.values()].every((v) => !v.includes(alice.signing)));
  assert.equal((await a.read(199)).history.length, 1);
  assert.equal((await a.read(200)).history.length, 0);
  await a.update((s) => ({ ...s, encryptedConversations: ["g"] }));
  await assert.rejects(
    a.update((s) => ({ ...s, encryptedConversations: [] })),
    /DOWNGRADE/,
  );
  await clearAccountE2eeData("test:alice", driver);
  await clearAccountE2eeData("test:alice", driver);
  await assert.rejects(
    a.update((s) => s),
    /CLEARED/,
  );
  assert.equal((await b.device()).bundle.accountId, "test:bob");
  assert.equal(driver.secrets.size, 1);
});
test("reinstall and lost-key mismatches require explicit review; corrupt history never falls back to plaintext", async () => {
  const driver = storageDriver(),
    store = await openAccountE2eeData("test:reinstall", driver);
  const marker = [...driver.files.keys()].find((k) => k.endsWith("/installation"));
  driver.files.delete(marker);
  await assert.rejects(openAccountE2eeData("test:reinstall", driver), /REINSTALL_REVIEW/);
  const file = [...driver.files.keys()].find((k) => k.endsWith("/history"));
  driver.files.set(file, '{"body":"plaintext"}');
  await assert.rejects(store.read());
  await clearAccountE2eeData("test:reinstall", driver);
  const fresh = await openAccountE2eeData("test:reinstall", driver);
  assert.ok(await fresh.device());
});
test("separate E2EE bearer transport uses one exact route, rejects redirects, does not replay writes, discards account changes", async () => {
  let count = 0;
  const client = createE2eeTransport(
    async () => "synthetic-token",
    async (url, options) => {
      count++;
      assert.equal(url, "https://tngo.tv/api/social/e2ee");
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.headers.Origin, undefined);
      throw new Error("network");
    },
  );
  await assert.rejects(client.request({ action: "pull" }));
  assert.equal(count, 1);
  let release;
  const pendingToken = new Promise((r) => (release = r)),
    other = createE2eeTransport(
      () => pendingToken,
      async () => {
        throw new Error("must not send");
      },
    );
  const request = other.request();
  other.clear();
  release("synthetic");
  await assert.rejects(request);
});
test("fresh signed keys and pairwise crypto work through the mobile entry module", () => {
  const a = e2ee.createDevice("mobile:a", "a"),
    b = e2ee.createDevice("mobile:b", "b");
  const h = {
    version: 1,
    kind: "pairwise",
    conversationId: "g",
    senderDeviceId: "a",
    recipientDeviceId: "b",
    messageId: "m",
    epoch: 1,
    counter: 0,
    membership: e2ee.membershipDigest([
      { deviceId: "a", fingerprint: e2ee.fingerprint(a.bundle) },
      { deviceId: "b", fingerprint: e2ee.fingerprint(b.bundle) },
    ]),
    expiresAt: Date.now() + 50000,
  };
  const envelope = e2ee.encryptPairwise(
    a,
    b.bundle,
    e2ee.fingerprint(b.bundle),
    h,
    "synthetic mobile message",
  );
  assert.equal(
    e2ee.decryptPairwise(b, a.bundle, e2ee.fingerprint(a.bundle), envelope),
    "synthetic mobile message",
  );
  assert.throws(() => e2ee.decryptPairwise(a, a.bundle, e2ee.fingerprint(a.bundle), envelope));
  assert.throws(() =>
    e2ee.decryptPairwise(
      { ...b, prekey: a.prekey },
      a.bundle,
      e2ee.fingerprint(a.bundle),
      envelope,
    ),
  );
  const changed = { ...envelope, header: { ...h, conversationId: "different" } };
  assert.throws(() => e2ee.decryptPairwise(b, a.bundle, e2ee.fingerprint(a.bundle), changed));
});
