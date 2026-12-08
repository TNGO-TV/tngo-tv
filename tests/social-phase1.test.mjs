import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE channels(id TEXT,organization_id TEXT,slug TEXT,channel_type TEXT,verification_status TEXT); CREATE TABLE channel_memberships(channel_id TEXT,organization_id TEXT,account_user_id TEXT,status TEXT,role TEXT);",
  );
  raw.exec(await readFile(new URL("../drizzle/0081_social_phase1.sql", import.meta.url), "utf8"));
  raw.exec(
    await readFile(
      new URL("../drizzle/0083_social_stories_comments_settings.sql", import.meta.url),
      "utf8",
    ),
  );
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return { meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(stmts) {
      raw.exec("BEGIN");
      try {
        for (const s of stmts) await s.run();
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const domain = await load("lib/domain/social.ts");
  let user = { accountUserId: "account-a", displayName: "", email: "a@fixture.invalid" };
  const service = await load("lib/server/social.ts", {
    ...domain,
    getD1: () => db,
    getCustomerContext: () => ({ user }),
    requireSameOrigin: () => null,
  });
  const request = new Request("https://fixture.invalid/api/social/me", { method: "POST" });
  const profiles = [];
  for (const [i, name] of ["A", "B", "C"].entries()) {
    user = { ...user, accountUserId: "account-" + i };
    profiles.push(
      await service.saveSocialProfile(request, { name, bio: "", type: "brand", verified: 1 }),
    );
  }
  const image = (profile, flare = null, position = 0) => {
    const id = crypto.randomUUID();
    raw
      .prepare(
        "INSERT INTO social_images(id,profile_id,flare_id,position,object_key,width,height,created_at) VALUES(?,?,?,?,?,1080,1350,?)",
      )
      .run(id, profile, flare, position, "social/" + id, new Date().toISOString());
    return id;
  };
  const create = async (profile, extra = {}) =>
    service.saveSocialFlare(profile, {
      caption: "",
      tags: [],
      status: "published",
      images: [{ id: image(profile), alt: "" }],
      ...extra,
    });
  return {
    raw,
    service,
    domain,
    profiles,
    image,
    create,
    setUser: (value) => {
      user = value;
    },
  };
}
test("Social roles are server-assigned; missing or banned sessions cannot participate", async () => {
  const f = await fixture();
  try {
    assert.equal(f.profiles[0].type, "viewer");
    assert.equal(f.profiles[0].verified, 0);
    f.setUser(null);
    await assert.rejects(
      f.service.currentSocialProfile(new Request("https://fixture.invalid")),
      (e) => e.status === 401,
    );
    f.raw.prepare("UPDATE social_profiles SET status='banned' WHERE id=?").run(f.profiles[0].id);
    f.setUser({ accountUserId: "account-0" });
    await assert.rejects(
      f.service.currentSocialProfile(new Request("https://fixture.invalid")),
      (e) => e.status === 403,
    );
  } finally {
    f.raw.close();
  }
});
test("Following feed, exclusive Hit/Miss, Flip and private Bunker persist", async () => {
  const f = await fixture();
  try {
    const [a, b, c] = f.profiles.map((p) => p.id),
      flare = await f.create(a);
    assert.equal((await f.service.listSocialFlares(b, { mode: "following" })).length, 0);
    await f.service.followProfile(b, a, true);
    assert.equal((await f.service.listSocialFlares(b, { mode: "following" })).length, 1);
    await f.service.reactToFlare(b, flare.id, "hit", true);
    const miss = await f.service.reactToFlare(b, flare.id, "miss", true);
    assert.equal(miss.hit, 0);
    assert.equal(miss.miss, 1);
    await f.service.reactToFlare(b, flare.id, "bunker", true);
    assert.equal((await f.service.listSocialFlares(b, { mode: "bunker" })).length, 1);
    assert.equal((await f.service.listSocialFlares(c, { mode: "bunker" })).length, 0);
    await f.service.followProfile(c, b, true);
    await f.service.reactToFlare(b, flare.id, "flip", true);
    assert.equal((await f.service.listSocialFlares(c, { mode: "following" })).length, 1);
    // A profile reports its published Flares, followers and following for the profile header.
    const shown = await f.service.socialProfile(c, a);
    assert.deepEqual([shown.flares_count, shown.followers_count, shown.following_count], [1, 1, 0]);
    const middle = await f.service.socialProfile(a, b);
    assert.deepEqual([middle.followers_count, middle.following_count], [1, 1]);
  } finally {
    f.raw.close();
  }
});
test("Blocking hides content both ways, including detail and profile, and removes follow edges", async () => {
  const f = await fixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      fa = await f.create(a),
      fb = await f.create(b);
    await f.service.followProfile(a, b, true);
    await f.service.followProfile(b, a, true);
    await f.service.blockProfile(a, b, true);
    assert.equal(
      (await f.service.listSocialFlares(a)).some((x) => x.id === fb.id),
      false,
    );
    assert.equal(
      (await f.service.listSocialFlares(b)).some((x) => x.id === fa.id),
      false,
    );
    await assert.rejects(f.service.getSocialFlare(a, fb.id), (e) => e.status === 404);
    await assert.rejects(f.service.socialProfile(b, a), (e) => e.status === 404);
    await assert.rejects(f.service.followProfile(b, a, true), (e) => e.status === 404);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_follows").get().n, 0);
  } finally {
    f.raw.close();
  }
});
test("Drafts, follower visibility, image ownership, reorder and version conflicts", async () => {
  const f = await fixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id);
    const images = [f.image(a), f.image(a)];
    const draft = await f.create(a, {
      status: "draft",
      images: images.map((id) => ({ id, alt: "" })),
    });
    assert.equal((await f.service.listSocialFlares(b)).length, 0);
    await assert.rejects(f.service.getSocialFlare(b, draft.id), (e) => e.status === 404);
    await assert.rejects(
      f.create(a, { images: [{ id: f.image(b), alt: "" }] }),
      (e) => e.code === "IMAGE_NOT_OWNED",
    );
    const published = await f.service.saveSocialFlare(a, {
      ...draft,
      version: draft.version,
      status: "published",
      visibility: "followers",
      images: images.reverse().map((id) => ({ id, alt: "Alt" })),
      tags: [],
    });
    assert.deepEqual(
      published.images.map((i) => i.id),
      images,
    );
    assert.equal((await f.service.listSocialFlares(b)).length, 0);
    await f.service.followProfile(b, a, true);
    assert.equal((await f.service.listSocialFlares(b)).length, 1);
    await assert.rejects(
      f.service.saveSocialFlare(a, { ...published, version: 1, tags: [] }),
      (e) => e.status === 409,
    );
  } finally {
    f.raw.close();
  }
});
test("Posting is atomically rate limited and reports reach the durable queue", async () => {
  const f = await fixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a);
    for (let n = 1; n < 10; n++) await f.create(a);
    await assert.rejects(f.create(a), (e) => e.status === 429);
    const result = await f.service.reportSocial(b, {
      targetType: "flare",
      targetId: flare.id,
      reason: "Spam",
      details: "",
    });
    assert.equal(result.status, "Reported");
    assert.equal(
      f.raw.prepare("SELECT target_profile_id,status FROM social_reports").get().target_profile_id,
      a,
    );
    await assert.rejects(
      f.service.reportSocial(b, {
        targetType: "message",
        targetId: flare.id,
        reason: "Spam",
        details: "",
      }),
      (e) => e.code === "INVALID_TARGET",
    );
  } finally {
    f.raw.close();
  }
});
test("WebP metadata containers are discarded and wrong shapes/animation are rejected", async () => {
  const { sanitiseFlareWebp } = await load("lib/domain/social.ts");
  function chunk(name, data) {
    const b = Buffer.alloc(8 + data.length + (data.length % 2));
    b.write(name);
    b.writeUInt32LE(data.length, 4);
    data.copy(b, 8);
    return b;
  }
  function webp(chunks) {
    const out = Buffer.concat([Buffer.from("RIFF0000WEBP"), ...chunks]);
    out.writeUInt32LE(out.length - 8, 4);
    return out;
  }
  const bits = (1079 | (1349 << 14)) >>> 0,
    pixels = Buffer.alloc(5);
  pixels[0] = 0x2f;
  pixels.writeUInt32LE(bits, 1);
  const clean = sanitiseFlareWebp(
    webp([
      chunk("EXIF", Buffer.from("GPS location")),
      chunk("VP8L", pixels),
      chunk("XMP ", Buffer.from("location")),
    ]),
  );
  assert.equal(clean.width, 1080);
  assert.equal(clean.height, 1350);
  assert.equal(Buffer.from(clean.bytes).includes(Buffer.from("GPS")), false);
  assert.throws(() =>
    sanitiseFlareWebp(webp([chunk("ANIM", Buffer.alloc(8)), chunk("VP8L", pixels)])),
  );
  pixels.writeUInt32LE((1079 | (1079 << 14)) >>> 0, 1);
  assert.throws(() => sanitiseFlareWebp(webp([chunk("VP8L", pixels)])));
});
