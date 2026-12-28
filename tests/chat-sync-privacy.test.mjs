import test from "node:test";
import assert from "node:assert/strict";
import {
  chatClient,
  chatFixture,
  exchange,
  logStorage,
  randomId,
} from "./support/chat-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const day = 86400000;
async function pair(t) {
  const f = await chatFixture(t, ["ana", "ben"]);
  const a = await f.enrolled("ana"),
    b = await f.enrolled("ben");
  const { id } = await a.client.create("Ben", "dm", ["ben"], null);
  await b.client.sync();
  await a.client.sync();
  await b.client.sync();
  return { f, a, b, id };
}
function page(f, d, payload) {
  const signed = JSON.stringify({
    device: d.id,
    at: Date.now(),
    action: "sync",
    payload: { version: 2, places: [], ...payload },
  });
  const { signature } = chatClient.chatOutput(
    exchange(
      chatClient.chatInput(d.store.values.get("device"), new Uint8Array(), {
        do: "sign",
        text: signed,
      }),
    ),
  ).result;
  return f.server.handleChatCommand(d.profile, { device: d.id, signed, signature }, f.namespace);
}
function seed(f, i) {
  const id = "tie_" + String(i).padStart(4, "0");
  f.raw
    .prepare(
      "INSERT INTO chats(id,owner_profile_id,name,kind,event_id,generation,renewed_at,created_at) VALUES(?,?,?,'squad',NULL,1,1,1)",
    )
    .run(id, "ana", "🌍".repeat(40));
  f.raw
    .prepare("INSERT INTO chat_members(chat_id,profile_id,joined_at) VALUES(?,?,?)")
    .run(id, "ana", 1);
  return id;
}
test("CHPAGE tied membership boundaries preserve strict ordering across small byte pages", async (t) => {
  const f = await chatFixture(t, ["ana"]);
  const a = await f.enrolled("ana");
  let n = 0;
  for (const size of [99, 100, 101, 200, 201]) {
    while (n < size) seed(f, ++n);
    const ids = [];
    let cursor = null;
    do {
      const response = await page(f, a, { cursor, maxBytes: 65536 });
      assert.ok(Buffer.byteLength(JSON.stringify(response)) <= 65536);
      ids.push(...response.chats.map((c) => c.id));
      cursor = response.nextCursor;
      assert.equal(response.hasMore, !!cursor);
      assert.ok(ids.length <= size);
    } while (cursor);
    assert.deepEqual(
      ids,
      Array.from({ length: size }, (_, i) => "tie_" + String(size - i).padStart(4, "0")),
    );
  }
});
test("CHPAGE a single busy log yields a bounded prefix, then catches up without skipping", async (t) => {
  const { f, a, b, id } = await pair(t);
  const db = f.logs.get(id + ".1").storage.db;
  const expected = [];
  for (let i = 0; i < 5; i++)
    expected.push(
      db
        .prepare(
          "INSERT INTO entries(kind,sender,id,body,at) VALUES('message',?,NULL,?,?) RETURNING seq",
        )
        .get(b.id, Buffer.alloc(18000).toString("base64"), Date.now()).seq,
    );
  let after = expected[0] - 1;
  const got = [];
  for (let i = 0; i < 5; i++) {
    const response = await page(f, a, {
      places: [{ chat: id, generation: 1, after }],
      maxBytes: 65536,
    });
    assert.ok(Buffer.byteLength(JSON.stringify(response)) <= 65536);
    const log = response.chats[0].log;
    got.push(...log.entries.map((e) => e.seq));
    after = got.at(-1);
    if (!log.more) break;
  }
  assert.deepEqual(got, expected);
});
test("CHPAGE omissions never erase a valid chat, authoritative removal closes it", async (t) => {
  const { f, a, b, id } = await pair(t);
  const client = chatClient.createChatClient({
    profile: "ana",
    label: "fixture",
    core: exchange,
    store: a.store,
    randomId,
    async request(input) {
      const res = await f.server.handleChatCommand("ana", input, f.namespace);
      if (res.chats && !JSON.parse(input.signed).payload.focus) res.chats = [];
      return res;
    },
  });
  await client.sync();
  assert.equal((await client.chats())[0].state, "ready");
  await client.send(id, "still active");
  await b.client.sync();
  assert.deepEqual(await f.texts(b, id), ["still active"]);
  f.raw.prepare("DELETE FROM chat_members WHERE chat_id=? AND profile_id=?").run(id, "ana");
  await client.sync();
  assert.equal((await client.chats())[0].state, "closed");
});
test("CHPAGE an unavailable log neither closes a membership nor blocks healthy conversations", async (t) => {
  const { f, a, b, id } = await pair(t);
  const other = seed(f, 1);
  f.logs.set(other + ".1", { log: { fetch: async () => new Response("{}", { status: 503 }) } });
  await b.client.send(id, "healthy");
  await assert.rejects(a.client.sync());
  assert.deepEqual(await f.texts(a, id), ["healthy"]);
  assert.equal((await a.client.chats()).find((c) => c.id === id).state, "ready");
});
for (const [timer, days] of [
  ["24h", 1],
  ["7d", 7],
]) {
  test("CHTIME " + timer + " expired read text cannot erase newer unread counts", async (t) => {
    const { a, b, id, f } = await pair(t);
    await a.client.send(id, "old", timer);
    await b.client.sync();
    await b.client.read(id);
    await a.client.send(id, "new");
    await b.client.sync();
    f.clock.offset = days * day;
    const restarted = f.device("ben", b.store);
    const [s] = await restarted.client.chats();
    assert.equal(s.unread, 1);
    assert.equal(s.preview, "new");
    assert.deepEqual(await f.texts(restarted, id), ["new"]);
  });
  test("CHTIME " + timer + " deadline while sealing prevents transport and alerts", async (t) => {
    const { a, id, f } = await pair(t);
    await a.client.write(id, "expires", timer);
    let clock = Date.now();
    const count = f.alerts.length;
    const original = a.store.commit;
    a.store.commit = async (changes) => {
      await original(changes);
      if (
        JSON.parse(new TextDecoder().decode(a.store.values.get("index"))).chats[id].outbox[0]
          ?.sealed
      )
        clock += days * day;
    };
    const client = chatClient.createChatClient({
      profile: "ana",
      label: "fixture",
      core: exchange,
      store: a.store,
      randomId,
      now: () => clock,
      async request(input) {
        assert.notEqual(JSON.parse(input.signed).action, "message");
        return f.server.handleChatCommand("ana", input, f.namespace);
      },
    });
    await client.sync();
    assert.equal((await client.chats())[0].preview, "");
    assert.equal(f.alerts.length, count);
  });
}
test("CHTIME an invitation with no provable age is purged on upgrade", async () => {
  const { ChatLog } = await loadD1Module("lib/server/chat-log.ts");
  const storage = logStorage();
  storage.db.exec(
    "CREATE TABLE places(device TEXT PRIMARY KEY,after INTEGER NOT NULL,welcome TEXT); INSERT INTO places VALUES('old',0,'c2VhbGVk')",
  );
  const log = new ChatLog({ storage });
  assert.equal(log.handle({ action: "read", device: "old", after: 0 }).welcome, null);
});
test("CHTIME revocation during log fetch prevents a page escaping", async (t) => {
  const { a, f, id } = await pair(t);
  const log = f.logs.get(id + ".1").log;
  const read = log.fetch.bind(log);
  log.fetch = async (req) => {
    const res = await read(req);
    f.raw.prepare("UPDATE chat_devices SET revoked_at=? WHERE id=?").run(Date.now(), a.id);
    return res;
  };
  await assert.rejects(page(f, a, {}), (e) => e.code === "CHAT_DEVICE_REVOKED");
});
test("CHTIME sibling revocation during a slow local read never returns prior history", async (t) => {
  const { a, b, id, f } = await pair(t);
  await b.client.send(id, "fixture");
  await a.client.sync();
  const { createChatSession } = await loadD1Module("lib/domain/chat-session.ts");
  const store = a.store;
  store.values.set("enrolled", new TextEncoder().encode("ana"));
  const session = createChatSession({
    account: async () => "first",
    open: async () => ({ ...store, close() {} }),
    core: async () => exchange,
    request: (input) => f.server.handleChatCommand("ana", input, f.namespace),
    randomId,
    label: () => "fixture",
    visible: () => true,
  });
  const exclusive = store.exclusive;
  let pause = false;
  store.exclusive = async (fn) => {
    const result = await exclusive(fn);
    if (pause) session.invalidate("revoked");
    return result;
  };
  await session.start();
  assert.equal(session.snapshot().chats[0].preview, "fixture");
  pause = true;
  assert.equal(await session.read(id, 1, { acknowledge: false }), null);
  assert.equal(session.snapshot().phase, "revoked");
  assert.deepEqual(session.snapshot().chats, []);
});
test("CHPAGE delivery survives restart across 250 items and never crosses generations", async (t) => {
  const { a, b, id, f } = await pair(t);
  for (let n = 1; n <= 250; n++) {
    await a.client.write(id, "queued " + n);
    if (n % 50 === 0) await a.client.sync();
  }
  await b.client.sync();
  await a.client.sync();
  const restarted = f.device("ana", a.store);
  const history = (await restarted.client.history(id, 3)).items.filter(
    (item) => item.kind === "text",
  );
  assert.equal(history.length, 250);
  assert.ok(history.every((item) => item.status === "delivered"));
  f.raw.prepare("UPDATE chats SET generation=2 WHERE id=?").run(id);
  await restarted.client.sync();
  await b.client.sync();
  await restarted.client.sync();
  await restarted.client.send(id, "new generation");
  await restarted.client.sync();
  assert.equal((await restarted.client.history(id, 1)).items.at(-1).status, "sent");
});
test("CHPAGE relay pages stay bounded before a large log reaches the Worker", async (t) => {
  const { f, a, b, id } = await pair(t);
  const { storage, log } = f.logs.get(id + ".1");
  const insert = storage.db.prepare(
    "INSERT INTO entries(kind,sender,id,body,at) VALUES('message',?,NULL,?,?) RETURNING seq",
  );
  const seqs = Array.from(
    { length: 32 },
    () => insert.get(b.id, Buffer.alloc(72000).toString("base64"), Date.now()).seq,
  );
  const first = log.handle({ action: "read", device: a.id, after: seqs[0] - 1 });
  assert.equal(first.more, true);
  assert.ok(Buffer.byteLength(JSON.stringify(first)) <= 2 * 1024 * 1024);
  const second = log.handle({ action: "read", device: a.id, after: first.entries.at(-1).seq });
  assert.equal(second.more, true);
  const third = log.handle({ action: "read", device: a.id, after: second.entries.at(-1).seq });
  assert.equal(third.more, false);
  const pages = [first, second, third];
  // At 96,000 bytes per entry, 15 fit under the 1,500,000 byte body target.
  assert.deepEqual(
    pages.map((p) => p.entries.length),
    [15, 15, 2],
  );
  for (const p of pages) assert.ok(Buffer.byteLength(JSON.stringify(p)) <= 2 * 1024 * 1024);
  assert.deepEqual(
    pages.flatMap((p) => p.entries.map((e) => e.seq)),
    seqs,
  );
});
test("CHTIME idle accepted IDs expire separately at the exact boundary after restart", async (t) => {
  const { ChatLog, CHAT_TTL_MS } = await loadD1Module("lib/server/chat-log.ts");
  const storage = logStorage(),
    start = Date.now();
  const time = t.mock.method(Date, "now", () => start);
  new ChatLog({ storage }).handle({ action: "read", device: "a", after: null });
  const insert = storage.db.prepare("INSERT INTO accepted(sender,id,seq,at) VALUES('a',?,?,?)");
  insert.run("first", 1, start - CHAT_TTL_MS);
  insert.run("last", 2, start - CHAT_TTL_MS + 20);
  const log = new ChatLog({ storage });
  await log.alarm();
  assert.equal(storage.db.prepare("SELECT count(*) AS n FROM accepted").get().n, 1);
  assert.equal(await storage.getAlarm(), start + 20);
  time.mock.mockImplementation(() => start + 20);
  await new ChatLog({ storage }).alarm();
  assert.equal(storage.db.prepare("SELECT count(*) AS n FROM accepted").get().n, 0);
});
test("CHPAGE a failed later page preserves prior state and retry handles moved membership", async (t) => {
  const { f, a, b, id } = await pair(t);
  for (let i = 1; i <= 20; i++) seed(f, i);
  f.raw.prepare("UPDATE chat_members SET joined_at=0 WHERE chat_id=?").run(id);
  let failed = false,
    moved = false;
  const client = chatClient.createChatClient({
    profile: "ana",
    label: "fixture",
    core: exchange,
    store: a.store,
    randomId,
    async request(input) {
      const { action, payload } = JSON.parse(input.signed);
      if (action === "sync" && payload.cursor) {
        if (!failed) {
          failed = true;
          throw new Error("offline");
        }
        if (!moved) {
          moved = true;
          f.raw.prepare("UPDATE chat_members SET joined_at=2 WHERE chat_id=?").run(id);
        }
      }
      return f.server.handleChatCommand("ana", input, f.namespace);
    },
  });
  await assert.rejects(client.sync(), /offline/);
  assert.equal((await client.chats()).find((c) => c.id === id).state, "ready");
  await b.client.send(id, "after page loss");
  await client.sync();
  assert.equal(moved, true);
  assert.deepEqual(await f.texts({ client }, id), ["after page loss"]);
});
