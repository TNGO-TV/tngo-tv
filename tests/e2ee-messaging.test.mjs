import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as crypto from "../mobile/src/e2ee-crypto.ts";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";

const devices = () =>
  ["a", "b", "c"].map((id) => crypto.createDevice("account-" + id, "device-" + id));
const members = (d) =>
  d.map((v) => ({ deviceId: v.bundle.deviceId, fingerprint: crypto.fingerprint(v.bundle) }));
const header = (d, recipient, kind = "pairwise", epoch = 1, counter = 0) => ({
  version: 1,
  kind,
  conversationId: "group",
  senderDeviceId: d[0].bundle.deviceId,
  recipientDeviceId: recipient.bundle.deviceId,
  messageId: globalThis.crypto.randomUUID(),
  epoch,
  counter,
  membership: crypto.membershipDigest(members(d)),
  expiresAt: Date.now() + 50000,
});

test("Noble pairwise round trip binds identities, AAD, nonce, message id and verified pins; tamper and wrong key fail", () => {
  const d = devices(),
    h = header(d, d[1]),
    pin = crypto.fingerprint(d[1].bundle),
    senderPin = crypto.fingerprint(d[0].bundle);
  const e = crypto.encryptPairwise(d[0], d[1].bundle, pin, h, "synthetic private text");
  assert.equal(crypto.decryptPairwise(d[1], d[0].bundle, senderPin, e), "synthetic private text");
  const other = crypto.encryptPairwise(d[0], d[1].bundle, pin, h, "synthetic private text");
  assert.notEqual(e.nonce_b64, other.nonce_b64);
  for (const tamper of [
    (x) => (x.header.messageId = "other"),
    (x) => (x.header.conversationId = "other"),
    (x) =>
      (x.ciphertext_b64 = (x.ciphertext_b64[0] === "A" ? "B" : "A") + x.ciphertext_b64.slice(1)),
    (x) => (x.header.recipientDeviceId = "device-c"),
  ]) {
    const bad = structuredClone(e);
    tamper(bad);
    assert.throws(() => crypto.decryptPairwise(d[1], d[0].bundle, senderPin, bad));
  }
  assert.throws(() => crypto.decryptPairwise(d[2], d[0].bundle, senderPin, e));
  assert.throws(() =>
    crypto.decryptPairwise({ ...d[1], prekey: d[2].prekey }, d[0].bundle, senderPin, e),
  );
  assert.throws(() => crypto.encryptPairwise(d[0], d[1].bundle, "0".repeat(64), h, "synthetic"));
  assert.throws(() => crypto.pinDevice(d[1].bundle, pin, "0".repeat(64)));
  const badBundle = structuredClone(d[1].bundle);
  badBundle.prekey = d[2].bundle.prekey;
  assert.throws(() => crypto.verifyBundle(badBundle));
});

test("Sender Keys fanout is signed per sender; removing a member automatically replaces the chain at the new epoch", () => {
  const d = devices(),
    state = crypto.rotateSenderKey(undefined, "group", d[0].bundle.deviceId, 1, members(d));
  for (const recipient of d.slice(1)) {
    const packageEnvelope = crypto.encryptPairwise(
      d[0],
      recipient.bundle,
      crypto.fingerprint(recipient.bundle),
      header(d, recipient),
      JSON.stringify(state),
    );
    const received = JSON.parse(
      crypto.decryptPairwise(
        recipient,
        d[0].bundle,
        crypto.fingerprint(d[0].bundle),
        packageEnvelope,
      ),
    );
    const h = header(d, recipient, "sender-key");
    const message = crypto.encryptSenderKey(state, d[0], h, "before removal");
    assert.equal(
      crypto.decryptSenderKey(
        received,
        recipient.bundle.deviceId,
        d[0].bundle,
        crypto.fingerprint(d[0].bundle),
        message.envelope,
      ).plaintext,
      "before removal",
    );
  }
  const remaining = d.slice(0, 2),
    rotated = crypto.rotateSenderKey(state, "group", d[0].bundle.deviceId, 2, members(remaining));
  assert.notEqual(rotated.chainKey, state.chainKey);
  assert.notEqual(rotated.keyId, state.keyId);
  assert.throws(() =>
    crypto.rotateSenderKey(state, "group", d[0].bundle.deviceId, 1, members(remaining)),
  );
  const message = crypto.encryptSenderKey(
    rotated,
    d[0],
    header(remaining, d[1], "sender-key", 2),
    "after removal",
  );
  assert.equal(
    crypto.decryptSenderKey(
      rotated,
      d[1].bundle.deviceId,
      d[0].bundle,
      crypto.fingerprint(d[0].bundle),
      message.envelope,
    ).plaintext,
    "after removal",
  );
  assert.throws(() =>
    crypto.decryptSenderKey(
      state,
      d[2].bundle.deviceId,
      d[0].bundle,
      crypto.fingerprint(d[0].bundle),
      message.envelope,
    ),
  );
  assert.throws(() =>
    crypto.encryptSenderKey(
      rotated,
      d[1],
      { ...message.envelope.header, senderDeviceId: d[1].bundle.deviceId },
      "forged",
    ),
  );
});

async function fixture(t) {
  const f = await d1Fixture(t);
  for (const id of ["a", "b", "c"])
    f.raw
      .prepare(
        "INSERT INTO social_profiles(id,account_user_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
      )
      .run(id, "account-" + id, id, "2026-12-01", "2026-12-01");
  f.raw.exec(
    "INSERT INTO social_follows VALUES('a','b','2026-12-01'),('b','a','2026-12-01'),('a','c','2026-12-01'),('c','a','2026-12-01')",
  );
  const domain = await loadD1Module("lib/domain/social.ts");
  const service = await loadD1Module("lib/server/social-messages.ts", {
    ...f.deps,
    ...domain,
    ...crypto,
    socialLimit: async () => {},
  });
  const relay = new service.VolatileRelayEnvelopeStore();
  const namespace = {
    getByName() {
      return {
        async fetch(request) {
          const p = await request.json();
          if (p.action === "put")
            return Response.json({ status: relay.put(p.recipient, p.envelope) });
          if (p.action === "receive")
            return Response.json({ envelopes: relay.receive(p.recipient) });
          relay.acknowledge(p.recipient, p.messageId);
          return Response.json({ ok: true });
        },
      };
    },
  };
  const d = devices();
  for (const item of d)
    await service.handleE2eeCommand(
      item.bundle.accountId,
      item.bundle.accountId.slice(-1),
      { action: "register", bundle: item.bundle },
      namespace,
    );
  const command = (who, action, payload = {}) =>
    service.handleE2eeCommand(
      d[who].bundle.accountId,
      d[who].bundle.accountId.slice(-1),
      crypto.signDeviceCommand(d[who], action, payload, globalThis.crypto.randomUUID()),
      namespace,
    );
  return { ...f, service, relay, namespace, d, command };
}
test("real additive migration is idempotent and metadata-only; membership/device removal advances epoch; legacy tables survive", async (t) => {
  const f = await fixture(t);
  f.raw.exec(
    readFileSync(
      new URL("../drizzle/0244_e2ee_zero_access_messaging.sql", import.meta.url),
      "utf8",
    ),
  );
  const { group } = await f.command(0, "create", {
    id: "group",
    name: "Private squad",
    kind: "squad",
    members: ["b", "c"],
    eventId: null,
  });
  const next = await f.command(0, "remove", { groupId: "group", profileId: "c" });
  assert.ok(next.group.epoch > group.epoch);
  await assert.rejects(f.command(2, "metadata", { groupId: "group" }), (e) => e.status === 403);
  await assert.rejects(
    f.command(1, "remove", { groupId: "group", profileId: "a" }),
    (e) => e.status === 403,
  );
  for (const table of ["e2ee_devices", "e2ee_groups", "e2ee_group_members"])
    for (const c of f.raw.prepare("PRAGMA table_info(" + table + ")").all())
      assert.doesNotMatch(c.name, /ciphertext|plaintext|body|chain_key|private_key/);
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM sqlite_master WHERE name='relay_envelopes'").get().n,
    0,
  );
  assert.ok(f.raw.prepare("SELECT 1 FROM sqlite_master WHERE name='social_messages'").get());
  assert.throws(() => f.raw.prepare("UPDATE e2ee_groups SET mode='legacy' WHERE id='group'").run());
  const before = next.group.epoch;
  await f.command(1, "revoke", { deviceId: f.d[1].bundle.deviceId });
  assert.ok(f.raw.prepare("SELECT epoch FROM e2ee_groups WHERE id='group'").get().epoch > before);
});

test("recipient-authenticated API ACK deletes live envelopes, is idempotent, and another account/device cannot ACK or read them", async (t) => {
  const f = await fixture(t);
  const { group } = await f.command(0, "create", {
    id: "group",
    name: "DM",
    kind: "dm",
    members: ["b"],
    eventId: null,
  });
  const h = {
    ...header(f.d.slice(0, 2), f.d[1]),
    epoch: group.epoch,
    membership: group.membership,
  };
  const e = crypto.encryptPairwise(
    f.d[0],
    f.d[1].bundle,
    crypto.fingerprint(f.d[1].bundle),
    h,
    "synthetic",
  );
  await f.command(0, "push", { envelope: e });
  assert.equal((await f.command(1, "pull")).envelopes.length, 1);
  await f.command(2, "ack", { messageId: h.messageId });
  assert.equal((await f.command(1, "pull")).envelopes.length, 1);
  const signed = crypto.signDeviceCommand(
    f.d[1],
    "ack",
    { messageId: h.messageId },
    globalThis.crypto.randomUUID(),
  );
  await assert.rejects(
    f.service.handleE2eeCommand("account-c", "c", signed, f.namespace),
    (e) => e.status === 403,
  );
  await f.command(1, "ack", { messageId: h.messageId });
  await f.command(1, "ack", { messageId: h.messageId });
  assert.equal((await f.command(1, "pull")).envelopes.length, 0);
  assert.equal((await f.command(0, "push", { envelope: e })).status, "acknowledged");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_messages").get().n, 0);
});

test("relay enforces 14-day bounded TTL, immutable retries, and scoped ACK", async () => {
  const service = await loadD1Module("lib/server/social-messages.ts");
  assert.equal(crypto.E2EE_RELAY_TTL_MS, 14 * 24 * 60 * 60 * 1000);
  let now = Date.now();
  const relay = new service.VolatileRelayEnvelopeStore(() => now),
    d = devices(),
    recipient = { accountId: "account-b", deviceId: "device-b" };
  const sevenDayHeader = { ...header(d, d[1]), expiresAt: now + 7 * 24 * 60 * 60 * 1000 };
  const e = crypto.encryptPairwise(
    d[0],
    d[1].bundle,
    crypto.fingerprint(d[1].bundle),
    sevenDayHeader,
    "synthetic",
  );
  assert.equal(relay.put(recipient, e), "queued");
  assert.equal(relay.put(recipient, e), "queued");
  assert.throws(() => relay.put(recipient, { ...e, signature: "f".repeat(128) }));
  assert.throws(() => relay.put(recipient, { ...e, body: "plaintext" }));
  const tooLong = crypto.encryptPairwise(
    d[0],
    d[1].bundle,
    crypto.fingerprint(d[1].bundle),
    { ...header(d, d[1]), expiresAt: now + crypto.E2EE_RELAY_TTL_MS + 60_000 },
    "synthetic",
  );
  assert.throws(() => relay.put(recipient, tooLong));
  relay.acknowledge({ accountId: "account-c", deviceId: "device-b" }, e.header.messageId);
  assert.equal(relay.receive(recipient).length, 1);
  now = e.header.expiresAt;
  relay.expire();
  assert.equal(relay.receive(recipient).length, 0);
  assert.throws(() => relay.put(recipient, e));
  assert.equal(new service.VolatileRelayEnvelopeStore().receive(recipient).length, 0);
});

test("workerd Durable Object survives restart for offline delivery and hard-deletes ciphertext immediately on ACK", async (t) => {
  const { mkdtemp, readdir, rm } = await import("node:fs/promises"),
    { tmpdir } = await import("node:os"),
    { join } = await import("node:path");
  const persistence = await mkdtemp(join(tmpdir(), "tngo-e2ee-relay-"));
  const source = readFileSync(new URL("../lib/server/social-messages.ts", import.meta.url), "utf8");
  const relaySource = source.slice(
    source.indexOf("export type RelayEnvelope ="),
    source.indexOf("export type E2eeRelayNamespace"),
  );
  const compiled = ts.transpileModule("class SocialError extends Error {}\n" + relaySource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const config = {
    name: "relay-test",
    manifest: scriptManifest(
      compiled +
        `\nexport default {fetch(request,env){return env.RELAY.getByName('recipient').fetch(request)}};`,
    ),
    exports: { EphemeralMessageRelay: { type: "durable-object", storage: "sqlite" } },
    env: {
      RELAY: { type: "durable-object", worker: "relay-test", exportName: "EphemeralMessageRelay" },
    },
  };
  let worker = createWorker(config, { resourcePersistencePath: persistence });
  t.after(async () => {
    await worker.dispose();
    await rm(persistence, { recursive: true, force: true });
  });
  const d = devices(),
    recipient = { accountId: "account-b", deviceId: "device-b" },
    offlineHeader = { ...header(d, d[1]), expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 },
    e = crypto.encryptPairwise(
      d[0],
      d[1].bundle,
      crypto.fingerprint(d[1].bundle),
      offlineHeader,
      "synthetic-offline-message",
    );
  const call = async (action, extra = {}, who = recipient) => {
    const r = await worker.dispatchFetch("https://local.invalid/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, recipient: who, ...extra }),
    });
    return r;
  };
  const put1 = await call("put", { envelope: e });
  assert.equal(put1.status, 200);
  const putBody = await put1.json();
  assert.equal(putBody.status, "queued");
  assert.equal(putBody.offlineDelivery, true);
  assert.equal(putBody.ttlSeconds, 14 * 24 * 60 * 60);

  // Simulate recipient offline across full workerd isolate eviction / restart.
  await worker.dispose();
  worker = createWorker(config, { resourcePersistencePath: persistence });

  // Recipient lock persists across restart — a different account/device gets 403.
  const wrongUser = await call("receive", {}, { accountId: "account-c", deviceId: "device-b" });
  assert.equal(wrongUser.status, 403);

  // Offline recipient reconnects and receives the queued encrypted envelope intact.
  const recv1 = await call("receive");
  assert.equal(recv1.status, 200);
  const recvBody = await recv1.json();
  assert.equal(recvBody.envelopes.length, 1);
  assert.equal(recvBody.envelopes[0].header.messageId, e.header.messageId);
  assert.equal(recvBody.envelopes[0].ciphertext_b64, e.ciphertext_b64);

  // Recipient ACKs delivery -> ciphertext is immediately hard-deleted from DO storage.
  const ackRes = await call("ack", { messageId: e.header.messageId });
  assert.equal(ackRes.status, 200);
  assert.equal((await (await call("receive")).json()).envelopes.length, 0);
  assert.equal((await (await call("put", { envelope: e })).json()).status, "acknowledged");

  // Restart workerd again and inspect DO SQLite KV to confirm ZERO env:* ciphertext keys remain.
  await worker.dispose();
  const { DatabaseSync } = await import("node:sqlite");
  for (const file of await readdir(persistence, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith(".sqlite")) continue;
    const db = new DatabaseSync(join(file.parentPath, file.name), { readOnly: true });
    try {
      const hasKv = db
        .prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name='_cf_KV'")
        .get().n;
      if (hasKv) {
        const remainingEnvelopes = db
          .prepare("SELECT count(*) AS n FROM \"_cf_KV\" WHERE key LIKE 'env:%'")
          .get().n;
        assert.equal(remainingEnvelopes, 0, "ciphertext must be hard-deleted from DO KV on ACK");
      }
    } finally {
      db.close();
    }
  }
  worker = createWorker(config, { resourcePersistencePath: persistence });
  assert.equal((await (await call("receive")).json()).envelopes.length, 0);
  assert.equal((await (await call("put", { envelope: e })).json()).status, "acknowledged");
});

test("EphemeralMessageRelay alarm() purges expired ciphertext and serializes concurrent ACK vs retry", async () => {
  const service = await loadD1Module("lib/server/social-messages.ts");
  const kv = new Map();
  let scheduledAlarm = null;
  const storage = {
    async get(key) {
      return kv.get(key);
    },
    async put(key, value) {
      kv.set(key, structuredClone(value));
    },
    async delete(key) {
      if (Array.isArray(key)) {
        let n = 0;
        for (const k of key) if (kv.delete(k)) n++;
        return n;
      }
      return kv.delete(key);
    },
    async list({ prefix = "" } = {}) {
      const out = new Map();
      for (const [k, v] of kv) if (k.startsWith(prefix)) out.set(k, structuredClone(v));
      return out;
    },
    async getAlarm() {
      return scheduledAlarm;
    },
    async setAlarm(at) {
      scheduledAlarm = typeof at === "number" ? at : at.getTime();
    },
    async deleteAlarm() {
      scheduledAlarm = null;
    },
  };
  const relay = new service.EphemeralMessageRelay({ storage });
  const d = devices();
  const recipient = { accountId: "account-b", deviceId: "device-b" };
  const post = (body) =>
    relay.fetch(
      new Request("https://local.invalid/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  // 1. Put short-lived envelope, confirm alarm scheduled, let it expire, run alarm(), confirm purged + alarm cleared.
  const shortEnv = crypto.encryptPairwise(
    d[0],
    d[1].bundle,
    crypto.fingerprint(d[1].bundle),
    { ...header(d, d[1]), messageId: "msg-alarm-expire", expiresAt: Date.now() + 25 },
    "expiring-offline",
  );
  assert.equal((await post({ action: "put", recipient, envelope: shortEnv })).status, 200);
  assert.equal(scheduledAlarm, shortEnv.header.expiresAt);
  await new Promise((r) => setTimeout(r, 40));
  await relay.alarm();
  assert.equal(kv.has("env:msg-alarm-expire"), false);
  assert.equal(scheduledAlarm, null);

  // 2. Concurrent ACK + duplicate PUT retry on the same messageId must serialize cleanly and never resurrect ciphertext.
  const liveEnv = crypto.encryptPairwise(
    d[0],
    d[1].bundle,
    crypto.fingerprint(d[1].bundle),
    { ...header(d, d[1]), messageId: "msg-concurrent", expiresAt: Date.now() + 3600_000 },
    "concurrent-test",
  );
  assert.equal((await post({ action: "put", recipient, envelope: liveEnv })).status, 200);
  const [ackRes, retryRes] = await Promise.all([
    post({ action: "ack", recipient, messageId: "msg-concurrent" }),
    post({ action: "put", recipient, envelope: liveEnv }),
  ]);
  assert.equal(ackRes.status, 200);
  assert.equal(retryRes.status, 200);
  assert.equal((await retryRes.json()).status, "acknowledged");
  assert.equal(kv.has("env:msg-concurrent"), false);
});

test("complete client sessions verify pins, distribute keys, fan out, ACK after local commit, and rotate after removal", async (t) => {
  const f = await fixture(t);
  const { group } = await f.command(0, "create", {
    id: "group",
    name: "Squad",
    kind: "squad",
    members: ["b", "c"],
    eventId: null,
  });
  const stores = f.d.map(() => {
    let state = {
      version: 1,
      history: [],
      pins: {},
      encryptedConversations: [],
      protocolState: {},
    };
    return {
      async read() {
        return structuredClone(state);
      },
      async update(fn) {
        const candidate = fn(structuredClone(state));
        state = structuredClone(candidate);
        return structuredClone(state);
      },
    };
  });
  const sessions = f.d.map((device, i) =>
    crypto.createE2eeSession(device, stores[i], (input) =>
      f.service.handleE2eeCommand(
        device.bundle.accountId,
        device.bundle.accountId.slice(-1),
        input,
        f.namespace,
      ),
    ),
  );
  await assert.rejects(
    sessions[0].send(group.id, "before verification", false),
    /VERIFICATION_REQUIRED/,
  );
  for (let i = 0; i < sessions.length; i++)
    for (const device of f.d)
      await sessions[i].pin(device.bundle, crypto.fingerprint(device.bundle));
  await sessions[0].send(group.id, "synthetic before removal", false);
  await sessions[1].poll();
  assert.equal((await stores[1].read()).history[0].body, "synthetic before removal");
  // One recipient ACK must not erase the other recipient's outbox entry.
  await sessions[0].poll();
  assert.ok(
    (await stores[0].read()).protocolState.outgoing.some(
      (e) => e.header.recipientDeviceId === "device-c",
    ),
  );
  await sessions[2].poll();
  assert.equal((await stores[2].read()).history[0].body, "synthetic before removal");
  await sessions[0].poll();
  assert.equal((await stores[0].read()).protocolState.outgoing.length, 0);
  const old = (await stores[0].read()).protocolState.senderKeys.group;
  await sessions[0].remove(group.id, "c");
  await sessions[0].send(group.id, "synthetic after removal", true);
  const next = (await stores[0].read()).protocolState.senderKeys.group;
  assert.notEqual(old.chainKey, next.chainKey);
  assert.ok(next.epoch > old.epoch);
  await sessions[1].poll();
  assert.equal((await stores[1].read()).history.at(-1).body, "synthetic after removal");
  assert.ok((await stores[1].read()).history.at(-1).expiresAt);
  await assert.rejects(sessions[2].send(group.id, "removed", false), (e) => e.status === 403);
  assert.equal((await stores[2].read()).history.length, 1);
});

function memoryStore() {
  let state = { version: 1, history: [], pins: {}, encryptedConversations: [], protocolState: {} };
  return {
    fail: false,
    async read() {
      return structuredClone(state);
    },
    async update(fn) {
      const next = fn(structuredClone(state));
      if (this.fail) throw new Error("synthetic disk unavailable");
      state = structuredClone(next);
      return structuredClone(state);
    },
  };
}
function fixtureSession(f, device, store) {
  return crypto.createE2eeSession(device, store, (input) =>
    f.service.handleE2eeCommand(
      device.bundle.accountId,
      device.bundle.accountId.slice(-1),
      input,
      f.namespace,
    ),
  );
}
test("failed local write never ACKs; retry commits once; revoked/reinstalled devices need fresh verification", async (t) => {
  const f = await fixture(t),
    stores = [memoryStore(), memoryStore()],
    sessions = f.d.slice(0, 2).map((d, i) => fixtureSession(f, d, stores[i]));
  const group = await sessions[0].create("DM", "dm", ["b"], null);
  await sessions[0].pin(f.d[1].bundle, crypto.fingerprint(f.d[1].bundle));
  await sessions[1].pin(f.d[0].bundle, crypto.fingerprint(f.d[0].bundle));
  await sessions[0].send(group.id, "synthetic local commit", false);
  stores[1].fail = true;
  await assert.rejects(sessions[1].poll(), /disk unavailable/);
  assert.equal((await f.command(1, "pull")).envelopes.length, 2);
  stores[1].fail = false;
  await sessions[1].poll();
  await sessions[1].poll();
  assert.equal((await stores[1].read()).history.length, 1);
  assert.equal((await f.command(1, "pull")).envelopes.length, 0);
  const replacement = crypto.createDevice("account-b", "replacement-b"),
    replacementStore = memoryStore(),
    newSession = fixtureSession(f, replacement, replacementStore);
  await newSession.enroll();
  await assert.rejects(
    sessions[0].send(group.id, "must verify new device", false),
    /VERIFICATION_REQUIRED/,
  );
  await sessions[0].pin(replacement.bundle, crypto.fingerprint(replacement.bundle));
  await newSession.pin(f.d[0].bundle, crypto.fingerprint(f.d[0].bundle));
  await newSession.revoke("device-b");
  await assert.rejects(sessions[1].poll(), (e) => e.status === 403);
  await sessions[0].send(group.id, "new device only", false);
  await newSession.poll();
  assert.equal((await replacementStore.read()).history.at(-1).body, "new device only");
  assert.equal((await stores[1].read()).history.length, 1);
  assert.equal(
    (await newSession.devices()).find((d) => d.device_id === "device-b").revoked_at !== null,
    true,
  );
  newSession.close();
  await assert.rejects(newSession.poll(), /SESSION_CLOSED/);
});
test("public event rooms allow explicit join and rejoin, rotate membership, and never pin public identities for private chats", async (t) => {
  const f = await fixture(t);
  f.raw.exec(
    "INSERT INTO events(id,name,date,location,discipline,published,updated_at,updated_by) VALUES('event-public','Synthetic Match','2027-01-01','Fixture','rifle',1,'2026-12-01','fixture')",
  );
  const stores = [memoryStore(), memoryStore()],
    sessions = [fixtureSession(f, f.d[1], stores[0]), fixtureSession(f, f.d[2], stores[1])];
  // B and C do not mutually follow: public join is deliberately public.
  const group = await sessions[0].create("Public match", "public", [], "event-public");
  assert.ok((await sessions[1].rooms()).rooms.some((r) => r.id === group.id));
  const joined = await sessions[1].join(group.id);
  assert.ok(joined.epoch > group.epoch);
  await sessions[0].send(group.id, "public room text", false);
  await sessions[1].poll();
  assert.equal((await stores[1].read()).history[0].body, "public room text");
  assert.deepEqual((await stores[1].read()).pins, {});
  await sessions[0].remove(group.id, "c");
  await assert.rejects(sessions[1].send(group.id, "removed", false), (e) => e.status === 403);
  const rejoined = await sessions[1].join(group.id);
  assert.ok(rejoined.epoch > joined.epoch);
  f.raw.exec("UPDATE events SET published=0 WHERE id='event-public'");
  assert.equal((await sessions[1].rooms()).rooms.length, 0);
  await assert.rejects(sessions[1].send(group.id, "hidden event", false), (e) => e.status === 404);
});

// Exercise the built /social/messages entry with a disposable Worker and a
// test-only DO binding. Production Worker exports/config stay release-owned.
async function encryptedBrowserWorker() {
  const { pathToFileURL, fileURLToPath } = await import("node:url");
  const path = await import("node:path");
  const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
  let helper = readFileSync(path.join(root, "scripts/local-page-worker.mjs"), "utf8");
  helper = helper.replace(
    "import { createWorker, Log, LogLevel, textBindings }",
    "import { createWorker as baseCreateWorker, Log, LogLevel, textBindings }",
  );
  for (const [relative, absolute] of [
    ["../tests/support/miniflare.mjs", "tests/support/miniflare.mjs"],
    ["./local-sessions.mjs", "scripts/local-sessions.mjs"],
  ])
    helper = helper.replace(
      JSON.stringify(relative),
      JSON.stringify(pathToFileURL(path.join(root, absolute)).href),
    );
  // Independently signed fixture claims exercise the unchanged Clerk middleware.
  let sessions = readFileSync(path.join(root, "scripts/local-sessions.mjs"), "utf8");
  assert.ok(sessions.includes("canonicalMail = false)"));
  sessions = sessions
    .replace("canonicalMail = false)", "canonicalMail = false, claimOverrides = {})")
    .replace("exp: iat + 3600,", "exp: iat + 3600, ...claimOverrides,");
  helper = helper.replace(
    JSON.stringify(pathToFileURL(path.join(root, "scripts/local-sessions.mjs")).href),
    JSON.stringify("data:text/javascript;base64," + Buffer.from(sessions).toString("base64")),
  );
  const source = readFileSync(path.join(root, "lib/server/social-messages.ts"), "utf8");
  const relaySource = source.slice(
    source.indexOf("export type RelayEnvelope ="),
    source.indexOf("export type E2eeRelayNamespace"),
  );
  const compiled = ts.transpileModule("class SocialError extends Error {}\n" + relaySource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  helper += `\nfunction createWorker(config, options) {
    config.exports={EphemeralMessageRelay:{type:'durable-object',storage:'sqlite'}};
    config.env.E2EE_RELAY={type:'durable-object',worker:'',exportName:'EphemeralMessageRelay'};
    config.env.TNGO_E2EE_ENABLED={type:'text',value:'true'};
    config.manifest.modules['e2ee-relay.js']={type:'esm',contents:${JSON.stringify(compiled)}};
    if(!config.manifest.modules[config.manifest.mainModule].contents.includes('EphemeralMessageRelay')){
      config.manifest.modules[config.manifest.mainModule].contents+='\\nexport {EphemeralMessageRelay} from "./e2ee-relay.js";';
    }
    return baseCreateWorker(config,options);
  }`;
  const anchor = 'assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);';
  assert.ok(helper.includes(anchor));
  helper = helper.replace(
    anchor,
    `db.exec("UPDATE social_profiles SET account_user_id='clerk:user_fixturepeer' WHERE id='fixture_peer'");\n` +
      anchor,
  );
  const returnAnchor = "      origin,\n      close,";
  assert.ok(helper.includes(returnAnchor));
  helper = helper.replace(
    returnAnchor,
    '      origin,\n      close,\n      sessionVariant: (context, claims) => sessions.configure(context, origin, checkerIdentity(pages[0]), false, claims),\n      localDatabase: await server.getD1Database("DB"),',
  );
  const { startCheckerWorker } = await import(
    "data:text/javascript;base64," + Buffer.from(helper).toString("base64")
  );
  const entries = [
    {
      route: "/social/messages",
      fixture: "tests/fixtures/pages/social.sql",
      identity: { id: "fixture_social", email: "social@tngo.test" },
    },
    {
      route: "/social/messages",
      fixture: "tests/fixtures/pages/social.sql",
      identity: { id: "fixture_peer", email: "peer@tngo.test" },
    },
  ];
  return { worker: await startCheckerWorker(root, entries), entries };
}
test(
  "built browser entry and originless native API support encrypted messaging while legacy remains available",
  { timeout: 120000 },
  async (t) => {
    const { chromium } = await import("playwright"),
      { launchBrowser } = await import("./support/browser.mjs");
    const { AGE_COOKIE } = await import("../scripts/acceptance/rendered-pages-rules.mjs");
    const { worker, entries } = await encryptedBrowserWorker();
    t.after(() => worker.close());
    const browser = await launchBrowser(chromium);
    t.after(async () => {
      for (const [i, context] of browser.contexts().entries()) {
        const page = context.pages()[0];
        if (page && !page.isClosed())
          await page
            .screenshot({ path: "/workspace/e2ee-browser-" + i + ".png", fullPage: true })
            .catch(() => {});
      }
      await browser.close();
    });
    const contexts = await Promise.all(
      entries.map(async (entry) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        await worker.configure(context, entry);
        await context.addCookies([
          { name: AGE_COOKIE, value: "1", url: worker.origin, sameSite: "Lax" },
        ]);
        return context;
      }),
    );
    const pages = await Promise.all(contexts.map((c) => c.newPage())),
      errors = [];
    for (const page of pages) {
      page.setDefaultTimeout(15000);
      page.on("pageerror", () => errors.push("browser page error"));
      const response = await page.goto(worker.origin + "/social/messages");
      assert.equal(response.status(), 200);
    }
    for (const context of contexts) {
      const r = await context.request.get(worker.origin + "/api/social/e2ee");
      const result = await r.json();
      assert.equal(r.status(), 200);
      assert.equal(result.enabled, true);
    }
    let recipientAcks = 0;
    pages[1].on("response", (r) => {
      if (
        r.url().endsWith("/api/social/e2ee") &&
        r.status() === 200 &&
        r.request().method() === "POST" &&
        r.request().postDataJSON()?.action === "ack"
      )
        recipientAcks++;
    });
    const panels = pages.map((p) => p.getByRole("region", { name: "Device-encrypted messaging" }));
    for (const panel of panels) {
      await panel.getByRole("button", { name: "+ New Chat", exact: true }).waitFor();
      await panel
        .page()
        .waitForFunction(
          () =>
            !Array.from(document.querySelectorAll("button")).find(
              (b) => b.textContent === "+ New Chat",
            )?.disabled,
          undefined,
          { timeout: 15000 },
        );
    }
    const prints = [];
    for (const panel of panels) {
      await panel.getByRole("button", { name: "Security & Devices", exact: true }).click();
      const modal = panel.page().getByRole("dialog", { name: "Security & Devices" });
      await modal.locator("code").first().waitFor({ timeout: 10000 });
      prints.push(await modal.locator("code").first().textContent());
      await modal.getByRole("button", { name: "Close Security & Devices", exact: true }).click();
    }
    await panels[0].getByRole("button", { name: "+ New Chat", exact: true }).click();
    await panels[0].getByLabel("Alpine Arms", { exact: true }).check();
    await panels[0].getByRole("button", { name: "Start encrypted DM", exact: true }).click();
    await panels[0].getByRole("heading", { name: "Alpine Arms", exact: true }).waitFor();
    await panels[1]
      .getByRole("button", { name: /Alpine Arms/ })
      .first()
      .click();
    for (let i = 0; i < 2; i++) {
      await panels[i].getByRole("button", { name: "Security & Devices", exact: true }).click();
      const modal = panels[i].page().getByRole("dialog", { name: "Security & Devices" });
      await modal.getByLabel("Compared fingerprint", { exact: true }).fill(prints[1 - i]);
      await modal
        .getByRole("button", { name: "Confirm compared fingerprint", exact: true })
        .click();
      await modal.getByRole("button", { name: "Device verified", exact: true }).waitFor();
      await modal.getByRole("button", { name: "Close Security & Devices", exact: true }).click();
    }
    const body = "Synthetic browser encrypted message";
    await panels[0].getByLabel("Encrypted message", { exact: true }).fill(body);
    await panels[0].getByRole("button", { name: "Send encrypted", exact: true }).click();
    await panels[1].getByRole("log").getByText(body, { exact: true }).waitFor({ timeout: 15000 });
    const db = worker.localDatabase;
    assert.equal(
      (
        await db
          .prepare("SELECT count(*) AS n FROM social_messages WHERE body=?")
          .bind(body)
          .first()
      ).n,
      0,
    );
    assert.equal(
      (
        await db
          .prepare(
            "SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name LIKE '%relay%'",
          )
          .first()
      ).n,
      0,
    );
    // API auth/origin checks are exercised through the real built route.
    const anonymous = await browser.newContext();
    const unauth = await anonymous.request.get(worker.origin + "/api/social/e2ee");
    assert.equal(unauth.status(), 401);
    await anonymous.close();
    const forbidden = await contexts[0].request.post(worker.origin + "/api/social/e2ee", {
      headers: { origin: "https://untrusted.invalid" },
      data: { action: "register" },
    });
    assert.equal(forbidden.status(), 403);
    // Expo uses a bearer token without browser Origin/Sec-Fetch headers.
    // This is a functional release gate, not a mocked transport assertion.
    const sessionCookie = (await contexts[0].cookies()).find((c) => c.name === "__session");
    assert.ok(sessionCookie);
    const nativeHeaders = { authorization: "Bearer " + sessionCookie.value };
    const nativeCapability = await fetch(worker.origin + "/api/social/e2ee", {
      headers: nativeHeaders,
    });
    assert.equal(nativeCapability.status, 200);
    const capJson = await nativeCapability.json();
    assert.equal(capJson.accountId, "clerk:user_fixturesocial");
    assert.equal(capJson.offlineDelivery, true);
    assert.equal(capJson.ttlSeconds, 14 * 24 * 60 * 60);
    t.diagnostic("Originless bearer GET resolved the expected verified Clerk principal");
    const nativeDevice = crypto.createDevice("clerk:user_fixturesocial", "synthetic-native-device");
    const { createE2eeTransport } = await import("../mobile/src/messages-data.ts");
    const nativeTransport = createE2eeTransport(
      async () => sessionCookie.value,
      (url, init) => {
        assert.equal(url, "https://tngo.tv/api/social/e2ee");
        assert.equal(init.credentials, "omit");
        assert.equal(init.headers.Origin, undefined);
        return fetch(worker.origin + "/api/social/e2ee", init);
      },
    );
    t.after(() => nativeTransport.clear());
    await nativeTransport.request({ action: "register", bundle: nativeDevice.bundle });
    const nativeResponse = await fetch(worker.origin + "/api/social/e2ee", {
      method: "POST",
      headers: {
        ...nativeHeaders,
        "content-type": "application/json",
      },
      body: JSON.stringify({ action: "register", bundle: nativeDevice.bundle }),
    });
    assert.equal(
      nativeResponse.status,
      200,
      "originless authenticated native registration must succeed through the built entry",
    );
    const nativeRegister = async (
      headers,
      bundle = nativeDevice.bundle,
      route = "/api/social/e2ee",
    ) =>
      fetch(worker.origin + route, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ action: "register", bundle }),
      });
    assert.equal(
      (await nativeRegister({ authorization: "Bearer invalid-fixture-token" })).status,
      401,
    );
    assert.equal(
      (
        await nativeRegister(
          nativeHeaders,
          crypto.createDevice("clerk:user_fixturepeer", "wrong-account").bundle,
        )
      ).status,
      403,
    );
    for (const extra of [
      { cookie: "__session=" + sessionCookie.value },
      { origin: "https://untrusted.invalid" },
      { "sec-fetch-site": "cross-site" },
      { referer: "https://untrusted.invalid/" },
    ])
      assert.equal((await nativeRegister({ ...nativeHeaders, ...extra })).status, 403);
    const browserCookies = (await contexts[0].cookies())
      .map(({ name, value }) => name + "=" + value)
      .join("; ");
    assert.equal((await nativeRegister({ cookie: browserCookies })).status, 403);
    assert.equal(
      (
        await nativeRegister(
          nativeHeaders,
          nativeDevice.bundle,
          "/api/social/messages/fixture_peer",
        )
      ).status,
      403,
    );
    assert.equal(
      (await nativeRegister(nativeHeaders, nativeDevice.bundle, "/api/social/e2ee/other")).status,
      403,
    );
    for (const claims of [
      { azp: undefined },
      { azp: "https://untrusted.invalid" },
      { iss: "https://wrong.clerk.accounts.dev" },
      { exp: Math.floor(Date.now() / 1000) - 120 },
    ]) {
      let cookies;
      await worker.sessionVariant(
        {
          addCookies: async (value) => {
            cookies = value;
          },
          addInitScript: async () => {},
        },
        claims,
      );
      const token = cookies.find((cookie) => cookie.name === "__session").value;
      assert.equal((await nativeRegister({ authorization: "Bearer " + token })).status, 401);
    }
    const legacy = await contexts[0].request.post(
      worker.origin + "/api/social/messages/fixture_peer",
      {
        headers: { origin: worker.origin },
        data: {
          id: globalThis.crypto.randomUUID(),
          body: "Synthetic legacy still available",
          flareId: null,
        },
      },
    );
    assert.equal(legacy.status(), 200);
    assert.equal(
      (
        await db
          .prepare("SELECT count(*) AS n FROM social_messages WHERE body=?")
          .bind("Synthetic legacy still available")
          .first()
      ).n,
      1,
    );
    assert.ok(recipientAcks >= 2, "recipient ACKs both key distribution and committed message");
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    const accessibility = await new AxeBuilder({ page: pages[0] })
      .include('[aria-label="Device-encrypted messaging"]')
      .withRules(["color-contrast"])
      .analyze();
    assert.deepEqual(
      accessibility.violations.map((v) => v.id),
      [],
    );
    assert.deepEqual(errors, []);
    for (const width of [390, 1440, 1920]) {
      await pages[0].setViewportSize({ width, height: 1000 });
      assert.equal(
        await pages[0].evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
      );
    }
  },
);

test("a locally marked private conversation cannot become a public room or switch conversation ID", async (t) => {
  const f = await fixture(t),
    store = memoryStore();
  let downgrade = false,
    switched = false;
  const session = crypto.createE2eeSession(f.d[0], store, async (input) => {
    const response = await f.service.handleE2eeCommand("account-a", "a", input, f.namespace);
    if (input.action === "metadata" && downgrade) response.group.kind = "public";
    if (input.action === "metadata" && switched) response.group.id = "different";
    return response;
  });
  const group = await session.create("private", "dm", ["b"], null);
  downgrade = true;
  await assert.rejects(session.send(group.id, "never public", false), /DOWNGRADE_FORBIDDEN/);
  downgrade = false;
  switched = true;
  await assert.rejects(session.send(group.id, "never another group", false), /E2EE_INVALID/);
  assert.equal((await store.read()).history.length, 0);
  assert.equal((await f.command(1, "pull")).envelopes.length, 0);
});

test("adding a squad member rotates epoch, preserves prior history secrecy, supports 7d timer, persists zero-access delivery receipts, and supports explicit-consent encrypted message reporting", async (t) => {
  const f = await fixture(t);
  const storeA = memoryStore(),
    storeB = memoryStore(),
    storeC = memoryStore();
  const makeSession = (who, store) =>
    crypto.createE2eeSession(f.d[who], store, (input) =>
      f.service.handleE2eeCommand(
        f.d[who].bundle.accountId,
        f.d[who].bundle.accountId.slice(-1),
        input,
        f.namespace,
      ),
    );
  const sessionA = makeSession(0, storeA),
    sessionB = makeSession(1, storeB),
    sessionC = makeSession(2, storeC);

  // Pin A <-> B
  await sessionA.pin(f.d[1].bundle, crypto.fingerprint(f.d[1].bundle));
  await sessionB.pin(f.d[0].bundle, crypto.fingerprint(f.d[0].bundle));

  const squad = await sessionA.create("Range Squad", "squad", ["b"], null);
  const dm = await sessionA.create("DM", "dm", ["b"], null);

  // Adding a member to a DM or by a non-owner fails closed.
  await assert.rejects(sessionA.add(dm.id, "c"), (e) => e.status === 400);
  await assert.rejects(sessionB.add(squad.id, "c"), (e) => e.status === 403);

  // Send 7-day disappearing message before C joins -> Queued until B ACKs -> Delivered after A polls.
  await sessionA.send(squad.id, "Before C joined (7d)", "7d");
  const stateABeforeAck = await storeA.read();
  const msg1 = stateABeforeAck.history[0];
  assert.equal(msg1.expiresAt - msg1.createdAt, crypto.E2EE_DISAPPEAR_7D_MS);
  assert.equal(crypto.encryptedDeliveryStatus(msg1, stateABeforeAck), "Queued");

  const stateBAfterPull = await sessionB.poll();
  assert.equal(stateBAfterPull.history.length, 1);
  assert.equal(stateBAfterPull.history[0].body, "Before C joined (7d)");
  assert.equal(
    stateBAfterPull.history[0].expiresAt - stateBAfterPull.history[0].createdAt,
    crypto.E2EE_DISAPPEAR_7D_MS,
  );

  // A polls -> flush observes relay ACK and persists Delivered inside encrypted local state (zero D1 writes).
  const stateAAfterAck = await sessionA.poll();
  assert.equal(crypto.encryptedDeliveryStatus(msg1, stateAAfterAck), "Delivered");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_messages").get().n, 0);

  // Owner A adds C to the existing squad -> epoch increments automatically.
  const updated = await sessionA.add(squad.id, "c");
  assert.ok(updated.epoch > squad.epoch);
  assert.equal(updated.members.length, 3);

  // A pins C and C pins A; A sends a new message -> C decrypts new message only, never prior history.
  await sessionA.pin(f.d[2].bundle, crypto.fingerprint(f.d[2].bundle));
  await sessionC.pin(f.d[0].bundle, crypto.fingerprint(f.d[0].bundle));
  await sessionA.send(squad.id, "Welcome C!", "24h");
  const stateC = await sessionC.poll();
  assert.equal(stateC.history.length, 1);
  assert.equal(stateC.history[0].body, "Welcome C!");
  assert.equal(
    stateC.history[0].expiresAt - stateC.history[0].createdAt,
    crypto.E2EE_DISAPPEAR_24H_MS,
  );

  // Explicit-consent encrypted message reporting (C reports A's message) -> lands in social_reports.
  await assert.rejects(
    f.service.reportEncryptedMessage("c", {
      targetType: "encrypted_message",
      targetId: "a",
      groupId: squad.id,
      messageId: stateC.history[0].id,
      reason: "Harassment",
      excerpt: "Welcome C!",
      consent: false,
    }),
    (e) => e.status === 400,
  );
  const reported = await f.service.reportEncryptedMessage("c", {
    targetType: "encrypted_message",
    targetId: "a",
    groupId: squad.id,
    messageId: stateC.history[0].id,
    reason: "Harassment",
    excerpt: "Welcome C!",
    details: "Explicit user note",
    consent: true,
  });
  assert.equal(reported.status, "Reported");
  const reportRow = f.raw
    .prepare("SELECT target_type,target_profile_id,reason,details FROM social_reports WHERE id=?")
    .get(reported.id);
  assert.equal(reportRow.target_type, "profile");
  assert.equal(reportRow.target_profile_id, "a");
  assert.equal(reportRow.reason, "Harassment");
  assert.match(reportRow.details, /Reported message: Welcome C!/);
  assert.match(reportRow.details, /Explicit user note/);
});
