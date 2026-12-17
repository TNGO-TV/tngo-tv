import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const domain = await load("lib/domain/free-viewing.ts");
const edge = await load("lib/server/edge-signals.ts");
const cryptoHelpers = await load("lib/server/crypto.ts");

test("free-tier rules match the owner's decisions", () => {
  const rules = domain.FREE_TIER_RULES;
  assert.equal(rules.social, false);
  assert.equal(rules.videoChat, "join_prompt");
  for (const closed of [
    "reactions",
    "comments",
    "flares",
    "stories",
    "paidCourses",
    "premieres",
    "liveReplays",
  ])
    assert.equal(rules[closed], false, closed);
  assert.equal(rules.trailersAndTeasers, true);
  assert.equal(rules.academyFreeLessons, true);
  assert.equal(rules.maxResolution, "720p");
  assert.equal(rules.prerolls, 1);
});

test("settings keep the decided defaults and accept valid overrides only", () => {
  const defaults = domain.freeViewingSettings({});
  assert.equal(defaults.dailyDeviceVideos, 3);
  assert.equal(defaults.dailyIpVideos, 10);
  assert.equal(defaults.minBotScore, 30);
  for (const code of [
    "US",
    "GB",
    "CA",
    "AU",
    "NZ",
    "NO",
    "IS",
    "CH",
    "DE",
    "SE",
    "ZA",
    "ZW",
    "AE",
    "SA",
    "JO",
    "JP",
    "KR",
    "TW",
    "SG",
    "HK",
    "PH",
    "TH",
  ])
    assert.ok(defaults.countries.has(code), code);
  for (const code of ["CN", "RU", "IN", "VN", "ID", "XX", "T1"])
    assert.ok(!defaults.countries.has(code), code);
  assert.deepEqual([...defaults.strictCountries].sort(), ["PH", "TH"]);
  assert.ok(defaults.blockedAsns.has(16509));
  assert.ok(!defaults.blockedAsns.has(13335), "Cloudflare WARP users are people");

  const custom = domain.freeViewingSettings({
    TNGO_FREE_DAILY_DEVICE_VIDEOS: "2",
    TNGO_FREE_DAILY_IP_VIDEOS: "nope",
    TNGO_FREE_COUNTRIES: "us, gb  za",
    TNGO_FREE_STRICT_COUNTRIES: "",
    TNGO_FREE_BLOCKED_ASNS: "64500,bad",
    TNGO_FREE_MIN_BOT_SCORE: "100",
  });
  assert.equal(custom.dailyDeviceVideos, 2);
  assert.equal(custom.dailyIpVideos, 10);
  assert.deepEqual([...custom.countries].sort(), ["GB", "US", "ZA"]);
  assert.equal(custom.strictCountries.size, 0);
  assert.ok(custom.blockedAsns.has(64500) && custom.blockedAsns.has(16509));
  assert.equal(custom.minBotScore, 30);
});

test("network screen refuses other countries, datacenters, crawlers and low bot scores", () => {
  const settings = domain.freeViewingSettings({});
  const screen = (signals) => domain.screenFreeRequest(signals, settings);
  assert.equal(screen({ country: "US", asn: 7922 }), null);
  assert.equal(screen({ country: "CN", asn: 4134 }), "FREE_REGION_UNAVAILABLE");
  assert.equal(screen({ country: null }), "FREE_REGION_UNAVAILABLE");
  assert.equal(screen({ country: "US", asn: 16509 }), "FREE_NETWORK_UNAVAILABLE");
  assert.equal(screen({ country: "US", asn: 7922, botScore: 5 }), "FREE_NETWORK_UNAVAILABLE");
  assert.equal(screen({ country: "US", asn: 7922, botScore: 80 }), null);
  assert.equal(
    screen({ country: "US", asn: 15169, verifiedBot: true }),
    "FREE_NETWORK_UNAVAILABLE",
  );
  assert.equal(domain.humanCheckEveryPlay("ph", settings), true);
  assert.equal(domain.humanCheckEveryPlay("US", settings), false);
});

test("the IP backstop counts IPv4 addresses and IPv6 /64 networks", () => {
  assert.equal(domain.freeViewingNetworkKey("203.0.113.9"), "203.0.113.9");
  assert.equal(domain.freeViewingNetworkKey("300.0.113.9"), null);
  assert.equal(
    domain.freeViewingNetworkKey("2001:db8:aa:1::42"),
    domain.freeViewingNetworkKey("2001:0db8:00aa:0001:ffff::1"),
  );
  assert.equal(domain.freeViewingNetworkKey("2001:db8:aa:1::42"), "2001:0db8:00aa:0001::/64");
  assert.equal(domain.freeViewingNetworkKey("not-an-ip"), null);
  assert.equal(domain.freeViewingNetworkKey(null), null);
});

test("free manifests last for the film plus a short allowance", () => {
  assert.equal(domain.freePlaybackTokenSeconds(10 * 60 * 1000), 20 * 60);
  assert.equal(domain.freePlaybackTokenSeconds(60 * 1000), 15 * 60);
  assert.equal(domain.freePlaybackTokenSeconds(5 * 60 * 60 * 1000), 2 * 60 * 60);
  assert.equal(domain.freePlaybackTokenSeconds(null), 70 * 60);
  assert.equal(domain.freeMediaKey("official", "media_1"), "official:media_1");
  assert.throws(() => domain.freeMediaKey("official", "bad id"));
});

test("edge signals come only from Cloudflare, never from the client", () => {
  const headers = new Headers({ "x-tngo-edge-country": "US", "x-tngo-edge-asn": "7922" });
  edge.stampEdgeSignals(headers, { country: "DE", asn: 3320, botManagement: { score: 90 } });
  const request = new Request("https://tngo.tv/x", { headers });
  assert.deepEqual(edge.readEdgeSignals(request), {
    country: "DE",
    asn: 3320,
    botScore: 90,
    verifiedBot: false,
  });
  const spoofed = edge.stampEdgeSignals(new Headers({ "x-tngo-edge-country": "US" }), undefined);
  assert.equal(spoofed.get("x-tngo-edge-country"), null);
});

async function setup({
  level = "visitor",
  paywall = true,
  env = {},
  turnstile = null,
  verify = null,
  user = null,
} = {}) {
  const raw = new DatabaseSync(":memory:");
  raw.exec(await readFile("drizzle/0220_free_viewing.sql", "utf8"));
  raw.exec(await readFile("drizzle/0222_film_view_totals.sql", "utf8"));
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
  const turnstileCalls = [];
  const service = await load("lib/server/free-viewing.ts", {
    ...domain,
    ...edge,
    ...cryptoHelpers,
    env,
    getD1: () => db,
    PAYWALL_ENFORCED: paywall,
    getAccess: async () => ({ level, user }),
    verifyTurnstile: async (request, action) => {
      turnstileCalls.push(action);
      if (verify) return verify(request, action);
      return request.headers.get("cf-turnstile-response") === "good" ? null : turnstile;
    },
  });
  return { raw, service, turnstileCalls };
}

function viewer({ device, ip = "203.0.113.9", country = "US", asn = 7922, check } = {}) {
  return (extra = {}) => {
    const headers = new Headers({ "cf-connecting-ip": ip });
    edge.stampEdgeSignals(headers, { country, asn });
    if (device) headers.set("cookie", `other=1; tngo_fv=${device}`);
    if (check) headers.set("cf-turnstile-response", check);
    for (const [name, value] of Object.entries(extra)) headers.set(name, value);
    return new Request("https://tngo.tv/api/v1/official-channel-media/x/playback", { headers });
  };
}

const film = (id, extra = {}) => ({ mediaKey: `official:${id}`, durationMs: 600000, ...extra });
const deviceA = "a".repeat(32);
const deviceB = "b".repeat(32);

test("a free browser gets three full films a day, replays are free and the 720p cap applies", async () => {
  const f = await setup();
  try {
    const request = viewer({ device: deviceA });
    for (const id of ["one", "two", "three"]) {
      const { grant, response } = await f.service.authorizeFullPlayback(request(), film(id));
      assert.equal(response, undefined, id);
      assert.equal(grant.tier, "free");
      assert.deepEqual(grant.limits, { maxResolution: "720p", ttlSeconds: 1200 });
    }
    const refused = await f.service.authorizeFullPlayback(request(), film("four"));
    assert.equal(refused.response.status, 403);
    assert.equal((await refused.response.json()).error, "FREE_DAILY_LIMIT");
    assert.equal(refused.response.headers.get("cache-control"), "no-store");
    const replay = await f.service.authorizeFullPlayback(request(), film("two"));
    assert.equal(replay.grant.tier, "free");
    const totals = f.raw
      .prepare(
        "SELECT media_key AS key, views FROM film_view_totals WHERE audience='free' AND kind='full' ORDER BY key",
      )
      .all()
      .map((row) => ({ ...row }));
    assert.deepEqual(totals, [
      { key: "official:one", views: 1 },
      { key: "official:three", views: 1 },
      { key: "official:two", views: 1 },
    ]);
    // Nothing about the person is stored: the browser id and network are digests.
    const stored = JSON.stringify(f.raw.prepare("SELECT * FROM free_view_grants").all());
    assert.ok(!stored.includes(deviceA) && !stored.includes("203.0.113.9"));
  } finally {
    f.raw.close();
  }
});

test("the network backstop stops cookie clearing at ten films a day", async () => {
  const f = await setup();
  try {
    let played = 0;
    for (let browser = 0; browser < 5; browser++) {
      const request = viewer({ device: String(browser).repeat(32) });
      for (let n = 0; n < 3; n++) {
        const { grant } = await f.service.authorizeFullPlayback(
          request(),
          film(`f${browser}-${n}`),
        );
        if (grant) played++;
      }
    }
    assert.equal(played, 10);
    // Another network is counted on its own.
    const elsewhere = viewer({ device: "z".repeat(32), ip: "198.51.100.7" });
    assert.ok((await f.service.authorizeFullPlayback(elsewhere(), film("x"))).grant);
  } finally {
    f.raw.close();
  }
});

test("a new browser gets a random first-party id cookie", async () => {
  const f = await setup();
  try {
    const { grant } = await f.service.authorizeFullPlayback(viewer()(), film("one"));
    const cookie = grant.headers.get("set-cookie");
    assert.match(
      cookie,
      /^tngo_fv=[A-Za-z0-9_-]{32}; Path=\/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax$/,
    );
    const response = f.service.playbackResponse(
      { manifestUrl: "https://stream.mux.com/x.m3u8" },
      grant,
    );
    assert.equal(response.headers.get("set-cookie"), cookie);
    assert.equal((await response.json()).tier, "free");
  } finally {
    f.raw.close();
  }
});

test("countries, datacenters and Stories are refused to free viewers only", async () => {
  const f = await setup();
  try {
    const abroad = await f.service.authorizeFullPlayback(
      viewer({ device: deviceA, country: "CN" })(),
      film("one"),
    );
    assert.equal((await abroad.response.json()).error, "FREE_REGION_UNAVAILABLE");
    const cloud = await f.service.authorizeFullPlayback(
      viewer({ device: deviceA, asn: 14061 })(),
      film("one"),
    );
    assert.equal((await cloud.response.json()).error, "FREE_NETWORK_UNAVAILABLE");
    const story = await f.service.authorizeFullPlayback(
      viewer({ device: deviceA })(),
      film("s", { membersOnly: true }),
    );
    assert.equal((await story.response.json()).error, "MEMBERS_ONLY");
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM free_view_grants").get().n, 0);
  } finally {
    f.raw.close();
  }
  const member = await setup({ level: "member" });
  try {
    const request = viewer({ device: deviceA, country: "CN", asn: 14061 });
    for (const id of ["1", "2", "3", "4", "5"]) {
      const { grant } = await member.service.authorizeFullPlayback(
        request(),
        film(id, { membersOnly: true }),
      );
      assert.deepEqual(
        { tier: grant.tier, verified: grant.verified, limits: grant.limits },
        {
          tier: "member",
          verified: true,
          limits: {},
        },
      );
    }
  } finally {
    member.raw.close();
  }
});

test("until the paywall is switched on, every viewer is served in full", async () => {
  const f = await setup({ paywall: false });
  try {
    const { grant } = await f.service.authorizeFullPlayback(
      viewer({ country: "CN" })(),
      film("one"),
    );
    assert.equal(grant.tier, "member");
    assert.deepEqual(grant.limits, {});
  } finally {
    f.raw.close();
  }
});

test("the human check runs once a day, or on every play in strict countries", async (t) => {
  process.env.TURNSTILE_SECRET_KEY = "secret";
  t.after(() => delete process.env.TURNSTILE_SECRET_KEY);
  const refusal = new Response(null, { status: 403 });
  const f = await setup({ turnstile: refusal });
  try {
    const first = await f.service.authorizeFullPlayback(viewer({ device: deviceA })(), film("one"));
    assert.equal(first.response.status, 428);
    assert.equal((await first.response.json()).error, "FREE_CHECK_REQUIRED");
    const bad = await f.service.authorizeFullPlayback(
      viewer({ device: deviceA, check: "bad" })(),
      film("one"),
    );
    assert.equal((await bad.response.json()).error, "FREE_CHECK_REQUIRED");
    assert.ok(
      (
        await f.service.authorizeFullPlayback(
          viewer({ device: deviceA, check: "good" })(),
          film("one"),
        )
      ).grant,
    );
    assert.ok(
      (await f.service.authorizeFullPlayback(viewer({ device: deviceA })(), film("two"))).grant,
    );
    assert.deepEqual(f.turnstileCalls, ["free_play", "free_play"]);

    const strict = viewer({ device: deviceB, country: "PH", ip: "198.51.100.8" });
    assert.ok(
      (
        await f.service.authorizeFullPlayback(
          strict({ "cf-turnstile-response": "good" }),
          film("one"),
        )
      ).grant,
    );
    const again = await f.service.authorizeFullPlayback(strict(), film("two"));
    assert.equal((await again.response.json()).error, "FREE_CHECK_REQUIRED");
  } finally {
    f.raw.close();
  }
});

test("trailers and teasers are free without using the daily allowance", async () => {
  const f = await setup({ env: { TNGO_FREE_DAILY_DEVICE_VIDEOS: "1" } });
  try {
    f.raw
      .prepare("INSERT INTO free_preview_media(media_key,marked_by,marked_at) VALUES(?,?,?)")
      .run("official:trailer", "brand@example.com", new Date().toISOString());
    f.raw
      .prepare("INSERT INTO free_preview_media(media_key,marked_by,marked_at) VALUES(?,?,?)")
      .run("official:long", "brand@example.com", new Date().toISOString());
    const request = viewer({ device: deviceA });
    assert.ok((await f.service.authorizeFilmPlayback(request(), film("full"))).grant);
    for (let n = 0; n < 3; n++) {
      const { grant } = await f.service.authorizeFilmPlayback(
        request(),
        film("trailer", { durationMs: 90000 }),
      );
      assert.deepEqual(grant.limits, { maxResolution: "720p", ttlSeconds: 900 });
    }
    // A long film marked as a trailer is still a full film.
    const long = await f.service.authorizeFilmPlayback(
      request(),
      film("long", { durationMs: 900000 }),
    );
    assert.equal((await long.response.json()).error, "FREE_DAILY_LIMIT");
    const previews = f.raw
      .prepare(
        "SELECT views FROM film_view_totals WHERE media_key='official:trailer' AND audience='free' AND kind='preview'",
      )
      .get();
    assert.equal(previews.views, 1, "one browser replaying a trailer is one view a day");
    const abroad = await f.service.authorizeFilmPlayback(
      viewer({ device: deviceA, country: "RU" })(),
      film("trailer", { durationMs: 90000 }),
    );
    assert.equal((await abroad.response.json()).error, "FREE_REGION_UNAVAILABLE");
  } finally {
    f.raw.close();
  }
});

test("the meter forgets yesterday: old rows and salts are deleted", async () => {
  const f = await setup();
  try {
    f.raw
      .prepare(
        "INSERT INTO free_view_salts(day,salt,created_at) VALUES('2000-01-01',?, '2000-01-01')",
      )
      .run("0".repeat(64));
    f.raw
      .prepare("INSERT INTO free_view_grants VALUES('2000-01-01',?,?,'official:old','2000-01-01')")
      .run("1".repeat(64), "2".repeat(64));
    await f.service.authorizeFullPlayback(viewer({ device: deviceA })(), film("one"));
    assert.equal(
      f.raw.prepare("SELECT count(*) AS n FROM free_view_grants WHERE day='2000-01-01'").get().n,
      0,
    );
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM free_view_salts").get().n, 1);
  } finally {
    f.raw.close();
  }
});

test("verified paid members and free viewers are counted as separate lines", async () => {
  const f = await setup({ user: { accountUserId: "user_member_1" }, level: "member" });
  try {
    f.raw
      .prepare("INSERT INTO free_preview_media(media_key,marked_by,marked_at) VALUES(?,?,?)")
      .run("official:trailer", "brand@example.com", new Date().toISOString());
    const request = viewer({ device: deviceA });
    for (let n = 0; n < 2; n++) {
      await f.service.authorizeFilmPlayback(request(), film("film"));
      await f.service.authorizeFilmPlayback(request(), film("trailer", { durationMs: 60000 }));
    }
    const lines = () =>
      f.raw
        .prepare(
          "SELECT media_key AS key, audience, kind, views FROM film_view_totals ORDER BY key, audience",
        )
        .all()
        .map((row) => ({ ...row }));
    assert.deepEqual(lines(), [
      { key: "official:film", audience: "member", kind: "full", views: 1 },
      { key: "official:trailer", audience: "member", kind: "preview", views: 1 },
    ]);
    const marks = JSON.stringify(f.raw.prepare("SELECT * FROM film_view_marks").all());
    assert.doesNotMatch(marks, /user_member_1/, "no account id is stored");
  } finally {
    f.raw.close();
  }
  // Paid members who are not verified yet are served but not reported on the member line.
  const unverified = await setup({
    user: { accountUserId: "user_member_2" },
    level: "member_unverified",
  });
  try {
    const { grant } = await unverified.service.authorizeFullPlayback(
      viewer({ device: deviceA })(),
      film("film"),
    );
    assert.equal(grant.tier, "member");
    assert.equal(unverified.raw.prepare("SELECT count(*) AS n FROM film_view_totals").get().n, 0);
  } finally {
    unverified.raw.close();
  }
  const free = await setup();
  try {
    await free.service.authorizeFullPlayback(viewer({ device: deviceB })(), film("film"));
    await free.service.authorizeFullPlayback(viewer({ device: deviceA })(), film("film"));
    assert.deepEqual(
      { ...free.raw.prepare("SELECT audience, kind, views FROM film_view_totals").get() },
      { audience: "free", kind: "full", views: 2 },
    );
  } finally {
    free.raw.close();
  }
});

test("missing production Turnstile config returns 503 before creating a free playback grant", async (t) => {
  const prior = process.env.TURNSTILE_SECRET_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  t.after(() => {
    if (prior === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = prior;
  });
  const { verifyTurnstile } = await load("lib/server/turnstile.ts");
  const f = await setup({ verify: verifyTurnstile });
  try {
    const result = await f.service.authorizeFullPlayback(
      viewer({ device: deviceA })(),
      film("film"),
    );
    assert.equal(result.grant, undefined);
    assert.equal(result.response.status, 503);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM film_view_totals").get().n, 0);
  } finally {
    f.raw.close();
  }
});
