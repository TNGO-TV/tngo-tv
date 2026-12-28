import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
async function setup() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(await readFile("drizzle/0141_watch_film_progress.sql", "utf8"));
  raw.exec(await readFile("drizzle/0215_watch_time_sessions.sql", "utf8"));
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return { meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } };
    }
  }
  let tail = Promise.resolve();
  const db = {
      prepare: (sql) => new Statement(sql),
      batch(statements) {
        const task = tail.then(async () => {
          raw.exec("BEGIN");
          try {
            const results = [];
            for (const stmt of statements) results.push(await stmt.run());
            raw.exec("COMMIT");
            return results;
          } catch (err) {
            raw.exec("ROLLBACK");
            throw err;
          }
        });
        tail = task.catch(() => {});
        return task;
      },
    },
    domain = await load("lib/domain/social.ts");
  const films = new Map([
    ["film", { id: "film", title: "", shortForm: false, durationMs: 100000 }],
    ["story", { id: "story", shortForm: true, durationMs: 10000 }],
  ]);
  const service = await load("lib/server/watch-progress.ts", {
    ...domain,
    getD1: () => db,
    getPublicWatchFilm: async (id) => films.get(id) ?? null,
  });
  return { raw, db, service, films };
}
const progress = (position = 20000, offset = 0) => ({
  positionMs: position,
  durationMs: 100000,
  occurredAt: new Date(Date.now() + offset).toISOString(),
});
test("Continue watching is scoped, resumes incomplete films and rechecks publication", async () => {
  const f = await setup();
  try {
    await f.service.saveWatchProgress("a", "film", progress());
    assert.equal((await f.service.readWatchProgress("a")).items.length, 1);
    assert.equal((await f.service.readWatchProgress("b")).items.length, 0);
    assert.equal((await f.service.readWatchProgress("a", "film")).positionMs, 20000);
    f.films.delete("film");
    assert.equal((await f.service.readWatchProgress("a")).items.length, 0);
    await assert.rejects(f.service.readWatchProgress("a", "film"), (e) => e.status === 404);
    await assert.rejects(
      f.service.saveWatchProgress("a", "story", progress(1000)),
      (e) => e.status === 404,
    );
  } finally {
    f.raw.close();
  }
});
test("Progress rejects malformed/future positions, ignores stale events and removes completed films from Continue", async () => {
  const f = await setup();
  try {
    const newer = progress(40000);
    await f.service.saveWatchProgress("a", "film", newer);
    await f.service.saveWatchProgress("a", "film", {
      ...progress(10000),
      occurredAt: new Date(Date.parse(newer.occurredAt) - 1000).toISOString(),
    });
    assert.equal((await f.service.readWatchProgress("a", "film")).positionMs, 40000);
    await assert.rejects(
      f.service.saveWatchProgress("a", "film", progress(-1)),
      (e) => e.code === "INVALID_PROGRESS",
    );
    await assert.rejects(
      f.service.saveWatchProgress("a", "film", progress(1000, 600000)),
      (e) => e.code === "INVALID_PROGRESS",
    );
    await f.service.saveWatchProgress("a", "film", progress(99000, 100));
    assert.equal((await f.service.readWatchProgress("a")).items.length, 0);
    assert.equal((await f.service.readWatchProgress("a", "film")).positionMs, 0);
  } finally {
    f.raw.close();
  }
});
test("Watch time is credited against the server clock, per session and film", async (t) => {
  const f = await setup();
  let now = Date.parse("2026-12-06T12:00:00.000Z");
  t.mock.method(Date, "now", () => now);
  const beat = (watchedMs, session = "session_aaaaaaaaaaaaaaaa", film = "film") =>
    f.service.saveWatchProgress("a", film, {
      ...progress(20000),
      session,
      watchedMs,
    });
  try {
    // The first heartbeat only opens the session.
    assert.deepEqual(await beat(15000), { ok: true, creditedMs: 0 });
    now += 15000;
    assert.deepEqual(await beat(15000), { ok: true, creditedMs: 15000 });
    // A client claiming more than elapsed gets the elapsed time plus slack, not its claim.
    now += 5000;
    assert.deepEqual(await beat(60000), { ok: true, creditedMs: 7000 });
    // One beat never credits more than a minute, however long the gap.
    now += 10 * 60000;
    assert.deepEqual(await beat(600000), { ok: true, creditedMs: 60000 });
    // A session cannot be moved to another film.
    now += 15000;
    await assert.rejects(beat(15000, "session_aaaaaaaaaaaaaaaa", "other"), (e) => e.status === 404);
    f.films.set("other", { id: "other", shortForm: false, durationMs: 100000 });
    await assert.rejects(
      beat(15000, "session_aaaaaaaaaaaaaaaa", "other"),
      (e) => e.code === "INVALID_PROGRESS",
    );
    for (const bad of [-1, 1.5, 3600001, "15000x"])
      await assert.rejects(beat(bad), (e) => e.code === "INVALID_PROGRESS");
    await assert.rejects(beat(1000, "short"), (e) => e.code === "INVALID_PROGRESS");
    const row = f.raw
      .prepare("SELECT credited_ms FROM watch_time_sessions WHERE viewer_hash='a'")
      .get();
    assert.equal(row.credited_ms, 15000 + 7000 + 60000);
    // A progress save without a watch-time report stays as it was.
    assert.deepEqual(await f.service.saveWatchProgress("a", "film", progress()), { ok: true });
  } finally {
    f.raw.close();
  }
});
test("Progress writes are atomically rate limited", async (t) => {
  const f = await setup();
  const now = Date.parse("2026-11-28T12:00:59.999Z");
  t.mock.method(Date, "now", () => now);
  try {
    for (let n = 0; n < 120; n++) await f.service.saveWatchProgress("a", "film", progress());
    await assert.rejects(
      f.service.saveWatchProgress("a", "film", progress()),
      (e) => e.status === 429,
    );
  } finally {
    f.raw.close();
  }
});
test("Progress HTTP uses the trusted viewer, enforces browser origin and rejects oversized payloads", async () => {
  const f = await setup();
  try {
    let user = null;
    const cryptoHelpers = await load("lib/server/crypto.ts"),
      domain = await load("lib/domain/social.ts"),
      requests = await load("lib/server/request.ts", {
        getD1: () => f.db,
        getCustomerContext: () => ({ user }),
        ...cryptoHelpers,
      }),
      http = await load("lib/server/social-http.ts", domain),
      route = await load("app/api/v1/watch/progress/route.ts", {
        ...domain,
        ...requests,
        ...cryptoHelpers,
        ...http,
        ...f.service,
      });
    const url = "https://offline.invalid/api/v1/watch/progress?film=film&viewer=another";
    const write = (body = progress(), origin = "https://offline.invalid") =>
      new Request(url, {
        method: "PUT",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    assert.equal((await route.PUT(write())).status, 401);
    user = { email: "owner@offline.invalid", accountUserId: "trigger:owner" };
    assert.equal((await route.PUT(write(progress(), "https://other.invalid"))).status, 403);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM watch_film_progress").get().n, 0);
    assert.equal((await route.PUT(write({ ...progress(), viewer_hash: "another" }))).status, 200);
    const ownHash = await cryptoHelpers.sha256Hex("watch\ntrigger:owner");
    assert.equal(
      f.raw.prepare("SELECT viewer_hash FROM watch_film_progress").get().viewer_hash,
      ownHash,
    );
    assert.equal(
      (await route.GET(new Request(url))).headers.get("cache-control"),
      "private, no-store",
    );
    user = { email: "another@offline.invalid", accountUserId: "trigger:other" };
    assert.equal((await (await route.GET(new Request(url))).json()).positionMs, 0);
    assert.equal((await route.PUT(write({ ...progress(), extra: "x".repeat(33000) }))).status, 413);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM watch_film_progress").get().n, 1);
  } finally {
    f.raw.close();
  }
});

test("W34: 0254 retries, stale beats and lost writes preserve one interval and its resume", async (t) => {
  const f = await setup();
  t.after(() => f.raw.close());
  let now = Date.parse("2026-12-06T12:00:00Z");
  t.mock.method(Date, "now", () => now);
  const start = now;
  const beat = (offset, position) =>
    f.service.saveWatchProgress("a", "film", {
      ...progress(position),
      occurredAt: new Date(start + offset).toISOString(),
      session: "session_aaaaaaaaaaaaaaaa",
      watchedMs: 15000,
      eventId: "beat_" + offset,
    });
  await beat(0, 0);
  now += 15000;
  await beat(15000, 15000);
  now += 2000;
  assert.equal((await beat(15000, 15000)).creditedMs, 0);
  now = start + 30000;
  await Promise.all([beat(30000, 30000), beat(30000, 30000)]);
  now += 2000;
  assert.equal((await beat(20000, 20000)).creditedMs, 0);
  assert.equal(
    f.raw.prepare("SELECT credited_ms FROM watch_time_sessions").get().credited_ms,
    30000,
  );
  assert.equal((await f.service.readWatchProgress("a", "film")).positionMs, 30000);
});
test("W34: credit failure rolls back resume and the same heartbeat can retry", async (t) => {
  const f = await setup();
  t.after(() => f.raw.close());
  let now = Date.parse("2026-12-06T12:00:00Z");
  t.mock.method(Date, "now", () => now);
  const beat = (position) =>
    f.service.saveWatchProgress("a", "film", {
      ...progress(position),
      session: "session_aaaaaaaaaaaaaaaa",
      watchedMs: 15000,
    });
  await beat(5000);
  now += 15000;
  f.raw.exec(
    "CREATE TEMP TRIGGER stop_update BEFORE UPDATE ON watch_time_sessions BEGIN SELECT RAISE(ABORT,'fixture failure'); END",
  );
  await assert.rejects(beat(20000), /fixture failure/);
  assert.equal((await f.service.readWatchProgress("a", "film")).positionMs, 5000);
  f.raw.exec("DROP TRIGGER stop_update");
  assert.equal((await beat(20000)).creditedMs, 15000);
  assert.equal((await f.service.readWatchProgress("a", "film")).positionMs, 20000);
});
