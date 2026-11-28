import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

function edge() {
  const entries = new Map();
  return {
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, response) => entries.set(key.url, response),
  };
}

test("warm HTML and RSC serve during a primary refresh; a stalled refresh cannot extend the withdrawal deadline", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const helpers = await load("app/viewport.ts");
  const { cachedPublicPage } = await load("worker/public-page-cache.ts", helpers);
  const cache = edge(),
    pending = [];
  let revision = 1,
    reads = 0,
    stall = false,
    release;
  const db = {
    prepare: () => ({
      first: async () => {
        const snapshot = revision;
        reads++;
        if (stall) {
          stall = false;
          await new Promise((r) => {
            release = r;
          });
        }
        return { generation: snapshot };
      },
    }),
  };
  const read = (rsc = false) =>
    cachedPublicPage(
      new Request("https://tngo.tv/brands" + (rsc ? ".rsc?_rsc=fixture" : ""), {
        headers: { accept: "text/html" },
      }),
      cache,
      "build",
      async () =>
        new Response(String(revision), {
          headers: { "content-type": rsc ? "text/x-component" : "text/html" },
        }),
      (p) => pending.push(p),
      Date.now(),
      db,
      10000,
    );
  const flush = () => Promise.all(pending.splice(0));
  for (const rsc of [false, true]) {
    assert.equal(await (await read(rsc)).text(), "1");
    await flush();
  }
  stall = true;
  t.mock.timers.tick(10000);
  assert.equal(await (await read()).text(), "1");
  assert.equal(typeof release, "function");
  revision = 2;
  t.mock.timers.tick(4999);
  assert.equal(await (await read(true)).text(), "1");
  assert.equal(reads, 2);
  t.mock.timers.tick(1);
  assert.equal(await (await read(true)).text(), "2");
  assert.equal(reads, 3);
  release();
  await flush();
  assert.equal(await (await read()).text(), "2");
  await flush();
});

test("filtered Watch pages share keys by device class across browser versions", async () => {
  const { cachedWatch } = await load("worker/watch-cache.ts", await load("app/viewport.ts"));
  const cache = edge(),
    db = { prepare: () => ({ first: async () => ({ version: 1 }) }) };
  let renders = 0;
  const read = async (agent) =>
    (
      await cachedWatch(
        new Request("https://tngo.tv/watch?tab=films", {
          headers: { accept: "text/html", "user-agent": agent },
        }),
        db,
        cache,
        async () => new Response(String(++renders), { headers: { "content-type": "text/html" } }),
        "build",
      )
    ).text();
  assert.equal(await read("iPhone Mobile Safari 17"), "1");
  assert.equal(await read("iPhone Mobile Safari 18"), "1");
  assert.equal(await read("Macintosh desktop browser"), "2");
  assert.equal(await read("Windows desktop browser"), "2");
});
