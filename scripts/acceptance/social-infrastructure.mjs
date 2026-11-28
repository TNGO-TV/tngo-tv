import assert from "node:assert/strict";
import { build } from "esbuild";
import { createWorker, scriptManifest, textBindings } from "../../tests/support/miniflare.mjs";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
const root = process.cwd(),
  evidence = resolve(root, "docs/testing/evidence/SOCIAL-INFRASTRUCTURE");
await mkdir(evidence, { recursive: true });
await mkdir(resolve(root, ".sites-runtime"), { recursive: true });
const scratch = await mkdtemp(resolve(root, ".sites-runtime/social-prototype-")),
  key = crypto.randomUUID(),
  publishKey = crypto.randomUUID();
const bundle = await build({
  entryPoints: ["prototypes/social/room.ts"],
  bundle: true,
  format: "esm",
  platform: "neutral",
  external: ["cloudflare:workers"],
  write: false,
});
const config = {
  manifest: scriptManifest(bundle.outputFiles[0].text),
  compatibilityDate: "2026-05-22",
  exports: { PrototypeRoom: { type: "durable-object", storage: "sqlite" } },
  env: {
    ROOMS: { type: "durable-object", worker: "", exportName: "PrototypeRoom" },
    DB: { type: "d1", id: "prototype-social" },
    ...textBindings({
      LOCAL_PROTOTYPE_ONLY: "true",
      PROTOTYPE_KEY: key,
      PROTOTYPE_PUBLISH_KEY: publishKey,
    }),
  },
};
const options = { resourcePersistencePath: scratch };
let mf = createWorker(config, options);
const sockets = [],
  checks = [],
  latency = [];
const headers = { authorization: `Bearer ${key}` };
const call = (room, init = {}) =>
  mf.dispatchFetch(`http://prototype.local/rooms/${room}`, {
    ...init,
    headers: { ...headers, ...init.headers },
  });
const publish = (room, data) =>
  call(room, {
    method: "POST",
    headers: { authorization: `Bearer ${publishKey}` },
    body: JSON.stringify(data),
  });
const history = async (room, after = 0) => (await call(room + `?history=1&after=${after}`)).json();
const percentile = (numbers, p) =>
  [...numbers].sort((a, b) => a - b)[Math.min(numbers.length - 1, Math.floor(numbers.length * p))];
async function connect(room) {
  const response = await call(room, { headers: { upgrade: "websocket" } });
  assert.equal(response.status, 101);
  const ws = response.webSocket;
  assert.ok(ws);
  ws.accept();
  sockets.push(ws);
  return ws;
}
function next(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeEventListener("message", onMessage);
      reject(Error("Delivery timed out"));
    }, 10000);
    function onMessage(event) {
      clearTimeout(timer);
      socket.removeEventListener("message", onMessage);
      resolve(JSON.parse(event.data));
    }
    socket.addEventListener("message", onMessage);
  });
}
try {
  assert.equal((await mf.dispatchFetch("http://prototype.local/rooms/a")).status, 401);
  assert.equal((await mf.dispatchFetch("http://tngo.tv/rooms/a", { headers })).status, 404);
  assert.equal(
    (
      await call("a", {
        method: "POST",
        headers: { "x-prototype-publisher": "approved" },
        body: "{}",
      })
    ).status,
    403,
  );
  checks.push("local guard and publisher boundary");
  const a = await connect("a"),
    b = await connect("a");
  const waits = [next(a), next(b)];
  assert.equal(
    (await publish("a", { id: "first", kind: "message", body: "Approved fixture message" })).status,
    200,
  );
  assert.deepEqual(
    (await Promise.all(waits)).map((e) => e.seq),
    [1, 1],
  );
  assert.equal((await history("other")).events.length, 0);
  assert.equal(
    (
      await (
        await publish("a", { id: "first", kind: "message", body: "Approved fixture message" })
      ).json()
    ).duplicate,
    true,
  );
  assert.equal((await publish("a", { id: "first", kind: "message", body: "Changed" })).status, 409);
  assert.equal((await history("a")).events.length, 1);
  checks.push("ordered broadcast, room isolation and deduplication");
  const denied = next(a);
  a.send("unapproved message");
  assert.equal((await denied).error, "READ_ONLY_TRANSPORT");
  assert.equal((await history("a")).events.length, 1);
  checks.push("socket cannot publish");
  const removals = [next(a), next(b)];
  await publish("a", { id: "remove-first", kind: "removed", target: "first" });
  assert.ok((await Promise.all(removals)).every((e) => e.kind === "removed"));
  assert.equal((await history("a")).events[0].body, null);
  assert.equal((await history("a", 1)).events[0].kind, "removed");
  checks.push("removal reaches clients and redacts reconnect history");
  for (const ws of sockets) ws.close();
  await mf.dispose();
  mf = createWorker(config, options);
  assert.equal((await history("a")).events.length, 2);
  assert.equal((await history("a")).events[0].body, null);
  checks.push("durable history survives runtime restart");
  console.log("Functional transport checks passed.");
  for (const count of [100, 1000]) {
    const clients = [];
    for (let i = 0; i < count; i++) clients.push(await connect("load-" + count));
    const timings = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      const received = clients.map((ws) => next(ws));
      await publish("load-" + count, {
        id: "event-" + i,
        kind: "message",
        body: "Local load fixture",
      });
      const events = await Promise.all(received);
      assert.ok(events.every((e) => e.id === "event-" + i));
      timings.push(performance.now() - start);
    }
    latency.push({
      connections: count,
      messages: 5,
      expectedDeliveries: count * 5,
      observedDeliveries: count * 5,
      p50AllRecipientsMs: percentile(timings, 0.5),
      p95AllRecipientsMs: percentile(timings, 0.95),
    });
    for (const ws of clients) ws.close();
    console.log(`Delivered five events to ${count} clients.`);
  }
  const db = await mf.getD1Database("DB");
  await db.exec(await readFile("prototypes/social/feed.sql", "utf8"));
  const seedStart = performance.now();
  for (let batch = 0; batch < 20; batch++) {
    await db.batch(
      Array.from({ length: 100 }, (_, i) => {
        const n = batch * 100 + i;
        return db.prepare("INSERT INTO members(id) VALUES (?)").bind(n);
      }),
    );
  }
  for (let batch = 0; batch < 200; batch++) {
    await db.batch(
      Array.from({ length: 100 }, (_, i) => {
        const n = batch * 100 + i;
        return db
          .prepare("INSERT INTO posts(id,author_id,created_at,published) VALUES (?,?,?,?)")
          .bind(n, n % 2000, n, n % 10 === 0 ? 0 : 1);
      }),
    );
  }
  for (let batch = 0; batch < 200; batch++) {
    await db.batch(
      Array.from({ length: 100 }, (_, i) => {
        const n = batch * 100 + i;
        return db
          .prepare("INSERT INTO follows(follower_id,author_id) VALUES (?,?)")
          .bind(Math.floor(n / 100), (Math.floor(n / 100) + (n % 100) + 1) % 2000);
      }),
    );
  }
  await db.prepare("INSERT INTO blocks(blocker_id,blocked_id) VALUES (0,99),(98,0)").run();
  const query = await readFile("prototypes/social/feed-query.sql", "utf8");
  const unfiltered = (
    await db
      .prepare(
        "SELECT p.author_id FROM follows f JOIN posts p ON p.author_id=f.author_id WHERE f.follower_id=0 AND p.published=1 ORDER BY p.id DESC LIMIT 20",
      )
      .all()
  ).results;
  assert.ok(
    unfiltered.some((p) => p.author_id === 99) && unfiltered.some((p) => p.author_id === 98),
  );
  const times = [];
  let first;
  for (let i = 0; i < 50; i++) {
    const start = performance.now();
    const result = await db.prepare(query).bind(0, 20001, 0, 0).all();
    times.push(performance.now() - start);
    first ??= result.results;
  }
  assert.equal(first.length, 20);
  assert.ok(first.every((p) => p.author_id !== 99 && p.author_id !== 98 && p.published === 1));
  const second = (await db.prepare(query).bind(0, first.at(-1).id, 0, 0).all()).results;
  assert.equal(second.length, 20);
  assert.ok(second.every((p) => p.id < first.at(-1).id));
  const plans = (
    await db
      .prepare("EXPLAIN QUERY PLAN " + query)
      .bind(0, 20001, 0, 0)
      .all()
  ).results;
  const database = {
    members: 2000,
    posts: 20000,
    follows: 20000,
    queries: 50,
    seedAndQueryMs: performance.now() - seedStart,
    p50Ms: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    plans,
    checks: ["published only", "blocked author excluded", "keyset pagination"],
  };
  checks.push("local D1 feed filtering and pagination");
  await writeFile(
    resolve(evidence, "prototype.json"),
    JSON.stringify(
      {
        scope:
          "Local Miniflare/workerd only; synthetic records and fixture credentials; no cloud capacity or production identity claims",
        checks,
        chat: latency,
        database,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({
      passed: true,
      checks,
      chat: latency,
      database: { p50Ms: database.p50Ms, p95Ms: database.p95Ms },
    }),
  );
} finally {
  for (const ws of sockets) {
    try {
      ws.close();
    } catch {}
  }
  await mf.dispose();
}
