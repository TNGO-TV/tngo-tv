import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { storyMp4Fixture } from "./support/social-mp4-fixture.mjs";
import { storyEditDeps } from "./support/story-edit-deps.mjs";
async function fixture(t, outcome = "success") {
  const f = await d1Fixture(t),
    domain = await loadD1Module("lib/domain/social.ts");
  for (const profile of ["a", "b"])
    f.raw
      .prepare(
        "INSERT INTO social_profiles(id,account_user_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
      )
      .run(profile, "account-" + profile, profile, "2026-11-09", "2026-11-09");
  const core = await loadD1Module("lib/server/social.ts", { ...domain, ...f.deps });
  const mp4 = await loadD1Module("lib/domain/social-mp4.ts", { ...domain, ...storyEditDeps }),
    webm = await loadD1Module("lib/domain/social-webm.ts", domain),
    hashes = await loadD1Module("lib/server/crypto.ts");
  const objects = new Map();
  let calls = 0;
  const env = {
    MUX_TOKEN_ID: "localfixture",
    MUX_TOKEN_SECRET: "localfixture",
    TNGO_MEDIA_SOURCE_SIGNING_SECRET: "local-fixture-source-signing-key-32",
  };
  const service = await loadD1Module("lib/server/social-stories.ts", {
    ...storyEditDeps,
    ...domain,
    ...core,
    ...f.deps,
    ...mp4,
    ...webm,
    ...hashes,
    env,
    muxSigningKey: () => ({}),
    getMediaBucket: () => ({
      async put(key, bytes, metadata) {
        objects.set(key, { bytes, metadata });
      },
      async get(key) {
        const item = objects.get(key);
        return item ? { body: item.bytes } : null;
      },
    }),
    fetch: async (url, options) => {
      calls++;
      assert.equal(url, "https://api.mux.com/video/v1/assets");
      assert.equal(options.method, "POST");
      const body = JSON.parse(options.body);
      assert.deepEqual(body.playback_policies, ["signed"]);
      assert.match(body.inputs[0].url, /^https:\/\/tngo.tv\/api\/social\/story-source\//);
      if (outcome === "unknown") throw new TypeError("Lost acknowledgement");
      return Response.json({ data: { id: "localAsset" + calls } });
    },
  });
  return { ...f, ...service, objects, calls: () => calls };
}
test("native MP4 upload strips metadata, keeps a private source and deduplicates the provider allocation", async (t) => {
  const f = await fixture(t),
    bytes = storyMp4Fixture(),
    key = "native-request-123456";
  const first = await f.createStory("a", bytes, "https://tngo.tv", key);
  assert.equal(first.status, "processing");
  assert.equal((await f.createStory("a", bytes, "https://tngo.tv", key)).id, first.id);
  assert.equal(f.calls(), 1);
  assert.equal(f.objects.size, 1);
  const [objectKey, value] = [...f.objects][0];
  assert.match(objectKey, /^social\/a\/stories\/.+\.mp4$/);
  assert.equal(value.metadata.httpMetadata.contentType, "video/mp4");
  assert.equal(Buffer.from(value.bytes).includes(Buffer.from("PRIVATE_LOCATION")), false);
  await assert.rejects(
    f.createStory("a", storyMp4Fixture({ seconds: 59 }), "https://tngo.tv", key),
    (e) => e.status === 409,
  );
  await assert.rejects(f.ownStory("b", first.id), (e) => e.status === 404);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_stories").get().n, 1);
});
test("an uncertain Story provider outcome cannot allocate another asset on explicit retry", async (t) => {
  const f = await fixture(t, "unknown"),
    bytes = storyMp4Fixture(),
    key = "native-request-unknown";
  await assert.rejects(f.createStory("a", bytes, "https://tngo.tv", key));
  const replay = await f.createStory("a", bytes, "https://tngo.tv", key);
  assert.equal(replay.status, "error");
  assert.equal(replay.error, "INGEST_OUTCOME_UNKNOWN");
  assert.equal(f.calls(), 1);
});
test("invalid native Story shape, duration and retry identity make no provider request", async (t) => {
  const f = await fixture(t);
  for (const options of [{ seconds: 61 }, { width: 400, height: 90 }])
    await assert.rejects(
      f.createStory("a", storyMp4Fixture(options), "https://tngo.tv", "native-request-invalid"),
    );
  await assert.rejects(f.createStory("a", storyMp4Fixture(), "https://tngo.tv", "short"));
  assert.equal(f.calls(), 0);
  assert.equal(f.objects.size, 0);
});
test("Story publication retry cannot duplicate publication, extend expiry or replace an accepted caption", async (t) => {
  const f = await fixture(t);
  const story = await f.createStory(
    "a",
    storyMp4Fixture(),
    "https://tngo.tv",
    "native-publish-request",
  );
  f.raw
    .prepare(
      "UPDATE social_stories SET status='draft',playback_id='signedPlayback123',duration=1 WHERE id=?",
    )
    .run(story.id);
  await f.publishStory("a", story.id, { caption: "Caption", visibility: "followers" });
  const first = await f.ownStory("a", story.id);
  await f.publishStory("a", story.id, { caption: "Caption", visibility: "followers" });
  assert.equal((await f.ownStory("a", story.id)).expires_at, first.expires_at);
  await assert.rejects(
    f.publishStory("a", story.id, { caption: "Changed", visibility: "followers" }),
    (e) => e.status === 409,
  );
  await assert.rejects(
    f.publishStory("b", story.id, { caption: "Caption", visibility: "followers" }),
    (e) => e.status === 404,
  );
});
