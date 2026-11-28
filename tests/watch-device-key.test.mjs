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

test("filtered Watch pages share keys by device class across browser versions", async () => {
  const { cachedWatch } = await load("worker/watch-cache.ts", await load("app/viewport.ts"));
  const cache = edge(),
    db = { prepare: () => ({ first: async () => ({ version: 1 }) }) };
  let renders = 0;
  const read = async (agent, mobile) =>
    (
      await cachedWatch(
        new Request("https://tngo.tv/watch?tab=films", {
          headers: {
            accept: "text/html",
            ...(agent ? { "user-agent": agent } : {}),
            ...(mobile ? { "sec-ch-ua-mobile": mobile } : {}),
          },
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
  assert.equal(await read("Desktop browser", "?1"), "1");
  assert.equal(await read(), "2");
});
