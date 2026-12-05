import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import sharp from "sharp";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const expected = new Map([
  ["pof-usa", "pof"], ["hardy-rifles", "hardy"], ["archon-firearms", "archon"], ["grayboe-rifle-stocks", "grayboe"],
]);

test("founding artwork is readable, brand owned and exported at both delivery sizes", async () => {
  const { launchManufacturerChannels } = await load("lib/domain/manufacturer-channels.ts");
  assert.deepEqual(launchManufacturerChannels.map(item => item.slug), [...expected.keys()]);
  for (const channel of launchManufacturerChannels) {
    const folder = expected.get(channel.slug);
    if (folder !== "pof") {
      assert.deepEqual([channel.hero.image, channel.hero.mobileImage, channel.logo.hero, channel.logo.compact, channel.logo.card], ["", "", "", "", ""]);
      assert.deepEqual(channel.featuredVideoIds, []);
      continue;
    }
    for (const [path, width, height] of [[channel.hero.image, 1920, 1080], [channel.hero.mobileImage, 780, 1387]]) {
      assert.ok(path.startsWith("/brands/" + folder + "/"), path);
      const image = await sharp(await readFile("public" + path)).metadata();
      assert.deepEqual([image.width, image.height], [width, height]);
    }
    for (const logo of [channel.logo.hero, channel.logo.compact, channel.logo.card]) {
      assert.ok(logo.startsWith("/brands/" + folder + "/") || (folder === "hardy" && logo.startsWith("/hardy/")));
      assert.ok((await sharp("public" + logo).metadata()).width > 0);
    }
  }
});

test("all directory devices bind links in the owner order", async () => {
  const layouts = JSON.parse(await readFile("app/figma-layouts/data/brands.json", "utf8"));
  const { launchManufacturerChannels } = await load("lib/domain/manufacturer-channels.ts");
  const rows = launchManufacturerChannels.map(c => ({ slug: c.slug, name: c.name, href: c.channelPath, logo: c.logo.hero, still: c.hero.image }));
  const { brandsDirectoryBindings } = await load("app/brands/brands-exact-bindings.ts", { ...await load("app/figma-layouts/bind.ts"), bindFooter() {} });
  const bindings = brandsDirectoryBindings(layouts, rows);
  for (const device of ["phone", "desktop", "tv"]) {
    const links = layouts[device].nodes.filter(n => n.visible && n.name.startsWith("Brand link /"));
    assert.deepEqual(links.map(n => bindings[device][n.id].href), [...expected.keys()].map(s => "/brands/" + s));
  }
});

test("the private overview scopes media and review (with rights and update date) to the authorized channel", async () => {
  const f = await studiosFixture();
  try {
    const [pof, hardy] = f.deps.launchManufacturerChannels;
    for (const channel of [pof, hardy]) {
      f.raw.prepare("INSERT INTO brand_channel_follows (channel_id, account_user_id) VALUES (?, ?)").run(channel.id, "clerk:user_private");
    }
    const route = await f.route("app/api/brand-studio/channels/[slug]/overview/route.ts", {
      requireBrandChannel: async (_request, slug) => slug === pof.slug ? { principal: f.auth, channel: pof } : { response: new Response(null, { status: 403 }) },
      getVerifiedBrandChannel: async () => pof,
    });
    const request = slug => route.GET(new Request("https://tngo.local"), { params: Promise.resolve({ slug }) });
    const res = await request(pof.slug);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const data = await res.json();
    // The frame's Public identity shows the official website; no follower count is sent.
    assert.equal("followers" in data, false);
    assert.equal(data.website, pof.websiteUrl ?? null);
    assert.equal(data.path, pof.channelPath);
    const item = data.media.find(m => m.id === "media_ui_fixture");
    assert.equal(item?.status, "awaiting_review");
    assert.ok("rights" in item && item.updated, "rights and updated date for the review row");
    assert.equal(JSON.stringify(data).includes("clerk:user_private"), false);
    assert.equal((await request(hardy.slug)).status, 403);
  } finally { f.close(); }
});

test("brand pages and the player can reach an older live Flare beyond the board limit", async () => {
  const f = await studiosFixture();
  try {
    const [channel, other] = f.deps.launchManufacturerChannels;
    const add = f.raw.prepare(`INSERT INTO brand_flares
      (id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, created_by, created_at)
      VALUES (?, ?, 'Fixture', 'fixture', 1080, 1350, 'Fixture', 1, 'fixture', ?)`);
    for (let i = 0; i < 26; i++) {
      add.run("older_fixture_" + i, channel.id, new Date(Date.UTC(2026, 0, i + 1)).toISOString());
    }
    const { listPublicFlares } = await load("lib/server/brand-flares.ts", { ...f.deps, ...(await load("lib/domain/brand-presentation.ts")) });
    assert.equal((await listPublicFlares(channel.slug)).length, 24);
    const complete = await listPublicFlares(channel.slug, { all: true });
    assert.ok(complete.length >= 26);
    assert.deepEqual(complete.filter(item => item.id.startsWith("older_fixture_")).map(item => item.id),
      Array.from({ length: 26 }, (_, i) => "older_fixture_" + (25 - i)));
    const id = "older_fixture_0";
    assert.deepEqual((await listPublicFlares(channel.slug, { id })).map(item => item.id), [id]);
    assert.deepEqual(await listPublicFlares(other.slug, { id }), []);
    f.raw.prepare("UPDATE brand_flares SET status = 'removed' WHERE id = ?").run(id);
    assert.deepEqual(await listPublicFlares(channel.slug, { id }), []);
  } finally { f.close(); }
});
