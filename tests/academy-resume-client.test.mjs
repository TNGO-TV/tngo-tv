import { transpileFixture } from "./support/fixture-logger.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../lib/client/academy-resume.ts", import.meta.url), "utf8");
const js = transpileFixture(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { createAcademyResume } = await import(
  "data:text/javascript;base64," + Buffer.from(js).toString("base64")
);
const initial = () => ({
  resumeScope: "a".repeat(64),
  mediaRevision: "revision-1",
  positionMs: 32000,
  version: 2,
  updatedAt: "2026-10-07T12:00:00.000Z",
});
const json = (resume, status = 200) => Response.json({ resume }, { status });
const options = {
  endpoint: "/api/academy/learner/courses/course/lessons/lesson/resume",
  mediaRevision: "revision-1",
};
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test("restore binds the saved position to the actual playback revision and rejects malformed state", async () => {
  const statuses = [];
  const matching = createAcademyResume({
    ...options,
    fetcher: async () => json(initial()),
    onStatus: (status) => statuses.push(status),
  });
  assert.equal((await matching.load()).positionMs, 32000);
  assert.deepEqual(statuses, ["ready"]);
  for (const value of [
    { ...initial(), mediaRevision: "replaced-video" },
    { ...initial(), resumeScope: null },
    { ...initial(), positionMs: -1 },
    { ...initial(), version: 1.5 },
    null,
  ]) {
    let writes = 0;
    const session = createAcademyResume({
      ...options,
      fetcher: async (_url, init) => {
        if (init.method) writes++;
        return json(value);
      },
    });
    await assert.rejects(() => session.load());
    await session.record(45000);
    assert.equal(writes, 0);
  }
});

test("saves serialize, coalesce while pending, and accept backwards seeking without completion writes", async () => {
  let saved = initial();
  const writes = [];
  const first = deferred();
  const session = createAcademyResume({
    ...options,
    fetcher: async (url, init) => {
      assert.equal(url, options.endpoint);
      if (!init.method) return json(saved);
      const body = JSON.parse(init.body);
      writes.push(body);
      assert.equal(init.keepalive, true);
      assert.equal(init.cache, "no-store");
      assert.deepEqual(Object.keys(body).sort(), [
        "expectedVersion",
        "mediaRevision",
        "positionMs",
        "resumeScope",
      ]);
      assert.equal(body.resumeScope, saved.resumeScope);
      if (writes.length === 1) await first.promise;
      assert.equal(body.expectedVersion, saved.version);
      saved = { ...saved, positionMs: body.positionMs, version: saved.version + 1 };
      return json(saved);
    },
  });
  await session.load();
  const writing = session.record(48000);
  void session.record(51000);
  void session.record(12000);
  assert.equal(writes.length, 1);
  first.resolve();
  await writing;
  assert.deepEqual(
    writes.map((write) => [write.positionMs, write.expectedVersion]),
    [
      [48000, 2],
      [12000, 3],
    ],
  );
  assert.equal(saved.positionMs, 12000);
  await session.record(12000);
  assert.equal(writes.length, 2, "unchanged position does not cause another write");
});

test("ambiguous failure retries the identical version/body before flushing a newer position", async () => {
  let saved = initial();
  let lost = true;
  const writes = [];
  const statuses = [];
  const session = createAcademyResume({
    ...options,
    onStatus: (value) => statuses.push(value),
    fetcher: async (_url, init) => {
      if (!init.method) return json(saved);
      const body = JSON.parse(init.body);
      writes.push(body);
      if (lost) {
        saved = { ...saved, positionMs: body.positionMs, version: saved.version + 1 };
        lost = false;
        throw new Error("response lost after server commit");
      }
      if (body.expectedVersion === saved.version - 1 && body.positionMs === saved.positionMs)
        return json(saved);
      assert.equal(body.expectedVersion, saved.version);
      saved = { ...saved, positionMs: body.positionMs, version: saved.version + 1 };
      return json(saved);
    },
  });
  await session.load();
  await session.record(48000);
  await session.record(9000);
  assert.equal(writes.length, 1, "network failure pauses automatic writes");
  await session.retry();
  assert.deepEqual(writes[0], writes[1]);
  assert.deepEqual(writes[2], {
    resumeScope: initial().resumeScope,
    mediaRevision: "revision-1",
    positionMs: 9000,
    expectedVersion: 3,
  });
  assert.equal(saved.version, 4);
  assert.equal(statuses.at(-1), "saved");
});

test("conflicts and revoked access stop writes instead of refreshing over a competing session", async () => {
  for (const status of [409, 401, 403, 404]) {
    let writes = 0;
    const statuses = [];
    const session = createAcademyResume({
      ...options,
      onStatus: (item) => statuses.push(item),
      fetcher: async (_url, init) => {
        if (!init.method) return json(initial());
        writes++;
        return Response.json({ message: "unavailable" }, { status });
      },
    });
    await session.load();
    await session.record(40000);
    await session.record(60000);
    await session.retry();
    assert.equal(writes, 1);
    assert.equal(statuses.at(-1), status === 409 ? "conflict" : "unavailable");
  }
});

test("nonfinite positions are ignored and a clamped server position is retained", async () => {
  let writes = 0;
  const session = createAcademyResume({
    ...options,
    fetcher: async (_url, init) => {
      if (!init.method) return json(initial());
      writes++;
      return json({ ...initial(), positionMs: 50000, version: 3 });
    },
  });
  await session.load();
  for (const value of [NaN, Infinity, -5, Number.MAX_SAFE_INTEGER + 1]) await session.record(value);
  assert.equal(writes, 0);
  await session.record(60000);
  await session.record(50000);
  assert.equal(writes, 1);
});

test("closing a writer settles only its in-flight write and drops queued positions", async () => {
  const first = deferred();
  const writes = [];
  const session = createAcademyResume({
    ...options,
    fetcher: async (_url, init) => {
      if (!init.method) return json(initial());
      const body = JSON.parse(init.body);
      writes.push(body);
      await first.promise;
      return json({ ...initial(), positionMs: body.positionMs, version: 3 });
    },
  });
  await session.load();
  void session.record(40000);
  void session.record(45000);
  let settled = false;
  const closing = session.close(50000).then(() => {
    settled = true;
  });
  await session.record(60000);
  assert.equal(settled, false);
  first.resolve();
  await closing;
  await session.retry();
  assert.deepEqual(
    writes.map((write) => write.positionMs),
    [40000],
  );
});

test("closing an idle writer sends at most one final position and cannot be restarted", async () => {
  const writes = [];
  const session = createAcademyResume({
    ...options,
    fetcher: async (_url, init) => {
      if (!init.method) return json(initial());
      const body = JSON.parse(init.body);
      writes.push(body);
      return json({ ...initial(), positionMs: body.positionMs, version: 3 });
    },
  });
  await session.load();
  await session.close(44000);
  await session.close(60000);
  await session.record(62000);
  assert.deepEqual(
    writes.map((write) => write.positionMs),
    [44000],
  );
  await assert.rejects(() => session.load(), /session closed/);
});

test("a save response for a different account cannot replace the loaded scope", async () => {
  const writes = [];
  const statuses = [];
  const session = createAcademyResume({
    ...options,
    onStatus: (status) => statuses.push(status),
    fetcher: async (_url, init) => {
      if (!init.method) return json(initial());
      writes.push(JSON.parse(init.body));
      return json({ ...initial(), resumeScope: "b".repeat(64), positionMs: 44000, version: 3 });
    },
  });
  await session.load();
  await session.record(44000);
  await session.record(60000);
  assert.equal(statuses.at(-1), "error");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].resumeScope, initial().resumeScope);
});
