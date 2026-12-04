import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const next = { id: "film_24", publishedAt: "2026-10-02T00:00:00.000Z" };
async function fixture() {
  const calls = [];
  let fail = false;
  const route = await load("app/api/v1/short-form-videos/route.ts", {
    getPublicFlaresPage: async (...args) => {
      calls.push(args);
      if (fail) throw Error("private database details");
      return {
        items: [
          {
            id: "film",
            title: "Approved",
            description: "Public",
            channelSlug: "brand",
            channelName: "Brand",
            artworkPath: null,
            durationMs: 60000,
            providerAssetId: "SECRET",
            recipientEmail: "PRIVATE",
          },
        ],
        next,
      };
    },
  });
  return {
    calls,
    route,
    fail: () => {
      fail = true;
    },
    get: (query) => route.GET(new Request("https://tngo.tv/api/v1/short-form-videos" + query)),
  };
}
test("discovery explicitly projects public fields and uses no-store responses", async () => {
  const f = await fixture();
  const response = await f.get("");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const data = await response.json();
  assert.equal(data.items[0].watchPagePath, "/watch/films/film");
  assert.ok(!JSON.stringify(data).includes("SECRET"));
  assert.ok(!JSON.stringify(data).includes("PRIVATE"));
  assert.deepEqual(JSON.parse(atob(data.nextCursor)), next);
  assert.deepEqual(f.calls, [[null, null]]);
});
test("valid channel and cursor are decoded and passed independently", async () => {
  const f = await fixture();
  const query = new URLSearchParams({ channel: "brand-name", cursor: btoa(JSON.stringify(next)) });
  assert.equal((await f.get("?" + query)).status, 200);
  assert.deepEqual(f.calls, [["brand-name", next]]);
});
test("invalid channel and cursors fail before any service call", async () => {
  const f = await fixture();
  for (const channel of ["", "brand' OR 1=1", "x".repeat(101)])
    assert.equal((await f.get("?channel=" + encodeURIComponent(channel))).status, 400);
  for (const cursor of [
    "",
    "!",
    "x".repeat(1001),
    btoa("null"),
    btoa("[]"),
    btoa(JSON.stringify({ ...next, id: "../private" })),
    btoa(JSON.stringify({ ...next, publishedAt: "bad" })),
    btoa(JSON.stringify({ ...next, extra: true })),
  ])
    assert.equal((await f.get("?cursor=" + encodeURIComponent(cursor))).status, 400);
  assert.equal(f.calls.length, 0);
});
test("backend failure does not expose private diagnostics", async () => {
  const f = await fixture();
  f.fail();
  const response = await f.get("");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(!(await response.text()).includes("database"));
});

test("duplicate and unknown discovery parameters never reach the data service", async () => {
  const f = await fixture();
  for (const query of [
    "?channel=brand&channel=other",
    "?cursor=a&cursor=b",
    "?actor=owner",
    "?company=3",
  ])
    assert.equal((await f.get(query)).status, 400);
  assert.equal(f.calls.length, 0);
});
test("legacy date cursors are normalized before mixed-source keyset comparison", async () => {
  const f = await fixture();
  const input = { ...next, publishedAt: "2026-10-02 00:00:00" };
  assert.equal(
    (await f.get("?cursor=" + encodeURIComponent(btoa(JSON.stringify(input))))).status,
    200,
  );
  assert.deepEqual(f.calls, [[null, next]]);
});
