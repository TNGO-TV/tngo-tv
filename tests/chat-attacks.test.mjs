/** What happens when things go wrong, by accident or on purpose. */
import test from "node:test";
import assert from "node:assert/strict";
import { chatClient, chatFixture, exchange } from "./support/chat-fixture.mjs";

const DAY = 24 * 60 * 60 * 1000;
const rejects = (promise, code) => assert.rejects(promise, (error) => error.code === code);

async function pair(f) {
  const ana = await f.enrolled("ana"),
    ben = await f.enrolled("ben");
  const { id: chat } = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.sync();
  await ben.client.sync();
  return { ana, ben, chat };
}
const log = (f) => [...f.logs.values()].at(-1).storage.db;

test("junk from the server never blocks the messages after it", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  await ana.client.send(chat, "one");
  const add = (kind, body) =>
    log(f)
      .prepare("INSERT INTO entries(kind,sender,id,body,at) VALUES(?,?,NULL,?,?)")
      .run(kind, ana.id, body, Date.now());
  add("message", "AAAA");
  add("message", Buffer.alloc(4000, 7).toString("base64"));
  await ana.client.send(chat, "two");
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["one", "two"]);
  assert.deepEqual(await f.notices(ben, chat), ["Some messages can't be opened."]);
});

test("a false change of keys can't be forced in, and the chat recovers", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  log(f)
    .prepare("INSERT INTO entries(kind,sender,id,body,at) VALUES('change',?,NULL,'AAAA',?)")
    .run(ana.id, Date.now());
  await ben.client.sync();
  await ana.client.sync();
  await ben.client.send(chat, "still private");
  await ana.client.sync();
  assert.deepEqual(await f.texts(ana, chat), ["still private"]);
});

test("a device away for weeks keeps its history, is told what it missed, and goes on", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  await ana.client.send(chat, "before the trip");
  await ben.client.sync();
  await ana.client.send(chat, "missed");
  log(f).exec(`UPDATE entries SET at=at-${20 * DAY}`);
  await [...f.logs.values()].at(-1).log.alarm();
  f.clock.offset = 40 * DAY;
  // The signature's time is checked against the server's clock, so move only ours back.
  f.clock.offset = 0;
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["before the trip"]);
  assert.deepEqual(await f.notices(ben, chat), [
    "This device was away too long to receive some messages.",
  ]);
  await ben.client.send(chat, "back");
  await ana.client.sync();
  await ana.client.send(chat, "welcome back");
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["before the trip", "back", "welcome back"]);
});

test("a stolen copy of a device opens nothing sent after the real one renews its keys", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const thief = ben.store.copy();
  // A day later the device renews its keys on its own.
  const index = JSON.parse(new TextDecoder().decode(ben.store.values.get("index")));
  index.chats[chat].renewedAt = 1;
  ben.store.values.set("index", new TextEncoder().encode(JSON.stringify(index)));
  await ben.client.sync();
  await ana.client.sync();
  await ana.client.send(chat, "after the theft");
  const entries = log(f).prepare("SELECT body FROM entries ORDER BY seq").all();
  assert.ok(entries.length >= 1);
  const key = "group:" + chat + ".1";
  const { result } = chatClient.chatOutput(
    exchange(
      chatClient.chatInput(thief.get("device"), thief.get(key), {
        do: "process",
        messages: entries.map((entry) => entry.body),
        gone: [],
      }),
    ),
  );
  assert.ok(result.results.every((item) => item.type === "error"));
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["after the theft"]);
});

test("putting an old backup on a device never reuses keys and the chat goes on", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const backup = ben.store.copy();
  await ben.client.send(chat, "one");
  await ana.client.sync();
  await ana.client.send(chat, "two");
  await ben.client.sync();
  ben.store.restore(backup);
  await ben.client.sync();
  await ben.client.send(chat, "three");
  await ana.client.sync();
  await ana.client.send(chat, "four");
  await ben.client.sync();
  assert.ok((await f.texts(ana, chat)).includes("three"));
  assert.ok((await f.texts(ben, chat)).includes("four"));
});

test("a backup taken between two sends is noticed too", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  await ben.client.send(chat, "one");
  const backup = ben.store.copy();
  await ben.client.send(chat, "two");
  ben.store.restore(backup);
  await ben.client.send(chat, "three");
  await ana.client.sync();
  assert.deepEqual(await f.texts(ana, chat), ["one", "two", "three"]);
});

test("a lost answer or a full disk never loses or doubles a message", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  ana.net.after = (action) => {
    if (action !== "message") return;
    ana.net.after = null;
    throw new Error("answer lost");
  };
  await assert.rejects(ana.client.send(chat, "once"));
  assert.equal((await ana.client.history(chat)).items.at(-1).status, "sending");
  await ana.client.sync();
  assert.equal((await ana.client.history(chat)).items.at(-1).status, "sent");
  ben.store.failNext = true;
  await assert.rejects(ben.client.sync());
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["once"]);
  await ben.client.sync();
  await ana.client.sync();
  assert.equal((await ana.client.history(chat)).items.at(-1).status, "delivered");
});

test("the server can't swap in keys of its own for an invited person", async (t) => {
  const f = await chatFixture(t);
  const ana = await f.enrolled("ana");
  await f.enrolled("ben");
  await f.enrolled("cat");
  // Ben's stored invitations are replaced by Cat's.
  f.raw.exec("DROP INDEX chat_key_packages_last");
  const ids = f.raw.prepare("SELECT id,profile_id FROM chat_devices").all();
  const [ben, cat] = ["ben", "cat"].map((who) => ids.find((d) => d.profile_id === who).id);
  f.raw.prepare("DELETE FROM chat_key_packages WHERE device_id=?").run(ben);
  f.raw.prepare("UPDATE chat_key_packages SET device_id=? WHERE device_id=?").run(ben, cat);
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);
  assert.equal(chat.state, "waiting");
  await ana.client.send(chat.id, "for ben only");
  assert.equal(log(f).prepare("SELECT count(*) n FROM entries WHERE kind='message'").get().n, 0);
});

test("requests are refused unless the right device signed them, just now", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const send = (profile, input) => f.server.handleChatCommand(profile, input, f.namespace);
  const sign = (d, text) =>
    chatClient.chatOutput(
      exchange(
        chatClient.chatInput(d.store.values.get("device"), new Uint8Array(), {
          do: "sign",
          text,
        }),
      ),
    ).result.signature;
  const command = (d, over = {}, action = "rooms", payload = {}) => {
    const signed = JSON.stringify({ device: d.id, at: Date.now(), action, payload, ...over });
    return { device: d.id, signed, signature: sign(d, signed) };
  };
  await send("ana", command(ana));
  await rejects(send("ben", command(ana)), "CHAT_DEVICE_REQUIRED");
  await rejects(send("ana", { ...command(ana), device: ben.id }), "CHAT_DEVICE_REQUIRED");
  await rejects(send("ana", command(ana, { at: Date.now() - 10 * 60_000 })), "CHAT_CLOCK");
  await rejects(send("ana", command(ana, { device: ben.id })), "CHAT_INVALID");
  const altered = command(ana);
  altered.signed = altered.signed.replace("rooms", "syncs");
  await rejects(send("ana", altered), "CHAT_SIGNATURE");
  const place = { chat, generation: 1 };
  const cat = await f.enrolled("cat");
  for (const [action, payload] of [
    ["info", place],
    ["claim", { ...place, devices: [ben.id] }],
    ["message", { ...place, epoch: 1, id: "x", body: "AAAA" }],
    [
      "change",
      { ...place, epoch: 1, change: "AAAA", info: "AAAA", added: [], removed: [], joining: true },
    ],
    ["add", { chat, profile: "cat" }],
    ["renew", { chat, generation: 1 }],
  ])
    await rejects(send("cat", command(cat, {}, action, payload)), "CHAT_MEMBERSHIP_REQUIRED");
  // A device can't drop someone else's from delivery either.
  const removal = { ...place, epoch: 1, change: "AAAA", info: "AAAA", added: [], joining: false };
  await rejects(
    send("ben", command(ben, {}, "change", { ...removal, removed: [ana.id] })),
    "CHAT_OWNER_REQUIRED",
  );
});

test("the server turns away keys that aren't quantum-safe", async (t) => {
  const f = await chatFixture(t);
  const ana = await f.enrolled("ana");
  const ordinary = Buffer.concat([Buffer.from([0, 1, 0, 5, 0, 1, 0, 3]), Buffer.alloc(4000)]);
  const text = ordinary.toString("base64");
  const signed = JSON.stringify({
    device: ana.id,
    at: Date.now(),
    action: "packages",
    payload: { one_time: [], last_resort: text },
  });
  const { result } = chatClient.chatOutput(
    exchange(
      chatClient.chatInput(ana.store.values.get("device"), new Uint8Array(), {
        do: "sign",
        text: signed,
      }),
    ),
  );
  await rejects(
    f.server.handleChatCommand(
      "ana",
      { device: ana.id, signed, signature: result.signature },
      f.namespace,
    ),
    "CHAT_SUITE",
  );
});

test("blocking someone ends the chat for both", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  f.raw.prepare("INSERT INTO social_blocks VALUES('ana','ben','2026-12-22')").run();
  await ben.client.sync();
  assert.equal((await ben.client.chats())[0].state, "closed");
  await rejects(ben.client.send(chat, "hello?"), "CHAT_MEMBERSHIP_REQUIRED");
  await ana.client.sync();
  assert.equal((await ana.client.chats())[0].state, "closed");
});

test("moving a chat to fresh encryption loses no message", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  await ana.client.send(chat, "old standard");
  f.raw.exec("UPDATE chats SET generation=2");
  await ana.client.sync();
  await ana.client.send(chat, "new standard");
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["old standard", "new standard"]);
  await ben.client.send(chat, "both here");
  await ana.client.sync();
  assert.deepEqual(await f.texts(ana, chat), ["old standard", "new standard", "both here"]);
  assert.deepEqual([...f.logs.keys()], [chat + ".1", chat + ".2"]);
});

/** Random use by several devices at once, on a network and disks that fail. The
 * order is fixed by the seed, so a failure can be run again. */
for (const seed of [1, 2, 3, 4])
  test("everyone ends up with the same messages after chaos, seed " + seed, async (t) => {
    let state = seed * 2654435761;
    const random = (n) => {
      state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
      return state % n;
    };
    const f = await chatFixture(t);
    const ana = await f.enrolled("ana"),
      ben = await f.enrolled("ben"),
      cat = await f.enrolled("cat");
    const { id } = await ana.client.create("Team", "squad", ["ben", "cat"], null);
    const all = [ana, ben, cat];
    for (const d of [...all, ...all]) await d.client.sync();
    let faults = true;
    for (const d of all) {
      d.net.before = () => {
        if (faults && random(12) === 0) throw new Error("no connection");
      };
      d.net.after = () => {
        if (faults && random(12) === 0) throw new Error("answer lost");
      };
    }
    const sent = [];
    for (let step = 0; step < 90; step++) {
      const d = all[random(all.length)];
      if (random(15) === 0) d.store.failNext = true;
      const action = random(10);
      try {
        if (action < 5) {
          const text = `${d.profile} ${step}`;
          await d.client.send(id, text).finally(async () => {
            if ((await f.texts(d, id)).includes(text)) sent.push(text);
          });
        } else if (action === 5 && all.length < 6) {
          const extra = await f.enrolled(["ana", "ben", "cat"][random(3)]);
          Object.assign(extra.net, d.net);
          all.push(extra);
        } else if (action === 6) await Promise.all(all.map((x) => x.client.sync().catch(() => {})));
        else await d.client.sync();
      } catch {
        // Expected: the point is what remains afterwards.
      }
    }
    assert.ok(sent.length > 20);
    faults = false;
    for (const d of all) d.store.failNext = false;
    for (let round = 0; round < 4; round++) for (const d of all) await d.client.sync();
    const first = all.slice(0, 3);
    for (const d of first) {
      const texts = await f.texts(d, id);
      assert.equal(new Set(texts).size, texts.length, "no message twice");
      assert.deepEqual([...texts].sort(), [...sent].sort(), d.profile + " has every message");
    }
    for (const d of all) {
      const mine = (await d.client.history(id, 50)).items.filter((i) => i.profile === d.profile);
      assert.ok(mine.every((item) => item.status !== "sending"));
      await d.client.send(id, "end " + d.id.slice(0, 6));
    }
    for (const d of all) await d.client.sync();
    for (const d of all)
      assert.equal((await f.texts(d, id)).filter((x) => x.startsWith("end")).length, all.length);
  });
