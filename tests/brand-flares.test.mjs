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
  raw.exec(await readFile(new URL("../drizzle/0075_brand_flare_visitors.sql", import.meta.url), "utf8"));
  raw.exec(await readFile(new URL("../drizzle/0076_flare_privacy.sql", import.meta.url), "utf8"));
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
    actorEmail: () => "member@example.com",
    actorUserId: () => "",
  });
  const listed = await flares.listPublicFlares("pof-usa");
  assert.equal(listed.length, 1);
  assert.equal(listed[0].imagePath.includes("flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), true);
  assert.equal("counts" in listed[0], false);
  assert.equal(JSON.stringify(listed).includes("owner@example.com"), false);
  const visitor = "a".repeat(32);
  raw.prepare("INSERT INTO brand_flare_visitors (id, ip_hash, created_at) VALUES (?, ?, ?)").run(visitor, "b".repeat(64), "2026-10-13T00:00:00Z");
  assert.equal(await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", visitor), null);
  assert.equal(await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", "c".repeat(32)), null);
  const member = await flares.flareAccountKey(new Request("https://tngo.tv/flares"));
  const hit = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", member);
  assert.deepEqual(Object.keys(hit), ["mine"]);
  assert.deepEqual(hit.mine, ["hit"]);
  const again = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", member);
  assert.deepEqual(again.mine, ["hit"]);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE kind = 'hit'").get().n, 1);
  const other = await flares.recordFlareReaction("pof-usa", listed[0].id, "hit", "member_two_account");
  assert.deepEqual(other.mine, ["hit"]);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE kind = 'hit'").get().n, 2);
  const miss = await flares.recordFlareReaction("pof-usa", listed[0].id, "miss", member);
  assert.deepEqual(miss.mine, ["miss"]);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE kind = 'hit'").get().n, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE kind = 'miss'").get().n, 1);
  const published = JSON.stringify(await flares.listPublicFlares("pof-usa", member));
  assert.equal(published.includes("hit"), false);
  assert.equal(published.includes("miss"), false);
  assert.equal(published.includes(member), false);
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
    actorEmail: () => "",
    actorUserId: () => "",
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
    requireViewer: async () => ({ principal: null, response: Response.json({ message: "Sign in." }, { status: 401 }) }),
  });
  const invented = await reactions.POST(new Request("https://tngo.tv/api/v1/channels/pof-usa/flares/flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/reactions", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json", "cf-connecting-ip": "198.51.100.4" },
    body: JSON.stringify({ kind: "hit", actorKey: "browser-invented-key-0001" }),
  }), { params: Promise.resolve({ slug: "pof-usa", flareId: "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }) });
  assert.equal(invented.status, 401);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions").get().n, 0);
  assert.equal(await flares.recordFlareReaction("pof-usa", "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "hit", first.id), null);
  const memberFlares = await load("lib/server/brand-flares.ts", {
    getD1: () => db,
    ...(await load("lib/server/crypto.ts")),
    ...(await load("lib/domain/vetted-publish.ts")),
    actorEmail: () => "member@example.com",
    actorUserId: () => "user_member_1",
  });
  const memberKey = await memberFlares.flareAccountKey(new Request("https://tngo.tv/flares"));
  const memberRoute = await load("app/api/v1/channels/[slug]/flares/[flareId]/reactions/route.ts", {
    ...memberFlares,
    requireSameOrigin: () => null,
    requireViewer: async () => ({ principal: { userEmail: "member@example.com" }, response: null }),
  });
  const saved = await memberRoute.POST(new Request("https://tngo.tv/api/v1/channels/pof-usa/flares/flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/reactions", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
    body: JSON.stringify({ kind: "hit", actorKey: first.id }),
  }), { params: Promise.resolve({ slug: "pof-usa", flareId: "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }) });
  assert.equal(saved.status, 200);
  const savedBody = await saved.json();
  assert.deepEqual(Object.keys(savedBody), ["mine"]);
  assert.equal(JSON.stringify(savedBody).includes(memberKey), false);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE kind = 'hit'").get().n, 1);
  const actorHash = await (await load("lib/server/crypto.ts")).sha256Hex(`tngo-flare-member\n${memberKey}`);
  for (let index = 0; index < flares.FLARE_REACTIONS_PER_HOUR - 1; index += 1) {
    raw.prepare("INSERT INTO brand_flare_reactions (flare_id, actor_hash, kind, created_at) VALUES (?, ?, 'bunker', ?)").run(`other_${index}`, actorHash, new Date().toISOString());
  }
  const limited = await memberFlares.recordFlareReaction("pof-usa", "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "flip", memberKey);
  assert.equal(limited.limited, true);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE flare_id = ? AND kind = 'flip'").get("flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").n, 0);
  raw.close();
});

test("a new Flare stays private, Bunker is a signed-in save, and Flip does not carry email or orders", async () => {
  const raw = await database();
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
    actorEmail: () => "member@example.com",
    actorUserId: () => "",
  });
  assert.equal(flares.canSubmitFlare({ channelType: "creator", verificationStatus: "verified", publishingStatus: "active" }), true);
  assert.equal(flares.canSubmitFlare({ channelType: "manufacturer", verificationStatus: "verified", publishingStatus: "active" }), true);
  assert.equal(flares.canSubmitFlare({ channelType: "instructor", verificationStatus: "verified", publishingStatus: "active" }), false);
  const created = await flares.recordPrivateFlare({
    id: "flare_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    channelId: "channel_brand",
    body: "Range day",
    alt: "A rifle on the bench",
    imageKey: "flares/b",
    width: 1080,
    height: 1350,
    actor: "owner@example.com",
  });
  assert.equal(created.status, "draft");
  assert.equal((await flares.listPublicFlares("pof-usa")).length, 0);
  raw.prepare("INSERT INTO brand_flare_review (flare_id, state, created_at, updated_at) VALUES ('flare_cccccccccccccccccccccccccccccccc', 'hold', '2026-10-13T00:00:00Z', '2026-10-13T00:00:00Z')").run();
  raw.prepare(`INSERT INTO brand_flares (id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, created_by, created_at)
    VALUES ('flare_cccccccccccccccccccccccccccccccc', 'channel_brand', 'Held post', 'flares/c', 1080, 1350, 'Held photo', 1, 'owner@example.com', '2026-10-13T00:00:00Z')`).run();
  assert.equal((await flares.listPublicFlares("pof-usa")).length, 0);
  assert.equal((await flares.setFlareReview("channel_brand", created.id, "live")).reviewState, "live");
  const visitor = "d".repeat(32);
  raw.prepare("INSERT INTO brand_flare_visitors (id, ip_hash, created_at) VALUES (?, ?, ?)").run(visitor, "e".repeat(64), "2026-10-13T00:00:00Z");
  assert.equal(await flares.recordFlareReaction("pof-usa", created.id, "bunker", visitor), null);
  const accountKey = await flares.flareAccountKey(new Request("https://tngo.tv/flares"));
  assert.equal(accountKey.includes("@"), false);
  const bunker = await flares.saveFlare("pof-usa", created.id, accountKey, true);
  assert.equal(bunker.saved, true);
  assert.equal("bunker" in bunker, false);
  const again = await flares.saveFlare("pof-usa", created.id, accountKey, true);
  assert.equal(again.saved, true);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM brand_flare_saves").get().n, 1);
  const listed = await flares.listPublicFlares("pof-usa", accountKey);
  const payload = JSON.stringify({ listed, bunker });
  assert.equal(payload.includes("owner@example.com"), false);
  assert.equal(payload.includes("member@example.com"), false);
  assert.equal(payload.includes(accountKey), false);
  assert.equal(listed[0].saved, true);
  assert.equal("replies" in listed[0], false);
  const share = await load("lib/domain/flare-share.ts");
  const fields = share.flareShareFields({
    origin: "https://tngo.tv",
    path: "/brands/pof-usa",
    id: created.id,
    channelName: "Published channel",
    body: "Range day",
  });
  assert.deepEqual(Object.keys(fields).sort(), ["text", "title", "url"]);
  assert.equal(JSON.stringify(fields).includes("@"), false);
  assert.equal(JSON.stringify(fields).toLowerCase().includes("order"), false);
  const studio = await flares.listStudioFlares("channel_brand");
  assert.equal(JSON.stringify(studio).includes("@"), false);
  raw.close();
});
