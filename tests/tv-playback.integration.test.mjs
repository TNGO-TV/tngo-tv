import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
import { calls as logCalls } from "./support/log-stub.mjs";

const { apiError } = await load("lib/server/request.ts");

async function tvFixture(provider = "mux") {
  const f = await studiosFixture();
  const raw = f.raw;
  raw.exec("PRAGMA foreign_keys=OFF");
  insert(raw, "channels", {
    id: "tv_channel",
    organization_id: "org_tngo",
    slug: "tv-channel",
    name: "TV channel",
    channel_type: "creator",
    publishing_status: "active",
  });
  insert(raw, "programmes", {
    id: "tv_programme",
    organization_id: "org_tngo",
    channel_id: "tv_channel",
    slug: "tv-programme",
    title: "TV programme",
    status: "published",
    rights_confirmed: 1,
  });
  insert(raw, "content_revisions", {
    id: "tv_revision",
    organization_id: "org_tngo",
    subject_type: "episode",
    subject_id: "tv_episode",
    revision_number: 1,
    snapshot_json: "{}",
    status: "approved",
  });
  insert(raw, "episodes", {
    id: "tv_episode",
    organization_id: "org_tngo",
    programme_id: "tv_programme",
    slug: "tv-episode",
    title: "TV episode",
    status: "published",
    published_revision_id: "tv_revision",
  });
  insert(raw, "media_assets", {
    id: "tv_asset",
    organization_id: "org_tngo",
    status: "ready",
    video_provider: provider,
  });
  insert(raw, "media_bindings", {
    id: "tv_binding",
    organization_id: "org_tngo",
    asset_id: "tv_asset",
    episode_id: "tv_episode",
    role: "primary_video",
  });
  raw.exec("PRAGMA foreign_keys=ON");
  return f;
}

async function tvRoute(f, issueMuxPlayback) {
  const route = await load("app/api/v1/playback-sessions/route.ts", {
    getD1: () => f.db,
    apiError,
    requireSameOrigin: () => null,
    requireViewer: async () => ({
      principal: { accountUserId: "viewer@example.test", deviceId: null },
    }),
    issueMuxPlayback,
    MUX_PLAYBACK_TOKEN_SECONDS: 7200,
  });
  const post = (episodeId) =>
    route.POST(
      new Request("https://tngo.tv/api/v1/playback-sessions", {
        method: "POST",
        body: JSON.stringify({ episodeId }),
      }),
    );
  const from = logCalls.length;
  return { post, errors: () => logCalls.slice(from).filter((c) => c.method === "logError") };
}

const signed = "https://stream.mux.com/TvPlayback0001.m3u8?token=a.b.c";

test("a published episode on Mux plays from a signed Mux manifest", async (t) => {
  const f = await tvFixture();
  t.after(() => f.close());
  const assets = [];
  const { post } = await tvRoute(f, async (_db, assetId) => {
    assets.push(assetId);
    return signed;
  });
  const before = Date.now();
  const response = await post("tv_episode");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), [
    "expiresAt",
    "heartbeatIntervalSeconds",
    "manifestUrl",
    "protocol",
  ]);
  assert.equal(body.manifestUrl, signed);
  assert.equal(body.protocol, "hls");
  const expires = Date.parse(body.expiresAt) - before;
  assert.ok(expires >= 7200 * 1000 && expires < 7200 * 1000 + 5000);
  assert.deepEqual(assets, ["tv_asset"]);
});

test("an episode without a ready Mux asset is not playable", async (t) => {
  const f = await tvFixture("cloudflare_stream");
  t.after(() => f.close());
  const { post } = await tvRoute(f, async () => assert.fail("only Mux assets are signed"));
  const response = await post("tv_episode");
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "PLAYBACK_NOT_AVAILABLE");
});

test("Mux signing that cannot issue a manifest answers 503 and logs real failures", async (t) => {
  const f = await tvFixture();
  t.after(() => f.close());
  const missing = await tvRoute(f, async () => null);
  const unavailable = await missing.post("tv_episode");
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).error, "PLAYBACK_UNAVAILABLE");
  assert.equal(missing.errors().length, 0);
  const failing = await tvRoute(f, async () => {
    throw new Error("signing key unreadable");
  });
  assert.equal((await failing.post("tv_episode")).status, 503);
  assert.deepEqual(
    failing.errors().map((c) => c.scope),
    ["tv.playback"],
  );
});
