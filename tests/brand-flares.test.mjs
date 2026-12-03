import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

async function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`
    CREATE TABLE channels (id TEXT PRIMARY KEY, organization_id TEXT, slug TEXT, verification_status TEXT, publishing_status TEXT);
    INSERT INTO channels VALUES ('channel_brand', 'org_tngo', 'pof-usa', 'verified', 'active');
  `);
  raw.exec(await readFile(new URL("../drizzle/0074_brand_flares.sql", import.meta.url), "utf8"));
  raw.exec("ALTER TABLE brand_flares ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
  raw.exec(await readFile(new URL("../drizzle/0075_brand_flare_visitors.sql", import.meta.url), "utf8"));
  return raw;
}

test("a live Flare can be Hit once, and Miss replaces Hit", async () => {
  const raw = await database();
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
    ...(await load("lib/domain/brand-presentation.ts")),
  });
  const listed = await flares.listPublicFlares("pof-usa");
  assert.equal(listed.length, 1);
  assert.equal(listed[0].imagePath.includes("flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), true);
  assert.equal(JSON.stringify(listed).includes("owner@example.com"), false);
  const visitor = "a".repeat(32);
  raw.prepare("INSERT INTO brand_flare_visitors (id, ip_hash, created_at) VALUES (?, ?, ?)").run(visitor, "b".repeat(64), "2026-10-13T00:00:00Z");
  assert.equal(await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", "actor-key-12345678"), null);
  assert.equal(await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", "c".repeat(32)), null);
  const hit = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", visitor);
  assert.equal(hit.counts.hit, 1);
  const again = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", visitor);
  assert.equal(again.counts.hit, 1);
  const miss = await flares.recordFlareReaction("pof-usa", listed[0].id, "miss", visitor);
  assert.equal(miss.counts.hit, 0);
  assert.equal(miss.counts.miss, 1);
  assert.deepEqual(miss.mine.sort(), ["miss"]);
  raw.close();
});

test("a browser-invented Flare key does not count, and one visitor is limited", async () => {
  const raw = await database();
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
    ...(await load("lib/domain/brand-presentation.ts")),
  });
  const request = (cookie = "", ip = "203.0.113.8") => new Request("https://tngo.tv/api/v1/channels/pof-usa/flares", {
    headers: { cookie, "cf-connecting-ip": ip },
  });
  const first = await flares.issueFlareVisitor(request());
  assert.match(first.setCookie, /tngo_flare_visitor=[a-f0-9]{32}; Path=\/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure/);
  const again = await flares.issueFlareVisitor(request(first.setCookie.split(";")[0]));
  assert.equal(again.id, first.id);
  assert.equal(again.setCookie, null);
  for (let index = 1; index < flares.FLARE_VISITORS_PER_DAY; index += 1) {
    const issued = await flares.issueFlareVisitor(request("", "203.0.113.8"));
    assert.equal(typeof issued.id, "string");
  }
  assert.equal((await flares.issueFlareVisitor(request())).id, null);
  const moved = await flares.flareVisitorFromRequest(request(first.setCookie.split(";")[0], "203.0.113.9"));
  assert.equal(moved, "");
  const reactions = await load("app/api/v1/channels/[slug]/flares/[flareId]/reactions/route.ts", {
    ...flares,
    requireSameOrigin: () => null,
  });
  const invented = await reactions.POST(new Request("https://tngo.tv/api/v1/channels/pof-usa/flares/flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/reactions", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json", "cf-connecting-ip": "198.51.100.4" },
    body: JSON.stringify({ kind: "hit", actorKey: "browser-invented-key-0001" }),
  }), { params: Promise.resolve({ slug: "pof-usa", flareId: "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }) });
  assert.equal(invented.status, 400);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions").get().n, 0);
  const saved = await flares.recordFlareReaction("pof-usa", "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "hit", first.id);
  assert.equal(saved.counts.hit, 1);
  const actorHash = await (await load("lib/server/crypto.ts")).sha256Hex(first.id);
  for (let index = 0; index < flares.FLARE_REACTIONS_PER_HOUR - 1; index += 1) {
    raw.prepare("INSERT INTO brand_flare_reactions (flare_id, actor_hash, kind, created_at) VALUES (?, ?, 'bunker', ?)").run(`other_${index}`, actorHash, new Date().toISOString());
  }
  const limited = await flares.recordFlareReaction("pof-usa", "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "flip", first.id);
  assert.equal(limited.limited, true);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE flare_id = ? AND kind = 'flip'").get("flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").n, 0);
  raw.close();
});

test("a Flare photo packaged with the site is listed with its own file and smaller copies", async () => {
  const flares = await load("lib/server/brand-flares.ts", {
    getD1: () => null,
    ...(await load("lib/server/crypto.ts")),
    ...(await load("lib/domain/vetted-publish.ts")),
    ...(await load("lib/domain/brand-presentation.ts")),
  });
  assert.deepEqual(flares.publicFlareImage("pof-usa", "flare_1", "static:/brands/pof/flares/pof-welcome.webp"), {
    imagePath: "/brands/pof/flares/pof-welcome.webp",
    srcSet:
      "/brands/pof/flares/pof-welcome-384.webp 384w, /brands/pof/flares/pof-welcome-640.webp 640w, /brands/pof/flares/pof-welcome-1080.webp 1080w, /brands/pof/flares/pof-welcome.webp 1440w",
  });
  assert.deepEqual(flares.publicFlareImage("pof-usa", "flare_1", "flares/pof-usa/upload.jpg"), {
    imagePath: "/api/v1/channels/pof-usa/flares/flare_1/image",
  });
});
