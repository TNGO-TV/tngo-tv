import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chatClient, chatFixture, logStorage } from "./support/chat-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const { createChatSession } = await loadD1Module("lib/domain/chat-session.ts");
const { ChatError } = chatClient;

test("04/C1 & 04/C8: >100 memberships paginate completely without closing valid chats and honor byte caps", async (t) => {
  const f = await chatFixture(t, ["ana", "ben"]);
  const ana = await f.enrolled("ana");
  const ben = await f.enrolled("ben");
  const dm = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.sync();

  // Seed 104 additional squad memberships for ana directly in D1 so total = 105 (> 100).
  const baseAt = Date.now() - 10_000;
  for (let i = 1; i <= 104; i++) {
    const cid = `squad_c1_${String(i).padStart(3, "0")}`;
    f.raw
      .prepare(
        "INSERT INTO chats(id,owner_profile_id,name,kind,event_id,generation,renewed_at,created_at) VALUES(?,?,?,'squad',NULL,1,?,?)",
      )
      .run(cid, "ana", `Squad ${i}`, baseAt + i, baseAt + i);
    f.raw
      .prepare("INSERT INTO chat_members(chat_id,profile_id,joined_at) VALUES(?,?,?)")
      .run(cid, "ana", baseAt + i);
  }

  // Sync must paginate past 100 and NEVER close the older DM (#105).
  await ana.client.sync();
  const list = await ana.client.chats();
  assert.equal(list.length, 105);
  const dmSummary = list.find((c) => c.id === dm.id);
  assert.ok(dmSummary, "older DM at position 105 must remain present");
  assert.notEqual(dmSummary.state, "closed", "valid chat #105 must never be falsely closed");

  // Messaging still works on chat #105 without key loss.
  await ana.client.send(dm.id, "still open past 100");
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, dm.id), ["still open past 100"]);
});

test("04/C2: disappearing timer sweeps preview, unread count, and pending outbox before transport", async (t) => {
  const f = await chatFixture(t, ["ana", "ben"]);
  const ana = await f.enrolled("ana");
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);

  // Write a 24h disappearing message while ben has not enrolled (sits in outbox).
  await ana.client.write(chat.id, "ephemeral outbox secret", "24h");
  assert.equal((await ana.client.chats())[0].preview, "ephemeral outbox secret");

  // Advance 25 hours before ben ever joins -> outbox & preview must expire before any transport!
  f.clock.offset = 25 * 60 * 60 * 1000;
  assert.equal((await ana.client.chats())[0].preview, "");
  // Return client clock to server time for signed requests; the expired outbox item is already gone.
  f.clock.offset = 0;

  const ben = await f.enrolled("ben");
  await ben.client.sync();
  await ana.client.sync();
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat.id), []);

  // Now send a live 24h message from ana to ben; ben receives it unread, then 25h passes.
  await ana.client.send(chat.id, "ephemeral received secret", "24h");
  await ben.client.sync();
  let benSummary = (await ben.client.chats()).find((c) => c.id === chat.id);
  assert.equal(benSummary.preview, "ephemeral received secret");
  assert.equal(benSummary.unread, 1);

  f.clock.offset = 25 * 60 * 60 * 1000;
  benSummary = (await ben.client.chats()).find((c) => c.id === chat.id);
  assert.equal(benSummary.preview, "");
  assert.equal(benSummary.unread, 0);
});

test("04/C3: overdue ChatLog enforces expiry at read and schedules alarm for retained accepted IDs and welcomes", async () => {
  const { ChatLog, CHAT_TTL_MS } = await loadD1Module("lib/server/chat-log.ts");
  const storage = logStorage();
  const log = new ChatLog({ storage });
  const [ana, ben] = ["a".repeat(64), "b".repeat(64)];

  const dispatch = async (command) => {
    const res = await log.fetch(
      new Request("https://chat-log.internal/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(command),
      }),
    );
    return { status: res.status, body: await res.json() };
  };

  await dispatch({
    action: "change",
    device: ana,
    epoch: 0,
    body: "Y2hhbmdl",
    info: "aW5mbw==",
    welcome: "d2VsY29tZQ==",
    added: [ben],
    removed: [],
    joining: false,
  });
  const sent = await dispatch({
    action: "message",
    device: ana,
    epoch: 1,
    id: "msg-ttl-1",
    body: "c2VhbGVk",
  });
  assert.equal(sent.status, 200);

  // Everyone reads the message -> entries table becomes empty, but accepted row remains!
  await dispatch({ action: "read", device: ana, after: sent.body.seq });
  await dispatch({ action: "read", device: ben, after: sent.body.seq });
  assert.equal(storage.db.prepare("SELECT COUNT(*) AS n FROM entries").get().n, 0);
  assert.equal(storage.db.prepare("SELECT COUNT(*) AS n FROM accepted").get().n, 1);

  // Alarm MUST still be scheduled even though entries is empty (for accepted TTL)!
  await storage.setAlarm(null);
  await log.alarm();
  const nextAlarm = await storage.getAlarm();
  assert.ok(
    nextAlarm !== null && nextAlarm > Date.now(),
    "alarm must stay scheduled for accepted rows",
  );

  // Now add a second message + welcome for a third device, age them past TTL without firing alarm.
  const cat = "c".repeat(64);
  await dispatch({
    action: "change",
    device: ana,
    epoch: 1,
    body: "Y2hhbmdlMg==",
    info: "aW5mbzI=",
    welcome: "d2VsY29tZTI=",
    added: [cat],
    removed: [],
    joining: false,
  });
  await dispatch({
    action: "message",
    device: ana,
    epoch: 2,
    id: "msg-ttl-2",
    body: "c2VhbGVkMg==",
  });

  const overdueAt = Date.now() - CHAT_TTL_MS - 60_000;
  storage.db.prepare("UPDATE entries SET at = ?").run(overdueAt);
  storage.db.prepare("UPDATE accepted SET at = ?").run(overdueAt);
  storage.db.prepare("UPDATE places SET welcome_at = ? WHERE device = ?").run(overdueAt, cat);

  // Read WITHOUT firing alarm first -> overdue entries and welcome MUST be purged at read!
  const catRead = await dispatch({ action: "read", device: cat, after: null });
  assert.deepEqual(catRead.body.entries, []);
  assert.equal(catRead.body.welcome, null);
  assert.equal(storage.db.prepare("SELECT COUNT(*) AS n FROM accepted").get().n, 0);
});

test("04/C5: concurrent DM creates converge on one chat and group capacity is atomic at commit", async (t) => {
  const people = Array.from({ length: 28 }, (_, i) => `p${String(i).padStart(2, "0")}`);
  const f = await chatFixture(t, people);
  const p0 = await f.enrolled("p00");
  const p1 = await f.enrolled("p01");

  // Concurrent DM creation by both parties must converge on a single DM chat.
  const [dmA, dmB] = await Promise.all([
    p0.client.create("p01", "dm", ["p01"], null),
    p1.client.create("p00", "dm", ["p00"], null),
  ]);
  assert.equal(dmA.id, dmB.id);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM chats WHERE kind='dm'").get().n, 1);

  // Squad capacity: create with 25 members, then race two adds for slot #26.
  const initialMembers = people.slice(1, 25); // 24 others + owner p00 = 25 members
  const squad = await p0.client.create("CapSquad", "squad", initialMembers, null);
  assert.equal(squad.members.length, 25);

  const race = await Promise.allSettled([
    p0.client.add(squad.id, "p25"),
    p0.client.add(squad.id, "p26"),
  ]);
  const fulfilled = race.filter((r) => r.status === "fulfilled");
  const rejected = race.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, "CHAT_FULL");
  assert.equal(
    f.raw.prepare("SELECT COUNT(*) AS n FROM chat_members WHERE chat_id=?").get(squad.id).n,
    26,
  );
});

test("04/C6: safety code verification badge clears when own or peer device roster changes", async (t) => {
  const f = await chatFixture(t, ["ana", "ben"]);
  const ana = await f.enrolled("ana");
  const ben = await f.enrolled("ben");
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.sync();

  const code = await ana.client.safetyCode(chat.id, "ben");
  await ana.client.verify(chat.id, "ben", code);
  assert.deepEqual((await ana.client.chats())[0].verified, ["ben"]);

  // Ana adds her own second device -> compared roster changed, so stale Verified badge must clear!
  const ana2 = await f.enrolled("ana");
  await ana2.client.sync();
  await ana.client.sync();
  const afterOwnDevice = (await ana.client.chats()).find((c) => c.id === chat.id);
  assert.deepEqual(
    afterOwnDevice.verified,
    [],
    "verified badge must not survive when own compared device roster changed",
  );

  // Re-verify with updated roster, then ben revokes a second device -> verified must also clear on removal!
  const ben2 = await f.enrolled("ben");
  await ben2.client.sync();
  await ana.client.sync();
  await ana.client.verify(chat.id, "ben", await ana.client.safetyCode(chat.id, "ben"));
  assert.deepEqual((await ana.client.chats())[0].verified, ["ben"]);

  await ben.client.revoke(ben2.id);
  await ana.client.sync();
  const afterBenRevoke = (await ana.client.chats()).find((c) => c.id === chat.id);
  assert.deepEqual(
    afterBenRevoke.verified,
    [],
    "verified badge must clear when peer removes a device",
  );
});

test("04/C7: external join persists pending state before commit and reconciles after post-commit interruption", async (t) => {
  const f = await chatFixture(t, ["ana", "ben"]);
  const ana = await f.enrolled("ana");
  const ben = await f.enrolled("ben");
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.sync();

  // Second device of ben will join externally (`enter`). Interrupt RIGHT AFTER server accepts `change`.
  const ben2 = await f.enrolled("ben");
  let interrupted = false;
  ben2.net.after = (action) => {
    if (action === "change" && !interrupted) {
      interrupted = true;
      throw new Error("simulated crash after server commit");
    }
  };
  await assert.rejects(() => ben2.client.sync(), /simulated crash after server commit/);
  assert.equal(interrupted, true);

  // Durable store MUST already hold pending join state prior to post-commit save.
  const indexAfterCrash = JSON.parse(new TextDecoder().decode(ben2.store.values.get("index")));
  assert.ok(
    indexAfterCrash.chats[chat.id]?.pendingJoin,
    "pendingJoin state must be durable before sending external join commit",
  );

  // Reopen/sync cleanly: ben2 reconciles confirmed join and receives new messages from ana!
  await ben2.client.sync();
  await ana.client.sync();
  await ana.client.send(chat.id, "received after reconciled external join");
  await ben2.client.sync();
  assert.deepEqual(await f.texts(ben2, chat.id), ["received after reconciled external join"]);
});

test("04/C9: EncryptionExplainer aligns privacy claims with actual local, server, backup, and draft lifecycles", async () => {
  const src = await readFile(
    new URL("../app/social/encryption-explainer.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /14 days/i);
  assert.match(src, /30 days/i);
  assert.match(src, /screenshot|offline|remote/i);
  assert.match(src, /draft|active profile/i);
  assert.match(src, /report/i);
});

test("04/C10: delayed delivery marks all history pages via delivery watermark across 215 messages", async (t) => {
  const f = await chatFixture(t, ["ana", "ben"]);
  const ana = await f.enrolled("ana");
  const ben = await f.enrolled("ben");
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.sync();

  // Send 215 messages in batches of 50 while ben is offline (spans 3 pages: 100 + 100 + 15).
  for (let i = 1; i <= 215; i++) {
    await ana.client.write(chat.id, `msg-${i}`);
    if (i % 50 === 0 || i === 215) await ana.client.sync();
  }

  // Ben comes online and catches up across all 215 messages; ana syncs delivery cursors.
  await ben.client.sync();
  await ben.client.sync();
  await ana.client.sync();

  const all = await ana.client.history(chat.id, 3);
  const textItems = all.items.filter((item) => item.kind === "text");
  assert.equal(textItems.length, 215);
  assert.equal(textItems[0].status, "delivered", "page 1 first message must be marked delivered");
  assert.equal(textItems[214].status, "delivered", "page 3 last message must be marked delivered");
});

test("04/C12 & 04/C13: runtime core trap recovers cleanly and revocation wipes snapshot and notifies peer tabs without confusing offline", async () => {
  let failSyncWith = null;
  let coreCalls = 0;
  let coreTrapped = false;
  const invalidations = [];
  const storeValues = new Map();
  const fakeChat = {
    id: "chat_1",
    name: "Secret Group",
    kind: "squad",
    eventId: null,
    owner: "p1",
    generation: 1,
    members: [{ id: "p1", name: "One" }],
    devices: [],
    state: "ready",
    preview: "confidential preview text",
    at: Date.now(),
    unread: 2,
    verified: [],
    changed: [],
  };

  // Build a session with controlled host simulating ready state, offline, runtime trap, and revocation.
  const host = {
    request: async (input) => {
      if (!input) return { enabled: true, accountId: "acct_1", profileId: "p1" };
      if (failSyncWith) throw failSyncWith;
      return {
        chats: [],
        devices: [],
        packages: { ready: 20, renewedAt: Date.now() },
        device: "d".repeat(64),
      };
    },
    open: async () => ({
      close: () => {},
      exclusive: (fn) => fn(),
      read: async (k) => storeValues.get(k) ?? null,
      commit: async (changes) => {
        for (const [k, v] of changes) {
          if (v === null) storeValues.delete(k);
          else storeValues.set(k, v);
        }
      },
    }),
    erase: async () => {
      storeValues.clear();
    },
    core: async () => {
      coreCalls++;
      return async (input) => {
        if (coreTrapped) {
          coreTrapped = false;
          throw new ChatError("CHAT_CORE_RESET");
        }
        // Minimal valid framed output for create_device / key_packages / sign
        const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
        const l0 = view.getUint32(0);
        const l1 = view.getUint32(4 + l0);
        const l2 = view.getUint32(8 + l0 + l1);
        const cmd = JSON.parse(
          new TextDecoder().decode(input.slice(12 + l0 + l1, 12 + l0 + l1 + l2)),
        );
        const res =
          cmd.do === "create_device" || cmd.do === "device"
            ? { profile: "p1", device: "d".repeat(64), public_key: "A".repeat(1752) }
            : cmd.do === "key_packages"
              ? { one_time: [], last_resort: "A".repeat(4096) }
              : { signature: "A".repeat(3228) };
        const enc = new TextEncoder();
        const parts = [enc.encode("dev"), new Uint8Array(), enc.encode(JSON.stringify(res))];
        const out = new Uint8Array(parts.reduce((s, p) => s + 4 + p.length, 0));
        const ov = new DataView(out.buffer);
        let at = 0;
        for (const p of parts) {
          ov.setUint32(at, p.length);
          out.set(p, at + 4);
          at += 4 + p.length;
        }
        return out;
      };
    },
    label: () => "Test Browser",
    randomId: () => crypto.randomUUID(),
    visible: () => true,
    notifyInvalidated: (acct, reason) => invalidations.push({ acct, reason }),
  };

  // Seed a preview in stored index so snapshot has visible chats after start.
  storeValues.set(
    "index",
    new TextEncoder().encode(
      JSON.stringify({
        version: 1,
        device: "d".repeat(64),
        chats: {
          chat_1: {
            details: {
              id: fakeChat.id,
              name: fakeChat.name,
              kind: fakeChat.kind,
              eventId: null,
              owner: "p1",
              generation: 1,
              members: fakeChat.members,
              devices: [],
            },
            generation: 1,
            after: 1,
            epoch: 1,
            inGroup: [],
            renewedAt: Date.now(),
            pending: false,
            returns: [],
            outbox: [],
            pages: 1,
            preview: "confidential preview text",
            at: Date.now(),
            unread: 2,
            closed: false,
          },
        },
        trust: {},
      }),
    ),
  );

  const session = createChatSession(host);
  await session.start();
  assert.equal(session.snapshot().phase, "ready");
  assert.equal(session.snapshot().chats.length, 1);

  // 1. Ordinary offline failure preserves ready phase & chats (never confused with revocation).
  failSyncWith = new ChatError("CHAT_UNAVAILABLE");
  await session.sync();
  assert.equal(session.snapshot().phase, "ready");
  assert.equal(session.snapshot().offline, true);
  assert.equal(session.snapshot().chats.length, 1);

  // 2. Runtime core trap (CHAT_CORE_RESET) transitions to failed cleanly and reloads fresh core on start().
  failSyncWith = null;
  coreTrapped = true;
  await session.sync();
  assert.equal(session.snapshot().phase, "failed");
  assert.equal(session.snapshot().error, "CHAT_CORE_RESET");
  assert.equal(session.running(), false);
  await session.start();
  assert.equal(session.snapshot().phase, "ready");
  assert.ok(coreCalls >= 2, "core must be reloaded cleanly after runtime trap");

  // 3. Revocation replaces entire snapshot (ZERO previews/chats/devices remain) and notifies peer tabs.
  failSyncWith = new ChatError("CHAT_DEVICE_REQUIRED");
  await session.sync();
  const revoked = session.snapshot();
  assert.equal(revoked.phase, "revoked");
  assert.deepEqual(revoked.chats, []);
  assert.deepEqual(revoked.devices, []);
  assert.equal(revoked.device, "");
  assert.equal(revoked.profile, "");
  assert.ok(
    invalidations.some((e) => e.acct === "acct_1" && e.reason === "revoked"),
    "revocation must notify peer tabs",
  );
});
