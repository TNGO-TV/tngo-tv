import { asCustomer } from "./helpers/customer-context.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { load, insert } from "./helpers/studios-fixture.mjs";
import { releasedFixture } from "./helpers/creator-release-fixture.mjs";
const sponsorReadsDomain = await load("lib/domain/sponsor-reads.ts");

const before = (row, cursor) =>
  !cursor ||
  row.publishedAt < cursor.publishedAt ||
  (row.publishedAt === cursor.publishedAt && row.id < cursor.id);
const descending = (a, b) =>
  a.publishedAt < b.publishedAt
    ? 1
    : a.publishedAt > b.publishedAt
      ? -1
      : a.id < b.id
        ? 1
        : a.id > b.id
          ? -1
          : 0;
const candidate = (kind, index, eligible = true) => ({
  id: kind + "_" + String(index).padStart(3, "0"),
  publishedAt: new Date(Date.UTC(2026, 9, 8, 12, 0, index % 7)).toISOString(),
  film: eligible
    ? {
        id: kind + "_" + String(index).padStart(3, "0"),
        title: "Reviewed " + kind,
        description: "Approved",
        shortForm: true,
        channelSlug: kind,
        channelName: kind,
        disclosure: "Published by " + kind,
        artworkPath: null,
        durationMs: 60000,
      }
    : null,
});
async function serviceFixture(brands, creators) {
  const calls = [];
  const read = (rows) => async (channel, cursor) => {
    calls.push({ channel, cursor });
    return rows
      .filter((r) => before(r, cursor) && (!channel || r.id.startsWith(channel + "_")))
      .sort(descending)
      .slice(0, 49);
  };
  const service = await load("lib/server/public-flares.ts", {
    getPublicBrandShortFormCandidates: read(brands),
    getPublicCreatorShortFormCandidates: read(creators),
  });
  return { ...service, calls };
}
test("mixed Brand/Creator pages retain global chronology, ties and every eligible item exactly once", async () => {
  const brands = Array.from({ length: 75 }, (_, i) => candidate("brand", i, i % 4 !== 0));
  const creators = Array.from({ length: 80 }, (_, i) => candidate("creator", i, i % 5 !== 0));
  const f = await serviceFixture(brands, creators),
    ids = [];
  let cursor = null,
    pages = 0;
  do {
    const page = await f.getPublicFlaresPage(null, cursor);
    assert.ok(page.items.length <= 24);
    ids.push(...page.items.map((r) => r.id));
    if (page.next && cursor) assert.ok(before(page.next, cursor));
    cursor = page.next;
    assert.ok(++pages < 10);
  } while (cursor);
  assert.deepEqual(
    ids,
    [...brands, ...creators]
      .filter((r) => r.film)
      .sort(descending)
      .map((r) => r.id),
  );
  assert.equal(new Set(ids).size, ids.length);
  const one = await f.getPublicFlaresPage("creator", null);
  assert.ok(one.items.every((r) => r.channelSlug === "creator"));
});
test("filtered candidate batches advance safely without skipping older approved videos", async () => {
  const rejected = Array.from({ length: 100 }, (_, i) => ({
    ...candidate(i % 2 ? "brand" : "creator", i, false),
    publishedAt: "2026-10-09T00:00:00.000Z",
  }));
  const approved = { ...candidate("creator", 999), publishedAt: "2026-10-08T00:00:00.000Z" };
  const f = await serviceFixture(
    rejected.filter((r) => r.id.startsWith("brand")),
    rejected.filter((r) => r.id.startsWith("creator")).concat(approved),
  );
  const ids = [];
  let cursor = null,
    empty = 0;
  do {
    const page = await f.getPublicFlaresPage(null, cursor);
    if (!page.items.length) empty++;
    ids.push(...page.items.map((r) => r.id));
    cursor = page.next;
  } while (cursor);
  assert.ok(empty >= 2);
  assert.deepEqual(ids, [approved.id]);
});
test("a failed source cannot return a misleading successful partial feed", async () => {
  const f = await load("lib/server/public-flares.ts", {
    getPublicBrandShortFormCandidates: async () => {
      throw new Error("unavailable");
    },
    getPublicCreatorShortFormCandidates: async () => [candidate("creator", 1)],
  });
  await assert.rejects(f.getPublicFlaresPage(null, null), /unavailable/);
});
async function creatorFeedFixture(t, options = {}) {
  const f = await releasedFixture(t, { custody: "retained", ...options });
  const provider = f.raw
    .prepare("SELECT provider_asset_id AS id FROM media_assets WHERE id='film_asset'")
    .get().id;
  f.raw.exec("DELETE FROM media_asset_video_metadata WHERE asset_id='film_asset'");
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: "film_asset",
    organization_id: "org_tngo",
    provider_asset_id: provider,
    width: 1080,
    height: 1920,
    duration_ms: 60000,
    verified_at: "2026-10-08T00:00:00Z",
  });
  const deps = { ...f.deps, ...f.creators, ...f.short, muxPlaybackConfigured: () => true };
  Object.assign(
    deps,
    await load("lib/server/public-creator-film.ts", { ...deps, ...sponsorReadsDomain, env: {} }),
  );
  for (const file of [
    "lib/domain/manufacturer-channels.ts",
    "lib/domain/original-video-selection.ts",
    "lib/domain/founding-brand-media-review.ts",
  ])
    Object.assign(deps, await load(file, deps));
  Object.assign(
    deps,
    await load("lib/server/public-watch-film.ts", {
      ...deps,
      getVerifiedFoundingBrandChannels: async () => [],
      getVerifiedBrandChannel: async () => null,
    }),
  );
  Object.assign(deps, await load("lib/server/public-flares.ts", deps));
  const route = await load("app/api/v1/short-form-videos/route.ts", deps);
  return { ...f, ...deps, route };
}
test("actual migrated Creator release reaches the shared API only after review and remains a public allowlist", async (t) => {
  const f = await creatorFeedFixture(t);
  assert.deepEqual((await f.getPublicFlaresPage(null, null)).items, []);
  await f.call("publish", { videoFormat: "short_form" });
  const page = await f.getPublicFlaresPage(null, null);
  assert.deepEqual(
    page.items.map((x) => x.id),
    ["film"],
  );
  assert.equal(page.items[0].channelSlug, f.channel.slug);
  const profiles = await f.getPublishedCreatorProfiles();
  assert.equal(profiles.length, 1);
  assert.doesNotMatch(JSON.stringify(profiles), /recipients|assetId|reviewedBy|draftJson/);
  const response = await f.route.GET(new Request("https://tngo.tv/api/v1/short-form-videos"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const dto = await response.json();
  assert.equal(dto.items[0].watchPagePath, "/watch/films/film");
  assert.doesNotMatch(
    JSON.stringify(dto),
    /providerAssetId|fingerprint|storageKey|publicationToken|captionText|actor|fixture.test/,
  );
  assert.deepEqual((await f.getPublicFlaresPage("another-channel", null)).items, []);
  await f.call("withdraw");
  assert.deepEqual((await f.getPublicFlaresPage(null, null)).items, []);
  assert.equal(await f.getPublicCreatorPlayback("film"), null);
});
test("discovery rechecks current Creator profile, original custody, exact media revision and rights", async (t) => {
  const mutations = [
    [
      "identity",
      (f) =>
        f.raw.exec(
          "UPDATE channels SET verification_status='pending',version=version+1 WHERE id='member_creator_channel'",
        ),
    ],
    [
      "profile",
      (f) =>
        asCustomer(
          "owner@fixture.test",
          "account_owner",
          () =>
            f.profiles.reviewBrandPublicProfile(
              f.channel.slug,
              "owner@fixture.test",
              f.request,
              { expectedVersion: 2, action: "withdraw" },
              "creator",
            ),
          true,
        ),
    ],
    [
      "rights",
      (f) =>
        f.raw.exec("UPDATE media_uploads SET public_release_confirmed=0 WHERE id='film_upload'"),
    ],
    [
      "workspace",
      (f) =>
        f.raw.exec(
          "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id='member_creator_channel'",
        ),
    ],
    [
      "original-custody",
      (f) => f.raw.exec("UPDATE media_assets SET byte_size=byte_size+1 WHERE id='film_asset'"),
    ],
    [
      "release",
      (f) =>
        f.raw.exec(
          "UPDATE official_channel_media SET release_version=release_version+1 WHERE id='film'",
        ),
    ],
    [
      "duration",
      (f) =>
        f.raw.exec(
          "UPDATE media_asset_video_metadata SET duration_ms=180001 WHERE asset_id='film_asset'",
        ),
    ],
  ];
  for (const [name, mutate] of mutations)
    await t.test(name, async (t) => {
      const f = await creatorFeedFixture(t);
      await f.call("publish", { videoFormat: "short_form" });
      assert.equal((await f.getPublicFlaresPage(null, null)).items.length, 1);
      await mutate(f);
      assert.deepEqual((await f.getPublicFlaresPage(null, null)).items, []);
      assert.equal(await f.getPublicCreatorPlayback("film"), null);
    });
});
test("one Creator channel resolves public profiles as a batch while candidate scan remains bounded", async (t) => {
  const f = await creatorFeedFixture(t);
  await f.call("publish", { videoFormat: "short_form" });
  let reads = 0;
  const data = await load("lib/server/public-creator-film.ts", {
    ...sponsorReadsDomain,
    env: {},
    ...f.deps,
    ...f.creators,
    ...f.short,
    muxPlaybackConfigured: () => true,
    getPublishedCreatorProfiles: async () => {
      reads++;
      return f.getPublishedCreatorProfiles();
    },
  });
  const rows = await data.getPublicCreatorShortFormCandidates(null, null);
  assert.equal(rows.length, 1);
  assert.equal(reads, 1);
  assert.match(rows[0].publishedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(
    await data.getPublicCreatorShortFormCandidates(null, {
      id: rows[0].id,
      publishedAt: rows[0].publishedAt,
    }),
    [],
  );
});
