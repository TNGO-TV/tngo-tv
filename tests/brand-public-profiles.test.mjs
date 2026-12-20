import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { load, insert } from "./helpers/studios-fixture.mjs";
async function fixture(
  existingSlug,
  { beforeArtworkRevisions = false, channelKind = "manufacturer" } = {},
) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort()) {
    if (beforeArtworkRevisions && Number(file.slice(0, 4)) >= 44) break;
    raw.exec(await readFile("drizzle/" + file, "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  // Exercise the historical artwork migration with today's additive audit shape;
  // retain all historical revision triggers being tested below.
  if (beforeArtworkRevisions)
    raw.exec("ALTER TABLE channel_audit_events ADD COLUMN actor_account_user_id TEXT");
  let queryCount = 0,
    beforeBatch = null;
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      queryCount++;
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      queryCount++;
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      if (beforeBatch) {
        const callback = beforeBatch;
        beforeBatch = null;
        callback();
      }
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const deps = {
    actorUserId: () => "fixture-owner",
    getD1: () => db,
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requestId: () => crypto.randomUUID(),
    ...(await load("lib/server/crypto.ts")),
  };
  Object.assign(
    deps,
    await load("lib/server/brand-studio.ts", deps),
    await load("lib/domain/channel-studio.ts"),
  );
  const helpers = await load("lib/server/brand-public-profiles.ts", deps);
  const resolver = await load("lib/server/founding-brand-channels.ts", {
    ...deps,
    ...helpers,
    ...(await load("lib/domain/manufacturer-channels.ts")),
  });
  const request = new Request("https://fixture.test/action");
  const existing = existingSlug
    ? raw.prepare("SELECT * FROM channels WHERE slug=?").get(existingSlug)
    : null;
  const channelId = existing?.id ?? "new-manufacturer";
  const slug = existing?.slug ?? "new-manufacturer";
  if (!existing)
    insert(raw, "channels", {
      id: channelId,
      organization_id: "org_tngo",
      slug: "new-manufacturer",
      name: "New Manufacturer",
      channel_type: channelKind,
      verification_status: "pending",
      publishing_status: "draft",
      version: 1,
    });
  if (!existing)
    insert(raw, "channel_studio_workspaces", {
      channel_id: channelId,
      organization_id: "org_tngo",
      status: "active",
      template_key: "standard_channel_v1",
      template_version: 1,
      terms_version: "manufacturer_media_terms_v1",
      created_by: "owner@fixture.test",
      updated_by: "owner@fixture.test",
      version: 1,
    });
  if (channelKind === "creator")
    insert(raw, "organization_memberships", {
      id: "creator-owner",
      account_user_id: "fixture-owner",
      organization_id: "org_tngo",
      user_email: "owner@fixture.test",
      role: "owner",
      status: "active",
    });
  function artwork(slot, status = "approved") {
    const spec = deps.CHANNEL_ARTWORK_SPECS.find((s) => s.slot === slot);
    insert(raw, "media_assets", {
      id: "asset-" + slot,
      organization_id: "org_tngo",
      kind: "channel_artwork",
      storage_key: "private/" + slot,
      status: "ready",
      archive_provider: "r2_owned",
      mime_type: "image/png",
      byte_size: 16,
      sha256: "374708fff7719dd5979ec875d56cd2286f6d3cf7ec317a3b25632aab28ec37bb",
    });
    insert(raw, "channel_artwork_assets", {
      id: "art-" + slot,
      organization_id: "org_tngo",
      channel_id: channelId,
      slot,
      asset_id: "asset-" + slot,
      width: spec.width,
      height: spec.height,
      alt_text: "Authentic " + slot,
      status,
      submitted_by: "editor@fixture.test",
      reviewed_by: status === "approved" ? "owner@fixture.test" : null,
      reviewed_at: status === "approved" ? "2026-10-01T00:00:00Z" : null,
      version: 1,
    });
  }
  const draft = {
    description: "An authentic manufacturer channel.",
    officialContactUrl: "https://brand.example/contact",
    recipients: [{ id: "sales", label: "Sales", email: "sales@brand.example" }],
  };
  const save = (expectedVersion, fields = {}) =>
    helpers.saveBrandPublicProfile(
      channelId,
      "editor@fixture.test",
      request,
      { expectedVersion, ...draft, ...fields },
      "brand_editor",
      channelKind,
    );
  const review = (expectedVersion, action = "publish", fields = {}) =>
    helpers.reviewBrandPublicProfile(
      slug,
      "owner@fixture.test",
      request,
      {
        expectedVersion,
        action,
        officialChannelDisclosure: "From New Manufacturer’s official channel.",
        ...fields,
      },
      channelKind,
    );
  return {
    raw,
    db,
    deps,
    helpers,
    resolver,
    request,
    channelId,
    artwork,
    draft,
    save,
    review,
    setRace(fn) {
      beforeBatch = fn;
    },
    resetCount() {
      queryCount = 0;
    },
    count: () => queryCount,
    close: () => raw.close(),
  };
}
test("new brand publishes approved exact assets, keeps later profile drafts private, and withdraws", async () => {
  const f = await fixture();
  try {
    assert.equal((await f.helpers.getBrandPublicProfile(f.channelId)).version, 0);
    await f.save(0);
    assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
    await assert.rejects(f.review(1), (error) => error.code === "PROFILE_APPROVAL_REQUIRED");
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    assert.equal(await f.resolver.getVerifiedBrandChannel("new-manufacturer"), null);
    const published = await f.review(1);
    assert.equal(published.status, "published");
    assert.equal(published.version, 2);
    assert.ok(
      (await f.resolver.getVerifiedFoundingBrandChannels()).some(
        (c) => c.slug === "new-manufacturer",
      ),
    );
    const publicProfile = await f.helpers.getPublishedBrandProfile("new-manufacturer");
    assert.equal(publicProfile.name, "New Manufacturer");
    assert.equal(publicProfile.logo.hero, publicProfile.logo.card);
    const publicLogo = new URL(publicProfile.logo.hero, "https://tngo.local");
    assert.equal(
      publicLogo.searchParams.get("v"),
      (await f.helpers.getPublishedBrandArtwork("new-manufacturer", "logo_on_light")).version,
    );
    assert.ok(!JSON.stringify(publicProfile).includes("storageKey"));
    assert.equal(
      f.raw
        .prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?")
        .get(f.channelId).n,
      1,
    );
    await f.save(2, { description: "A later private draft." });
    assert.equal(
      (await f.resolver.getVerifiedBrandChannel("new-manufacturer")).description,
      f.draft.description,
    );
    f.artwork("compact_mark", "pending_review");
    assert.ok(
      await f.helpers.getPublishedBrandProfile("new-manufacturer"),
      "optional draft is not part of published identity",
    );
    f.resetCount();
    assert.equal((await f.helpers.getPublishedBrandProfiles()).length, 1);
    assert.equal(f.count(), 3, "directory uses three queries regardless of brand count");
    await f.review(3, "withdraw");
    assert.equal(await f.resolver.getVerifiedBrandChannel("new-manufacturer"), null);
    assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
    assert.equal(
      await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero"),
      null,
    );
  } finally {
    f.close();
  }
});
test("a brand without a portrait hero publishes and phones get no portrait source", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero"]) f.artwork(slot);
    assert.equal((await f.review(1)).status, "published");
    const publicProfile = await f.helpers.getPublishedBrandProfile("new-manufacturer");
    assert.ok(publicProfile.hero.image.endsWith("/channel_hero"));
    assert.equal(publicProfile.hero.mobileImage, undefined);
  } finally {
    f.close();
  }
});
test("stale publication is rejected and asset changes revoke exact public projection", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    await assert.rejects(f.review(1), (e) => e.code === "PROFILE_VERSION_CONFLICT");
    f.raw.exec(
      "UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE slot='channel_hero'",
    );
    assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
    assert.equal(
      await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero"),
      null,
    );
  } finally {
    f.close();
  }
});
test("publication race rolls back new disclosure, channel activation and audit", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    f.setRace(() =>
      f.raw.exec(
        "UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE slot='channel_hero'",
      ),
    );
    await assert.rejects(f.review(1), (e) => e.code === "PROFILE_VERSION_CONFLICT");
    assert.equal(
      f.raw.prepare("SELECT publishing_status FROM channels WHERE id=?").get(f.channelId)
        .publishing_status,
      "draft",
    );
    assert.equal(
      f.raw
        .prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?")
        .get(f.channelId).n,
      0,
    );
    assert.equal(
      f.raw
        .prepare(
          "SELECT COUNT(*) AS n FROM channel_audit_events WHERE action='channel_public_profile.published'",
        )
        .get().n,
      0,
    );
    assert.equal((await f.helpers.getBrandPublicProfile(f.channelId)).version, 1);
  } finally {
    f.close();
  }
});
test("safe input and draft CAS reject invalid URLs, duplicate routes and stale writers", async () => {
  const f = await fixture();
  try {
    for (const officialContactUrl of [
      "javascript:alert(1)",
      "http://brand.example",
      "https://user:secret@brand.example",
    ])
      await assert.rejects(
        f.save(0, { officialContactUrl }),
        (e) => e.code === "PROFILE_URL_INVALID",
      );
    await assert.rejects(
      f.save(0, { recipients: [f.draft.recipients[0], f.draft.recipients[0]] }),
      (e) => e.code === "PROFILE_ROUTE_DUPLICATE",
    );
    await f.save(0);
    await assert.rejects(f.save(0), (e) => e.code === "PROFILE_VERSION_CONFLICT");
    assert.equal(
      f.raw
        .prepare(
          "SELECT COUNT(*) AS n FROM channel_audit_events WHERE action='channel_public_profile.saved'",
        )
        .get().n,
      1,
    );
  } finally {
    f.close();
  }
});
test("founding brand never falls back to old static presentation after withdrawal", async () => {
  const f = await fixture("pof-usa");
  try {
    assert.equal(await f.resolver.getVerifiedBrandChannel("pof-usa"), null);
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    await f.review(2, "withdraw");
    // Even a separate channel reactivation cannot undo explicit profile withdrawal.
    f.raw
      .prepare(
        "UPDATE channels SET publishing_status='active',verification_status='verified' WHERE id=?",
      )
      .run(f.channelId);
    assert.equal(await f.resolver.getVerifiedBrandChannel("pof-usa"), null);
    assert.ok(
      !(await f.resolver.getVerifiedFoundingBrandChannels()).some((c) => c.slug === "pof-usa"),
    );
  } finally {
    f.close();
  }
});
test("asset readiness race cannot commit profile approval or its new disclosure", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    f.setRace(() =>
      f.raw.exec("UPDATE media_assets SET status='error' WHERE id='asset-channel_hero'"),
    );
    await assert.rejects(f.review(1), (e) => e.code === "PROFILE_VERSION_CONFLICT");
    assert.equal(
      f.raw
        .prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?")
        .get(f.channelId).n,
      0,
    );
    assert.equal((await f.helpers.getBrandPublicProfile(f.channelId)).version, 1);
  } finally {
    f.close();
  }
});
test("thirty approved profiles use a bounded directory query count", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    const original = JSON.parse(
      f.raw
        .prepare("SELECT published_json FROM channel_public_profiles WHERE channel_id=?")
        .get(f.channelId).published_json,
    );
    for (let i = 1; i < 30; i++) {
      const id = `additional-brand-${i}`,
        name = `Additional Brand ${i}`;
      insert(f.raw, "channels", {
        id,
        organization_id: "org_tngo",
        slug: id,
        name,
        channel_type: "manufacturer",
        verification_status: "verified",
        publishing_status: "active",
        version: 2,
      });
      insert(f.raw, "channel_studio_workspaces", {
        channel_id: id,
        organization_id: "org_tngo",
        status: "active",
        template_key: "standard_channel_v1",
        template_version: 1,
        terms_version: "manufacturer_media_terms_v1",
        created_by: "owner@fixture.test",
        updated_by: "owner@fixture.test",
        version: 1,
      });
      const snapshot = structuredClone(original);
      snapshot.name = name;
      for (const artwork of snapshot.artwork) {
        artwork.id = `${id}-${artwork.slot}`;
        artwork.channelId = id;
        const spec = f.deps.CHANNEL_ARTWORK_SPECS.find((s) => s.slot === artwork.slot);
        insert(f.raw, "channel_artwork_assets", {
          id: artwork.id,
          organization_id: "org_tngo",
          channel_id: id,
          slot: artwork.slot,
          asset_id: artwork.assetId,
          width: spec.width,
          height: spec.height,
          alt_text: artwork.alt,
          status: "approved",
          submitted_by: "owner@fixture.test",
          reviewed_by: artwork.reviewedBy,
          reviewed_at: artwork.reviewedAt,
          version: artwork.version,
        });
      }
      for (const disclosure of snapshot.disclosures) {
        disclosure.id = `${id}-disclosure`;
        disclosure.channelId = id;
        insert(f.raw, "channel_relationship_disclosures", {
          id: disclosure.id,
          organization_id: "org_tngo",
          channel_id: id,
          disclosure_kind: disclosure.kind,
          disclosure_text: disclosure.text,
          version: disclosure.version,
          status: "active",
          recorded_by: "owner@fixture.test",
        });
      }
      insert(f.raw, "channel_public_profiles", {
        channel_id: id,
        organization_id: "org_tngo",
        draft_json: JSON.stringify(f.draft),
        published_json: JSON.stringify(snapshot),
        status: "published",
        version: 2,
        publication_token: id,
        updated_by: "owner@fixture.test",
        published_by: "owner@fixture.test",
        published_at: "2026-10-01",
      });
    }
    f.resetCount();
    assert.equal((await f.helpers.getPublishedBrandProfiles()).length, 30);
    assert.equal(f.count(), 3);
    f.resetCount();
    assert.equal(
      (await f.resolver.getVerifiedFoundingBrandChannels()).filter(
        (c) => c.slug === "new-manufacturer" || c.slug.startsWith("additional-brand-"),
      ).length,
      30,
    );
    // 3 bounded channel_public_profiles queries + 1 bounded brand_onboarding_packs query
    assert.equal(f.count(), 4);
  } finally {
    f.close();
  }
});

test("explicit owner disclosure edits append versions and suspended workspaces fail closed", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    await f.review(2, "publish", {
      officialChannelDisclosure: "Official manufacturer programming supplied by New Manufacturer.",
    });
    assert.equal(
      (await f.helpers.getPublishedBrandProfile("new-manufacturer")).officialChannelDisclosure,
      "Official manufacturer programming supplied by New Manufacturer.",
    );
    assert.equal(
      f.raw
        .prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?")
        .get(f.channelId).n,
      2,
    );
    f.raw
      .prepare(
        "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
      )
      .run(f.channelId);
    assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
    assert.equal(
      await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero"),
      null,
    );
  } finally {
    f.close();
  }
});

test("profile HTTP routes require scoped editor or same-origin owner authorization before writes", async () => {
  const f = await fixture();
  try {
    const denial = new Response("Forbidden", { status: 403 });
    let writes = 0;
    const brand = await load("app/api/brand-studio/channels/[slug]/public-profile/route.ts", {
      requireBrandChannel: async (_request, slug, role, options) => {
        assert.equal(slug, "new-manufacturer");
        assert.equal(role, "brand_editor");
        assert.equal(options.sameOrigin, true);
        return { response: denial };
      },
      saveBrandPublicProfile: async () => {
        writes++;
      },
    });
    assert.equal(
      (
        await brand.POST(new Request("https://fixture.test", { method: "POST" }), {
          params: Promise.resolve({ slug: "new-manufacturer" }),
        })
      ).status,
      403,
    );
    const owner = await load("app/api/studio/brand-public-profiles/[slug]/route.ts", {
      requireStudioOwner: async (_request, options) => {
        assert.equal(options.sameOrigin, true);
        return { response: denial };
      },
      reviewBrandPublicProfile: async () => {
        writes++;
      },
    });
    assert.equal(
      (
        await owner.POST(new Request("https://fixture.test", { method: "POST" }), {
          params: Promise.resolve({ slug: "new-manufacturer" }),
        })
      ).status,
      403,
    );
    assert.equal(writes, 0);
  } finally {
    f.close();
  }
});

test("anonymous artwork delivers only approved snapshot bytes and never exposes private storage keys", async () => {
  const f = await fixture();
  try {
    await f.save(0);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    let reads = 0;
    const route = await load("app/api/v1/brand-artwork/[slug]/[slot]/route.ts", {
      ...f.helpers,
      ...(await load("lib/server/retained-image.ts", f.deps)),
      getMediaBucket: () => ({
        async get(key) {
          reads++;
          assert.equal(key, "private/channel_hero");
          return {
            arrayBuffer: async () => new Uint8Array(16).buffer,
            size: 16,
            httpEtag: '"fixture"',
            customMetadata: {
              organization: "org_tngo",
              channel: f.channelId,
              slot: "channel_hero",
              sha256: "374708fff7719dd5979ec875d56cd2286f6d3cf7ec317a3b25632aab28ec37bb",
            },
          };
        },
      }),
    });
    const context = { params: Promise.resolve({ slug: "new-manufacturer", slot: "channel_hero" }) };
    const response = await route.GET(f.request, context);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.arrayBuffer()).byteLength, 16);
    assert.ok(!JSON.stringify([...response.headers]).includes("private/"));
    await f.review(2, "withdraw");
    assert.equal((await route.GET(f.request, context)).status, 404);
    assert.equal(reads, 1);
  } finally {
    f.close();
  }
});

test("artwork approval identity cannot be redirected to different bytes", async () => {
  const f = await fixture();
  try {
    f.artwork("channel_hero");
    for (const [column, value] of [
      ["storage_key", "other/private-key"],
      ["sha256", "different"],
      ["mime_type", "text/html"],
      ["byte_size", 999],
      ["archive_provider", "external"],
    ])
      assert.throws(
        () =>
          f.raw
            .prepare(`UPDATE media_assets SET ${column}=? WHERE id='asset-channel_hero'`)
            .run(value),
        /artwork bytes are immutable/,
      );
    f.raw.exec("UPDATE media_assets SET status='error' WHERE id='asset-channel_hero'");
    assert.equal(
      f.raw.prepare("SELECT status FROM media_assets WHERE id='asset-channel_hero'").get().status,
      "error",
    );
  } finally {
    f.close();
  }
});

test("profile updates and customer stories stay bounded and destinations reject executable URLs", async () => {
  const f = await fixture();
  try {
    const valid = {
      ...f.draft,
      websiteUrl: "https://example.com",
      updates: [
        {
          title: "Brand news",
          description: "A reviewed announcement.",
          url: "https://example.com/news",
          kind: "News",
        },
      ],
      userExperienceVideoIds: ["public-video"],
    };
    const checked = f.helpers.validateBrandProfileDraft(valid);
    assert.equal(checked.updates.length, 1);
    assert.deepEqual(checked.userExperienceVideoIds, ["public-video"]);
    assert.throws(() =>
      f.helpers.validateBrandProfileDraft({ ...valid, websiteUrl: "javascript:alert(1)" }),
    );
    assert.throws(() =>
      f.helpers.validateBrandProfileDraft({ ...valid, updates: Array(4).fill(valid.updates[0]) }),
    );
    assert.throws(() =>
      f.helpers.validateBrandProfileDraft({ ...valid, userExperienceVideoIds: ["same", "same"] }),
    );
  } finally {
    f.raw.close();
  }
});

test("customer stories and updates persist privately until profile review", async () => {
  const f = await fixture();
  try {
    const fields = {
      websiteUrl: "https://brand.example/",
      userExperienceVideoIds: ["reviewed-story"],
      updates: [
        {
          kind: "News",
          title: "Company update",
          description: "Reviewed brand news.",
          url: "https://brand.example/news",
        },
      ],
    };
    await f.save(0, fields);
    assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    const published = await f.helpers.getPublishedBrandProfile("new-manufacturer");
    assert.equal(published.websiteUrl, fields.websiteUrl);
    assert.deepEqual(published.updates, fields.updates);
    assert.deepEqual(published.userExperienceVideoIds, fields.userExperienceVideoIds);
    await f.save(2, { ...fields, updates: [] });
    assert.equal((await f.helpers.getPublishedBrandProfile("new-manufacturer")).updates.length, 1);
  } finally {
    f.close();
  }
});

function neutralHeroPng() {
  const chunk = (name, data) => {
    const content = Buffer.concat([Buffer.from(name), data]);
    let crc = 0xffffffff;
    for (const byte of content) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const length = Buffer.alloc(4),
      checksum = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, content, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2560, 0);
  header.writeUInt32BE(1440, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc((2560 + 1) * 1440))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function artworkRoutes(f) {
  const bytes = neutralHeroPng(),
    objects = new Map();
  insert(f.raw, "organization_memberships", {
    id: "artwork-route-owner",
    account_user_id: "fixture-artwork-owner",
    organization_id: "org_tngo",
    user_email: "replacement-editor@fixture.test",
    role: "owner",
    status: "active",
  });
  const deps = {
    ...f.deps,
    ...(await load("lib/server/retained-image.ts", f.deps)),
    ...(await load("lib/server/channel-artwork.ts")),
    ...(await load("lib/server/channel-artwork-mutations.ts")),
    actorUserId: () => "fixture-artwork-owner",
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requireBrandChannel: async () => ({
      channel: {
        id: f.channelId,
        slug: "new-manufacturer",
        name: "New Manufacturer",
        role: "owner",
      },
      principal: { organizationId: "org_tngo", actor: "replacement-editor@fixture.test" },
    }),
    getMediaBucket: () => ({
      async head(key) {
        return objects.has(key) ? { size: objects.get(key).byteLength } : null;
      },
      async put(key, body, options) {
        assert.deepEqual(options.onlyIf, { etagDoesNotMatch: "*" });
        if (objects.has(key)) return null;
        objects.set(key, { body, customMetadata: options.customMetadata });
        return { size: body.byteLength };
      },
      async get(key) {
        const value = objects.get(key);
        return value
          ? {
              ...value,
              arrayBuffer: async () => value.body,
              size: value.body.byteLength,
              httpEtag: "fixture",
            }
          : null;
      },
    }),
  };
  const uploads = await load("app/api/brand-studio/channels/[slug]/artwork/route.ts", deps);
  const review = await load("app/api/brand-studio/channels/[slug]/artwork/[slot]/route.ts", deps);
  const context = { params: Promise.resolve({ slug: "new-manufacturer", slot: "channel_hero" }) };
  return {
    bytes,
    upload: () => {
      const form = new FormData();
      form.set("slot", "channel_hero");
      form.set("altText", "Replacement private hero");
      form.set(
        "expectedVersion",
        String(
          f.raw
            .prepare(
              "SELECT version FROM channel_artwork_assets WHERE channel_id=? AND slot='channel_hero'",
            )
            .get(f.channelId)?.version ?? 0,
        ),
      );
      form.set("file", new File([bytes], "neutral-hero.png", { type: "image/png" }));
      return uploads.POST(
        new Request("https://fixture.test/upload", { method: "POST", body: form }),
        context,
      );
    },
    review: (expectedVersion, status) =>
      review.PATCH(
        new Request("https://fixture.test/review", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion, status }),
        }),
        context,
      ),
    preview: () => review.GET(f.request, context),
  };
}

async function publishedFixture() {
  const f = await fixture();
  await f.save(0);
  for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
  await f.review(1);
  return f;
}

test("real replacement upload and approval preserve live artwork until explicit profile publication", async (t) => {
  const f = await publishedFixture();
  t.after(f.close);
  const routes = await artworkRoutes(f);
  const uploaded = await routes.upload();
  assert.equal(uploaded.status, 200, await uploaded.clone().text());
  const replacement = (await uploaded.json()).artwork;
  assert.equal(replacement.status, "pending_review");
  assert.equal(replacement.version, 2);
  assert.equal(replacement.submittedBy, "replacement-editor@fixture.test");
  assert.equal(
    (await f.helpers.getBrandPublicProfile(f.channelId)).artwork.find(
      (a) => a.slot === "channel_hero",
    ).ready,
    false,
  );
  assert.equal(
    (await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero")).storageKey,
    "private/channel_hero",
  );
  assert.equal((await f.helpers.getPublishedBrandProfiles()).length, 1);
  assert.deepEqual(Buffer.from(await (await routes.preview()).arrayBuffer()), routes.bytes);
  assert.equal((await (await routes.upload()).json()).replayed, true);
  await assert.rejects(f.review(2), (e) => e.code === "PROFILE_APPROVAL_REQUIRED");
  const approved = await routes.review(2, "approved");
  assert.equal(approved.status, 200, await approved.clone().text());
  assert.equal(
    (await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero")).storageKey,
    "private/channel_hero",
  );
  assert.equal(
    JSON.parse(
      f.raw
        .prepare("SELECT published_json FROM channel_public_profiles WHERE channel_id=?")
        .get(f.channelId).published_json,
    ).artwork.find((a) => a.slot === "channel_hero").version,
    1,
  );
  await f.review(2);
  const live = await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero");
  assert.match(live.storageKey, /^channel-artwork\/org_tngo\//);
  assert.equal(live.byteSize, routes.bytes.byteLength);
  assert.equal(
    (await f.helpers.getPublishedBrandProfile("new-manufacturer")).hero.alt,
    "Replacement private hero",
  );
});

test("hiding a replacement revokes live revisions; reapproval cannot revive an old snapshot", async (t) => {
  const f = await publishedFixture();
  t.after(f.close);
  const routes = await artworkRoutes(f);
  assert.equal((await routes.upload()).status, 200);
  assert.equal((await routes.review(2, "approved")).status, 200);
  assert.equal((await routes.review(3, "hidden")).status, 200);
  assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
  assert.equal(await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero"), null);
  assert.equal(
    f.raw
      .prepare(
        "SELECT COUNT(*) AS n FROM channel_artwork_revocations WHERE artwork_id='art-channel_hero'",
      )
      .get().n,
    2,
  );
  assert.equal((await routes.review(4, "approved")).status, 200);
  assert.equal(
    await f.helpers.getPublishedBrandProfile("new-manufacturer"),
    null,
    "fresh approval does not undo an immutable revocation",
  );
  assert.throws(() => f.raw.exec("DELETE FROM channel_artwork_revocations"), /cannot be deleted/);
  assert.throws(
    () => f.raw.exec("UPDATE channel_artwork_approved_versions SET alt_text='redirected'"),
    /immutable/,
  );
  await f.review(2);
  assert.ok(await f.helpers.getPublishedBrandProfile("new-manufacturer"));
});

test("historical live bytes remain immutable and readiness failures still remove the profile", async (t) => {
  const f = await publishedFixture();
  t.after(f.close);
  const routes = await artworkRoutes(f);
  assert.equal((await routes.upload()).status, 200);
  assert.throws(
    () =>
      f.raw.exec(
        "UPDATE media_assets SET storage_key='private/redirected' WHERE id='asset-channel_hero'",
      ),
    /artwork bytes are immutable/,
  );
  f.raw.exec("UPDATE media_assets SET status='error' WHERE id='asset-channel_hero'");
  assert.equal(await f.helpers.getPublishedBrandProfile("new-manufacturer"), null);
  assert.equal(await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero"), null);
});

test("revision migration backfills only existing exact approvals and retains live profile", async (t) => {
  const f = await fixture(undefined, { beforeArtworkRevisions: true });
  t.after(f.close);
  await f.save(0);
  for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
  f.artwork("compact_mark", "pending_review");
  await f.review(1);
  f.raw.exec(await readFile("drizzle/0045_channel_artwork_revisions.sql", "utf8"));
  assert.equal(
    f.raw.prepare("SELECT COUNT(*) AS n FROM channel_artwork_approved_versions").get().n,
    3,
  );
  assert.ok(await f.helpers.getPublishedBrandProfile("new-manufacturer"));
  assert.throws(
    () =>
      f.raw.exec(
        "INSERT INTO channel_artwork_approved_versions SELECT id,version+1,organization_id,channel_id,slot,asset_id,alt_text,status,reviewed_by,reviewed_at FROM channel_artwork_approved_versions LIMIT 1",
      ),
    /exact reviewed revision/,
  );
});

test("failed owner review rolls back slot revocation with its audit", async (t) => {
  const f = await publishedFixture();
  t.after(f.close);
  const routes = await artworkRoutes(f);
  assert.equal((await routes.upload()).status, 200);
  f.raw.exec(
    "CREATE TRIGGER fixture_fail BEFORE INSERT ON channel_audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await routes.review(2, "hidden")).status, 500);
  assert.equal(
    f.raw.prepare("SELECT status FROM channel_artwork_assets WHERE id='art-channel_hero'").get()
      .status,
    "pending_review",
  );
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_artwork_revocations").get().n, 0);
  assert.equal(
    (await f.helpers.getPublishedBrandArtwork("new-manufacturer", "channel_hero")).storageKey,
    "private/channel_hero",
  );
});

test("Creator profile drafts require a separately verified identity and exact approved artwork before public projection", async () => {
  const f = await fixture(undefined, { channelKind: "creator" });
  try {
    await f.save(0, {
      description: "Creator public introduction.",
      officialContactUrl: "",
      recipients: [],
    });
    assert.equal(await f.helpers.getPublishedBrandProfile(f.channelId, "creator"), null);
    await assert.rejects(
      f.review(1),
      (error) => error.code === "PROFILE_IDENTITY_APPROVAL_REQUIRED",
    );
    assert.equal(
      f.raw.prepare("SELECT verification_status FROM channels WHERE id=?").get(f.channelId)
        .verification_status,
      "pending",
    );
    f.raw.prepare("UPDATE channels SET verification_status='verified' WHERE id=?").run(f.channelId);
    await assert.rejects(f.review(1), (error) => error.code === "PROFILE_APPROVAL_REQUIRED");
    for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
    await f.review(1);
    const creator = await f.helpers.getPublishedBrandProfile(f.channelId, "creator");
    assert.equal(creator.description, "Creator public introduction.");
    assert.equal(creator.channelPath, "/creators/" + f.channelId);
    assert.ok(creator.hero.image.startsWith("/api/v1/creator-artwork/"));
    assert.equal(
      await f.helpers.getPublishedBrandProfile(f.channelId),
      null,
      "Creator never enters Brand projection",
    );
    await f.save(2, { description: "New private draft.", officialContactUrl: "", recipients: [] });
    assert.equal(
      (await f.helpers.getPublishedBrandProfile(f.channelId, "creator")).description,
      "Creator public introduction.",
    );
    await f.review(3, "withdraw");
    assert.equal(await f.helpers.getPublishedBrandProfile(f.channelId, "creator"), null);
  } finally {
    f.close();
  }
});
test("Creator publication rechecks identity verification and owner membership at transaction entry", async () => {
  for (const scenario of ["identity", "owner"]) {
    const f = await fixture(undefined, { channelKind: "creator" });
    try {
      await f.save(0);
      for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
      f.raw
        .prepare("UPDATE channels SET verification_status='verified' WHERE id=?")
        .run(f.channelId);
      f.setRace(() =>
        scenario === "identity"
          ? f.raw
              .prepare("UPDATE channels SET verification_status='pending' WHERE id=?")
              .run(f.channelId)
          : f.raw.exec(
              "UPDATE organization_memberships SET status='revoked' WHERE id='creator-owner'",
            ),
      );
      await assert.rejects(f.review(1), (error) => error.code === "PROFILE_VERSION_CONFLICT");
      assert.equal(await f.helpers.getPublishedBrandProfile(f.channelId, "creator"), null);
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) n FROM channel_audit_events WHERE action='channel_public_profile.published'",
          )
          .get().n,
        0,
      );
      assert.equal(
        f.raw
          .prepare("SELECT count(*) n FROM channel_relationship_disclosures WHERE channel_id=?")
          .get(f.channelId).n,
        0,
      );
    } finally {
      f.close();
    }
  }
});
test("Creator contact defaults do not relax Brand validation or enable Brand customer-video fields", async () => {
  const f = await fixture(undefined, { channelKind: "creator" });
  try {
    assert.deepEqual(
      f.helpers.validateBrandProfileDraft({ description: "A Creator introduction." }, "creator"),
      { description: "A Creator introduction.", officialContactUrl: "", recipients: [] },
    );
    assert.throws(() =>
      f.helpers.validateBrandProfileDraft({ description: "A Brand introduction." }),
    );
    assert.throws(
      () =>
        f.helpers.validateBrandProfileDraft(
          { description: "A Creator introduction.", userExperienceVideoIds: ["foreign"] },
          "creator",
        ),
      (error) => error.code === "PROFILE_EXPERIENCES_INVALID",
    );
    assert.throws(
      () =>
        f.helpers.validateBrandProfileDraft(
          { description: "A Creator introduction." },
          "administrator",
        ),
      (error) => error.code === "PROFILE_KIND_INVALID",
    );
  } finally {
    f.close();
  }
});
test("suspending a Creator workspace during draft save prevents the draft and its audit", async () => {
  const f = await fixture(undefined, { channelKind: "creator" });
  try {
    f.setRace(() =>
      f.raw
        .prepare(
          "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
        )
        .run(f.channelId),
    );
    await assert.rejects(f.save(0), (error) => error.code === "PROFILE_VERSION_CONFLICT");
    assert.equal(
      f.raw
        .prepare("SELECT count(*) n FROM channel_public_profiles WHERE channel_id=?")
        .get(f.channelId).n,
      0,
    );
    assert.equal(
      f.raw
        .prepare(
          "SELECT count(*) n FROM channel_audit_events WHERE action='channel_public_profile.saved'",
        )
        .get().n,
      0,
    );
  } finally {
    f.close();
  }
});

test("brand header links: Buy Now, Catalogue, Manuals and four social networks, HTTPS on the right hosts", async () => {
  const deps = {
    getD1: () => null,
    apiError: () => null,
    requestId: () => "r",
    ...(await load("lib/server/crypto.ts")),
  };
  Object.assign(
    deps,
    await load("lib/server/brand-studio.ts", deps),
    await load("lib/domain/channel-studio.ts"),
  );
  const { validateBrandProfileDraft } = await load("lib/server/brand-public-profiles.ts", deps);
  const base = {
    description: "Rifles.",
    officialContactUrl: "https://brand.example/contact",
    recipients: [{ id: "sales", label: "Sales", email: "sales@brand.example" }],
  };
  const draft = validateBrandProfileDraft({
    ...base,
    buyUrl: "https://brand.example/shop",
    catalogueUrl: "https://brand.example/catalogue.pdf",
    manualsUrl: "",
    social: {
      instagram: "https://www.instagram.com/brand/",
      youtube: "https://youtube.com/@brand",
      x: "",
      facebook: "https://m.facebook.com/brand",
    },
  });
  assert.equal(draft.buyUrl, "https://brand.example/shop");
  assert.equal(draft.catalogueUrl, "https://brand.example/catalogue.pdf");
  assert.equal("manualsUrl" in draft, false);
  assert.deepEqual(Object.keys(draft.social), ["instagram", "youtube", "facebook"]);
  assert.throws(
    () => validateBrandProfileDraft({ ...base, buyUrl: "http://brand.example/shop" }),
    (e) => e.code === "PROFILE_URL_INVALID",
  );
  assert.throws(
    () =>
      validateBrandProfileDraft({ ...base, social: { instagram: "https://evil.example/brand" } }),
    (e) => e.code === "PROFILE_SOCIAL_INVALID",
  );
  assert.throws(
    () => validateBrandProfileDraft({ ...base, social: { tiktok: "https://tiktok.com/@brand" } }),
    (e) => e.code === "PROFILE_SOCIAL_INVALID",
  );
  assert.throws(
    () =>
      validateBrandProfileDraft({ description: "Me.", buyUrl: "https://me.example" }, "creator"),
    (e) => e.code === "PROFILE_SHOP_INVALID",
  );
});
