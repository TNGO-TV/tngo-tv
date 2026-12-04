import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { load } from "./helpers/studios-fixture.mjs";
const { cachedWatch, watchCacheEligible } = await load(
  "worker/watch-cache.ts",
  await load("app/viewport.ts"),
);
const request = (headers = {}) =>
  new Request("https://tngo.tv/watch", { headers: { accept: "text/html", ...headers } });
test("edge cache excludes authenticated, RSC and non-Watch traffic", () => {
  assert.equal(watchCacheEligible(request()), true);
  for (const headers of [
    { cookie: "session=a" },
    { authorization: "Bearer a" },
    { rsc: "1" },
    { "oai-authenticated-user-email": "a@example.test" },
  ])
    assert.equal(watchCacheEligible(request(headers)), false);
  assert.equal(
    watchCacheEligible(
      new Request("https://tngo.tv/account", { headers: { accept: "text/html" } }),
    ),
    false,
  );
});
test("publication revision invalidates HTML while browser storage stays disabled", async () => {
  let revision = 1,
    loads = 0;
  const db = { prepare: () => ({ first: async () => ({ version: revision }) }) },
    entries = new Map();
  const cache = {
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, response) => entries.set(key.url, response),
  };
  const render = async () =>
    new Response(`<main>${++loads}</main>`, { headers: { "content-type": "text/html" } });
  assert.equal(await (await cachedWatch(request(), db, cache, render)).text(), "<main>1</main>");
  const hit = await cachedWatch(request(), db, cache, render);
  assert.equal(await hit.text(), "<main>1</main>");
  assert.equal(loads, 1);
  assert.equal(hit.headers.get("cache-control"), "private, no-store");
  revision++;
  assert.equal(await (await cachedWatch(request(), db, cache, render)).text(), "<main>2</main>");
});
test("publication triggers advance the cache version inside each mutation transaction", async () => {
  const sql = await readFile(
    new URL("../drizzle/0077_watch_public_cache.sql", import.meta.url),
    "utf8",
  );
  const tables = [
    ...new Set(
      [...sql.matchAll(/AFTER (?:INSERT|UPDATE|DELETE) ON (\w+)/g)].map((match) => match[1]),
    ),
  ];
  const db = new DatabaseSync(":memory:");
  try {
    for (const table of tables) db.exec(`CREATE TABLE ${table}(id INTEGER PRIMARY KEY,value TEXT)`);
    db.exec(sql);
    let version = 1;
    for (const table of tables) {
      db.exec(
        `INSERT INTO ${table} VALUES(1,'old'); UPDATE ${table} SET value='new'; DELETE FROM ${table};`,
      );
      version += 3;
      assert.equal(
        db.prepare("SELECT version FROM watch_public_revision").get().version,
        version,
        table,
      );
    }
  } finally {
    db.close();
  }
});
