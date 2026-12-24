import test from "node:test";
import assert from "node:assert/strict";
import { chatFixture } from "./support/chat-fixture.mjs";

const rejects = (promise, code) => assert.rejects(promise, (error) => error.code === code);

async function pair(f) {
  const ana = await f.enrolled("ana"),
    ben = await f.enrolled("ben");
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.sync();
  return { ana, ben, chat: chat.id };
}

test("two people talk both ways, and nothing readable reaches the server", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  await ana.client.send(chat, "tomato secret one");
  await ben.client.sync();
  await ben.client.send(chat, "tomato secret two");
  await ana.client.sync();
  assert.deepEqual(await f.texts(ana, chat), ["tomato secret one", "tomato secret two"]);
  assert.deepEqual(await f.texts(ben, chat), ["tomato secret one", "tomato secret two"]);
  assert.ok(f.seen.length > 5);
  const encoded = Buffer.from("tomato secret").toString("base64").slice(0, 16);
  for (const wire of f.seen) assert.ok(!wire.includes("tomato") && !wire.includes(encoded));
  for (const { storage } of f.logs.values())
    assert.ok(
      !JSON.stringify(storage.db.prepare("SELECT * FROM entries").all()).includes("tomato"),
    );
});

test("a message is delivered only once every device of the other person has it", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const tablet = await f.enrolled("ben");
  await tablet.client.sync();
  await ana.client.sync();
  await ana.client.send(chat, "hello");
  const status = async () => (await ana.client.history(chat)).items.at(-1).status;
  assert.equal(await status(), "sent");
  await ben.client.sync();
  await ana.client.sync();
  assert.equal(await status(), "sent");
  await tablet.client.sync();
  await ana.client.sync();
  assert.equal(await status(), "delivered");
  // Delivered to all means deleted from the server.
  await ana.client.sync();
  const [{ storage }] = f.logs.values();
  assert.equal(storage.db.prepare("SELECT count(*) n FROM entries").get().n, 0);
});

test("someone who hasn't opened chat yet gets the messages when they do", async (t) => {
  const f = await chatFixture(t);
  const ana = await f.enrolled("ana");
  const chat = await ana.client.create("Ben", "dm", ["ben"], null);
  assert.equal(chat.state, "waiting");
  await ana.client.send(chat.id, "see you there");
  assert.equal((await ana.client.history(chat.id)).items.at(-1).status, "waiting");
  const ben = await f.enrolled("ben");
  await ben.client.sync();
  await ana.client.sync();
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat.id), ["see you there"]);
});

test("a group: adding, removing, and who can read what", async (t) => {
  const f = await chatFixture(t);
  const ana = await f.enrolled("ana"),
    ben = await f.enrolled("ben"),
    cat = await f.enrolled("cat");
  const { id } = await ana.client.create("Team", "squad", ["ben"], null);
  await ben.client.sync();
  await ana.client.send(id, "before cat");
  await ben.client.sync();
  await rejects(ben.client.add(id, "cat"), "CHAT_OWNER_REQUIRED");
  await ana.client.add(id, "cat");
  for (const d of [cat, ben, ana]) await d.client.sync();
  await ben.client.send(id, "hi cat");
  await cat.client.sync();
  assert.deepEqual(await f.texts(cat, id), ["hi cat"]);
  await ana.client.remove(id, "cat");
  await ben.client.sync();
  await ana.client.send(id, "without cat");
  await ben.client.sync();
  await cat.client.sync();
  assert.deepEqual(await f.texts(cat, id), ["hi cat"]);
  assert.equal((await cat.client.chats())[0].state, "closed");
  assert.deepEqual(await f.texts(ben, id), ["before cat", "hi cat", "without cat"]);
});

test("a public room: anyone joins, reads from then on, and can leave", async (t) => {
  const f = await chatFixture(t);
  const ana = await f.enrolled("ana"),
    ben = await f.enrolled("ben");
  const room = await ana.client.create("Expo", "public", [], "expo");
  await ana.client.send(room.id, "first");
  const same = await ben.client.create("Expo", "public", [], "expo");
  assert.equal(same.id, room.id);
  await ana.client.sync();
  await ana.client.send(room.id, "welcome ben");
  await ben.client.sync();
  assert.ok((await f.texts(ben, room.id)).includes("welcome ben"));
  await ben.client.leave(room.id);
  await ana.client.sync();
  assert.equal((await ben.client.chats())[0].state, "closed");
  const [{ storage }] = f.logs.values();
  assert.equal(storage.db.prepare("SELECT count(*) n FROM places").get().n, 1);
});

test("a second device joins by itself and others are told", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const tablet = await f.enrolled("ben");
  await tablet.client.sync();
  await ana.client.sync();
  await ben.client.sync();
  await ana.client.send(chat, "to both");
  await ben.client.sync();
  await tablet.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["to both"]);
  assert.deepEqual(await f.texts(tablet, chat), ["to both"]);
  assert.deepEqual(await f.notices(ana, chat), ["ben is using a new device."]);
  assert.deepEqual(await f.notices(ben, chat), ["A new device was added to your account."]);
  await tablet.client.send(chat, "from the tablet");
  await ben.client.sync();
  const mine = (await ben.client.history(chat)).items.at(-1);
  assert.deepEqual([mine.body, mine.profile], ["from the tablet", "ben"]);
});

test("a compared safety code stops messages when that person's devices change", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const code = await ana.client.safetyCode(chat, "ben");
  assert.match(code, /^(\d{5} ){11}\d{5}$/);
  assert.equal(code, await ben.client.safetyCode(chat, "ana"));
  await ana.client.verify(chat, "ben", code);
  assert.deepEqual((await ana.client.chats())[0].verified, ["ben"]);
  const other = await f.enrolled("ben");
  await other.client.sync();
  await ana.client.sync();
  assert.equal((await ana.client.chats())[0].state, "confirm");
  await rejects(ana.client.send(chat, "private"), "CHAT_CONFIRM_REQUIRED");
  await rejects(ana.client.verify(chat, "ben", code), "CHAT_CODE_CHANGED");
  await ana.client.verify(chat, "ben", await ana.client.safetyCode(chat, "ben"));
  await ana.client.send(chat, "private");
  await other.client.sync();
  assert.deepEqual(await f.texts(other, chat), ["private"]);
});

test("switching off a device ends its access at once and for good", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const lost = await f.enrolled("ben");
  await lost.client.sync();
  await ana.client.sync();
  await ben.client.sync();
  assert.equal(ben.client.devices().length, 2);
  await ben.client.revoke(lost.id);
  await ana.client.sync();
  await ana.client.send(chat, "not for the lost phone");
  await rejects(lost.client.sync(), "CHAT_DEVICE_REQUIRED");
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["not for the lost phone"]);
  assert.equal((await ana.client.chats())[0].devices.length, 2);
  await rejects(lost.client.enroll(), "CHAT_DEVICE_REVOKED");
});

test("disappearing messages are removed from every device", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  await ana.client.send(chat, "gone tomorrow", "24h");
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["gone tomorrow"]);
  f.clock.offset = 25 * 60 * 60 * 1000;
  assert.deepEqual(await f.texts(ana, chat), []);
  assert.deepEqual(await f.texts(ben, chat), []);
  assert.equal((await ben.client.chats())[0].preview, "");
});

test("history has no limit and old pages can be read back", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  for (let n = 0; n < 250; n++) await ana.client.send(chat, "message " + n);
  await ben.client.sync();
  const page = await ben.client.history(chat, 1);
  assert.equal(page.items.at(-1).body, "message 249");
  assert.equal(page.more, true);
  const all = await f.texts(ben, chat);
  assert.deepEqual(
    all,
    Array.from({ length: 250 }, (_, n) => "message " + n),
  );
});

test("a report carries one message, only with consent, about someone in the chat", async (t) => {
  const f = await chatFixture(t);
  const ana = await f.enrolled("ana"),
    ben = await f.enrolled("ben");
  await f.enrolled("cat");
  const { id: chat } = await ana.client.create("Ben", "dm", ["ben"], null);
  await ben.client.sync();
  await ana.client.send(chat, "nasty words");
  await ben.client.sync();
  const [message] = (await ben.client.history(chat)).items.filter((item) => item.kind === "text");
  const social = await f.load("lib/server/social-messages.ts", {
    socialLimit: async () => {},
    id: () => "report-1",
    now: () => "2026-12-22",
    getSocialFlare: async () => null,
    chatDetails: f.server.chatDetails,
  });
  const report = {
    targetId: "ana",
    groupId: chat,
    messageId: message.id,
    reason: "Harassment",
    excerpt: message.body,
    details: "please look",
    consent: true,
  };
  const refused = (who, change, status) =>
    assert.rejects(
      social.reportEncryptedMessage(who, { ...report, ...change }),
      (error) => error.status === status,
    );
  await refused("ben", { consent: false }, 400);
  await refused("ben", { targetId: "cat" }, 404);
  await refused("cat", {}, 403);
  await social.reportEncryptedMessage("ben", report);
  const row = f.raw.prepare("SELECT * FROM social_reports WHERE id='report-1'").get();
  assert.equal(row.reporter_id, "ben");
  assert.equal(row.target_profile_id, "ana");
  assert.match(row.details, /Reported message: nasty words/);
  assert.match(row.details, /please look/);
});

test("deleting an account clears its chats, devices and stored log at once", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const cat = await f.enrolled("cat");
  const own = await ana.client.create("Ana's team", "squad", ["ben"], null);
  const other = await cat.client.create("Cat's team", "squad", ["ana", "ben"], null);
  for (const d of [ana, ben, cat]) await d.client.sync();
  await ana.client.send(chat, "kept by ben");
  await ben.client.sync();
  // One chat has moved to fresh encryption, so it has an older log as well.
  f.raw.prepare("UPDATE chats SET generation=2 WHERE id=?").run(own.id);
  await ana.client.sync();
  await ana.client.send(own.id, "never delivered");
  assert.ok(f.logs.has(own.id + ".1") && f.logs.has(own.id + ".2"));

  await f.server.eraseChats("ana", f.namespace);
  await f.server.eraseChats("ana", f.namespace);
  assert.deepEqual(
    f.raw
      .prepare("SELECT id FROM chats")
      .all()
      .map(({ id }) => id),
    [other.id],
  );
  const count = (table) =>
    f.raw.prepare(`SELECT count(*) n FROM ${table} WHERE profile_id='ana'`).get().n;
  assert.equal(count("chat_devices"), 0);
  assert.equal(count("chat_members"), 0);
  for (const [name, { storage }] of f.logs)
    if (!name.startsWith(other.id))
      for (const table of ["chat", "places", "entries", "accepted"])
        assert.equal(storage.db.prepare(`SELECT count(*) n FROM ${table}`).get().n, 0, name);

  // Ben keeps what he received, and the group that wasn't Ana's goes on.
  await ben.client.sync();
  assert.deepEqual(await f.texts(ben, chat), ["kept by ben"]);
  await cat.client.sync();
  await cat.client.send(other.id, "just us now");
  await ben.client.sync();
  assert.ok((await f.texts(ben, other.id)).includes("just us now"));
});

test("a message alerts everyone else once, until they have picked it up", async (t) => {
  const f = await chatFixture(t);
  const { ana, ben, chat } = await pair(f);
  const tablet = await f.enrolled("ben");
  await tablet.client.sync();
  await ana.client.sync();
  await tablet.client.sync();
  assert.deepEqual(f.alerts, []);
  await ana.client.send(chat, "one");
  await ana.client.send(chat, "two");
  assert.deepEqual(f.alerts, [["ben", "message"]]);
  // Read on one device is read; the tablet in a drawer doesn't silence the phone.
  await ben.client.sync();
  await ben.client.sync();
  await ana.client.send(chat, "three");
  assert.equal(f.alerts.length, 2);
  // Left unread for a while, the next message is worth a new alert.
  const [{ storage }] = f.logs.values();
  storage.db.exec("UPDATE entries SET at=at-6*60*1000");
  await ana.client.send(chat, "four");
  assert.equal(f.alerts.length, 3);
  await ben.client.sync();
  await ben.client.send(chat, "answer");
  assert.deepEqual(f.alerts.at(-1), ["ana", "message"]);
  assert.equal(f.alerts.length, 4);
});

test("an answer lost on the way doesn't alert twice, and an event room alerts nobody", async (t) => {
  const f = await chatFixture(t);
  const { ana, chat } = await pair(f);
  ana.net.after = (action) => {
    if (action === "message") throw new Error("offline");
  };
  await ana.client.send(chat, "once").catch(() => {});
  ana.net.after = null;
  await ana.client.sync();
  assert.deepEqual(f.alerts, [["ben", "message"]]);
  const room = await ana.client.create("Expo", "public", [], "expo");
  const cat = await f.enrolled("cat");
  await cat.client.create("Expo", "public", [], "expo");
  await ana.client.sync();
  await ana.client.send(room.id, "hello room");
  assert.equal(f.alerts.length, 1);
});
