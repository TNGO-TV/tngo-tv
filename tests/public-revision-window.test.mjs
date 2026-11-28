import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

// Each data centre trusts the publication revision for a short window, so a cached
// page is not delayed by a round trip to the D1 primary on every request.
const { rememberedRevision } = await load(
  "worker/public-page-cache.ts",
  await load("app/viewport.ts"),
);

function harness() {
  const entries = new Map();
  let generation = 1,
    reads = 0;
  const cache = {
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, value) => {
      entries.set(key.url, value);
    },
  };
  const db = {
    withSession(hint) {
      assert.equal(hint, "first-primary");
      return {
        prepare: () => ({
          first: async () => {
            reads++;
            return { home: generation, news: 1, calendar: 1 };
          },
        }),
      };
    },
  };
  return {
    cache,
    db,
    publish() {
      generation++;
    },
    reads: () => reads,
  };
}

test("within the window the revision comes from the data centre, not D1", async () => {
  const h = harness(),
    page = new Request("https://tngo.tv/");
  const first = await rememberedRevision(page, h.db, h.cache, 10_000, 1_000_000);
  const again = await rememberedRevision(page, h.db, h.cache, 10_000, 1_005_000);
  assert.equal(first, again);
  assert.equal(h.reads(), 1);
});

test("a publish reaches the data centre once the window passes", async () => {
  const h = harness(),
    page = new Request("https://tngo.tv/");
  const before = await rememberedRevision(page, h.db, h.cache, 10_000, 2_000_000);
  h.publish();
  const after = await rememberedRevision(page, h.db, h.cache, 10_000, 2_010_001);
  assert.notEqual(before, after);
  assert.equal(h.reads(), 2);
});

test("a window of 0 reads D1 on every request", async () => {
  const h = harness(),
    page = new Request("https://tngo.tv/");
  await rememberedRevision(page, h.db, h.cache, 0, 3_000_000);
  await rememberedRevision(page, h.db, h.cache, 0, 3_000_001);
  assert.equal(h.reads(), 2);
});
