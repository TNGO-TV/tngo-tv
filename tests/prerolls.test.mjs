import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const domain = await load("lib/domain/prerolls.ts");
const freeDomain = await load("lib/domain/free-viewing.ts");
const cryptoHelpers = await load("lib/server/crypto.ts");

const valid = {
  kind: "sponsor",
  internalName: "Spring sponsor",
  advertiserName: "Hardy Rifles",
  mediaId: "media_spot",
  ctaLabel: "See the rifle",
  destinationUrl: "https://example.com/rifle",
  status: "active",
  weight: 3,
};

test("spot input is validated and house spots always carry TNGO's name", () => {
  assert.equal(domain.validatePrerollInput(valid).value.advertiserName, "Hardy Rifles");
  assert.equal(
    domain.validatePrerollInput({ ...valid, kind: "house", advertiserName: "Other" }).value
      .advertiserName,
    "TNGO TV",
  );
  for (const [change, message] of [
    [{ kind: "network" }, /sponsor or house/],
    [{ advertiserName: "" }, /Name the sponsor/],
    [{ mediaId: "bad id" }, /media id/],
    [{ destinationUrl: "http://example.com" }, /HTTPS/],
    [{ destinationUrl: "https://user:pw@example.com" }, /HTTPS/],
    [{ destinationUrl: "" }, /needs a destination/],
    [{ startsAt: "2027-01-02", endsAt: "2027-01-01" }, /end must follow/],
    [{ weight: 0 }, /Weight/],
    [{ dailyCap: -1 }, /daily cap/],
  ])
    assert.match(domain.validatePrerollInput({ ...valid, ...change }).error, message);
  assert.equal(domain.validatePrerollInput({ ...valid, destinationUrl: "/sign-up" }).value.destinationUrl, "/sign-up");
  assert.deepEqual(domain.PREROLL_LABELS, { sponsor: "Sponsored", house: "From TNGO" });
});

test("settings: 30 second spots, Skip after 5, bounded overrides", () => {
  assert.deepEqual(domain.prerollSettings({}), { maxSeconds: 30, skipAfterSeconds: 5 });
  assert.deepEqual(
    domain.prerollSettings({ TNGO_PREROLL_MAX_SECONDS: "15", TNGO_PREROLL_SKIP_AFTER_SECONDS: "40" }),
    { maxSeconds: 15, skipAfterSeconds: 15 },
  );
  assert.deepEqual(domain.prerollSettings({ TNGO_PREROLL_MAX_SECONDS: "999" }).maxSeconds, 30);
});

test("sponsors under their cap win the slot by weight; house spots fill the rest", () => {
  const spots = [
    { id: "a", kind: "sponsor", weight: 1, servedToday: 0, dailyCap: null },
    { id: "b", kind: "sponsor", weight: 3, servedToday: 5, dailyCap: 5 },
    { id: "c", kind: "sponsor", weight: 3, servedToday: 0, dailyCap: 10 },
    { id: "h", kind: "house", weight: 1, servedToday: 0, dailyCap: null },
  ];
  assert.equal(domain.pickPreroll(spots, 0).id, "a");
  assert.equal(domain.pickPreroll(spots, 0.3).id, "c");
  assert.equal(domain.pickPreroll(spots, 0.99).id, "c");
  assert.equal(domain.pickPreroll(spots.filter((s) => s.id !== "a" && s.id !== "c"), 0.5).id, "h");
  assert.equal(domain.pickPreroll([], 0.5), null);
});

async function setup(level = "visitor") {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`CREATE TABLE official_channel_media(id TEXT PRIMARY KEY, organization_id TEXT, media_kind TEXT, archive_asset_id TEXT, duration_ms INTEGER);
    CREATE TABLE media_assets(id TEXT PRIMARY KEY, organization_id TEXT, status TEXT, video_provider TEXT);
    CREATE TABLE media_asset_mux_playback(asset_id TEXT, status TEXT, playback_policy TEXT);
    CREATE TABLE media_uploads(organization_id TEXT, target_media_id TEXT, asset_id TEXT, rights_confirmed INTEGER, music_rights_status TEXT);`);
  raw.exec(await readFile("drizzle/0221_prerolls.sql", "utf8"));
  const video = (id, durationMs) => {
    raw.prepare("INSERT INTO official_channel_media VALUES(?,?,?,?,?)").run(id, "org_tngo", "video", id + "_asset", durationMs);
    raw.prepare("INSERT INTO media_assets VALUES(?,?,?,?)").run(id + "_asset", "org_tngo", "ready", "mux");
    raw.prepare("INSERT INTO media_asset_mux_playback VALUES(?,?,?)").run(id + "_asset", "ready", "signed");
    raw.prepare("INSERT INTO media_uploads VALUES(?,?,?,?,?)").run("org_tngo", id, id + "_asset", 1, "owned");
  };
  video("media_spot", 20000);
  video("media_house", 15000);
  video("media_long", 90000);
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
  const db = { prepare: (sql) => new Statement(sql) };
  const signed = [];
  const service = await load("lib/server/prerolls.ts", {
    ...domain,
    ...cryptoHelpers,
    FREE_TIER_RULES: freeDomain.FREE_TIER_RULES,
    freeViewingDay: freeDomain.freeViewingDay,
    env: {},
    getD1: () => db,
    viewerTier: async () => ({ tier: level === "visitor" ? "free" : "member" }),
    issueMuxPlayback: async (_db, assetId, limits) => {
      signed.push([assetId, limits]);
      return `https://stream.mux.com/Playback${assetId.replace(/_/g, "")}.m3u8?token=a.b.c`;
    },
  });
  return { raw, service, signed };
}

test("Studio books spots only from ready, short, rights-confirmed library videos", async () => {
  const f = await setup();
  try {
    const id = await f.service.createPreroll(domain.validatePrerollInput(valid).value, "owner@tngo.tv");
    assert.match(id, /^preroll_/);
    await assert.rejects(
      f.service.createPreroll(domain.validatePrerollInput({ ...valid, mediaId: "media_long" }).value, "o"),
      (error) => error.code === "PREROLL_TOO_LONG",
    );
    await assert.rejects(
      f.service.createPreroll(domain.validatePrerollInput({ ...valid, mediaId: "media_missing" }).value, "o"),
      (error) => error.code === "PREROLL_MEDIA_NOT_READY",
    );
    const input = domain.validatePrerollInput({ ...valid, status: "paused" }).value;
    assert.equal(await f.service.updatePreroll(id, input, 1, "o"), 2);
    await assert.rejects(f.service.updatePreroll(id, input, 1, "o"), (e) => e.code === "PREROLL_VERSION_CONFLICT");
  } finally {
    f.raw.close();
  }
});

test("free viewers get one labelled, capped spot; members never do; events count once", async () => {
  const f = await setup();
  try {
    await f.service.createPreroll(domain.validatePrerollInput(valid).value, "o");
    await f.service.createPreroll(
      domain.validatePrerollInput({ ...valid, kind: "house", mediaId: "media_house", ctaLabel: "", destinationUrl: "/sign-up", internalName: "Join" }).value,
      "o",
    );
    const served = await f.service.servePreroll("official:film");
    assert.equal(served.kind, "sponsor");
    assert.equal(served.label, "Sponsored");
    assert.equal(served.advertiserName, "Hardy Rifles");
    assert.equal(served.skipAfterSeconds, 5);
    assert.deepEqual(f.signed[0], ["media_spot_asset", { maxResolution: "720p", ttlSeconds: 900 }]);
    assert.ok(!JSON.stringify(f.raw.prepare("SELECT * FROM preroll_tickets").all()).includes(served.ticket));

    assert.equal(await f.service.recordPrerollEvent(served.ticket, "complete"), false, "no completion before the impression");
    assert.equal(await f.service.recordPrerollEvent(served.ticket, "impression"), true);
    assert.equal(await f.service.recordPrerollEvent(served.ticket, "impression"), false);
    assert.equal(await f.service.recordPrerollEvent(served.ticket, "click"), true);
    assert.equal(await f.service.recordPrerollEvent(served.ticket, "complete"), true);
    assert.equal(await f.service.recordPrerollEvent("x".repeat(32), "impression"), false);
    assert.equal(await f.service.recordPrerollEvent(served.ticket, "bogus"), false);
    const { spots } = await f.service.listPrerolls();
    const sponsor = spots.find((spot) => spot.kind === "sponsor");
    assert.deepEqual(
      [sponsor.served, sponsor.impressions, sponsor.completes, sponsor.skips, sponsor.clicks],
      [1, 1, 1, 0, 1],
    );

    // A sponsor at its daily cap gives the slot to the house spot.
    f.raw.exec("UPDATE preroll_spots SET daily_cap=1 WHERE kind='sponsor'");
    const house = await f.service.servePreroll("official:film");
    assert.equal(house.label, "From TNGO");
    assert.equal(house.advertiserName, "TNGO TV");
    // Ended or paused spots are never served.
    f.raw.exec("UPDATE preroll_spots SET status='paused'");
    assert.equal(await f.service.servePreroll("official:film"), null);
  } finally {
    f.raw.close();
  }
  const member = await setup("member");
  try {
    await member.service.createPreroll(domain.validatePrerollInput(valid).value, "o");
    assert.equal(await member.service.servePreroll("official:film"), null);
    assert.equal(member.signed.length, 0);
  } finally {
    member.raw.close();
  }
});
