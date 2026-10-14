import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`
    CREATE TABLE channels (id TEXT PRIMARY KEY, organization_id TEXT, slug TEXT, verification_status TEXT, publishing_status TEXT);
    INSERT INTO channels VALUES ('channel_brand', 'org_tngo', 'pof-usa', 'verified', 'active');
  `);
  return raw;
}

test("a live Flare can be Hit once, and Miss replaces Hit", async () => {
  const raw = database();
  raw.exec(await readFile(new URL("../drizzle/0074_brand_flares.sql", import.meta.url), "utf8"));
  raw.prepare(`INSERT INTO brand_flares (id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, created_by, created_at)
    VALUES ('flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'channel_brand', 'Range day', 'flares/a', 1080, 1350, 'A rifle on the bench', 1, 'owner@example.com', '2026-10-13T00:00:00Z')`).run();
  const db = {
    prepare: (sql) => ({
      bind: (...args) => ({
        async first() { return raw.prepare(sql).get(...args) ?? null; },
        async all() { return { results: raw.prepare(sql).all(...args) }; },
        async run() { const result = raw.prepare(sql).run(...args); return { meta: { changes: Number(result.changes) } }; },
      }),
    }),
    batch: async (batch) => { for (const statement of batch) await statement.run(); },
  };
  const flares = await load("lib/server/brand-flares.ts", {
    getD1: () => db,
    ...(await load("lib/server/crypto.ts")),
    ...(await load("lib/domain/vetted-publish.ts")),
  });
  const listed = await flares.listPublicFlares("pof-usa");
  assert.equal(listed.length, 1);
  assert.equal(listed[0].imagePath.includes("flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), true);
  assert.equal(JSON.stringify(listed).includes("owner@example.com"), false);
  const hit = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", "actor-key-12345678");
  assert.equal(hit.counts.hit, 1);
  const again = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", "actor-key-12345678");
  assert.equal(again.counts.hit, 1);
  const miss = await flares.recordFlareReaction("pof-usa", listed[0].id, "miss", "actor-key-12345678");
  assert.equal(miss.counts.hit, 0);
  assert.equal(miss.counts.miss, 1);
  assert.deepEqual(miss.mine.sort(), ["miss"]);
  raw.close();
});
