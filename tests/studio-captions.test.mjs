import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
const vtt = "WEBVTT\n\n00:00.000 --> 00:02.000\nCaption text";
async function fixture(t) {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id,slug,name FROM channels WHERE slug='pof-usa'").get();
  const errors = await load("lib/server/brand-studio.ts", f.deps),
    validator = await load("lib/server/studio-vtt.ts", errors);
  const service = await load("lib/server/studio-captions.ts", {
    ...f.deps,
    ...errors,
    ...validator,
  });
  insert(f.raw, "media_assets", {
    id: "captions_asset",
    organization_id: "org_tngo",
    kind: "video_master",
    video_provider: "mux",
    provider_asset_id: "MuxAssetCaption1",
    status: "ready",
    filename: "film.mp4",
    mime_type: "video/mp4",
    created_by: f.auth.actor,
  });
  f.raw
    .prepare(
      "UPDATE official_channel_media SET archive_asset_id='captions_asset' WHERE id='media_ui_fixture'",
    )
    .run();
  return { ...f, ...service, ...validator, scope: { channel, principal: f.auth } };
}
test("VTT saves are scoped, bounded, versioned and invalidated by replacement", async (t) => {
  const f = await fixture(t);
  await f.saveStudioCaptions(f.scope, { mediaId: "media_ui_fixture", version: 0, vtt });
  const rows = await f.listStudioCaptions(f.scope);
  assert.equal(rows[0].vtt, vtt);
  assert.equal(rows[0].version, 1);
  await assert.rejects(
    f.saveStudioCaptions(
      { ...f.scope, channel: { id: "another" } },
      { mediaId: "media_ui_fixture", version: 1, vtt },
    ),
    (e) => e.code === "MEDIA_NOT_FOUND",
  );
  await assert.rejects(
    f.saveStudioCaptions(f.scope, { mediaId: "media_ui_fixture", version: 0, vtt }),
    (e) => e.code === "CAPTIONS_CHANGED",
  );
  assert.throws(
    () => f.validateVtt("WEBVTT\n\n00:03.000 --> 00:02.000\nwrong"),
    (e) => e.code === "CAPTIONS_INVALID",
  );
  assert.throws(
    () => f.validateVtt("x".repeat(49153)),
    (e) => e.code === "CAPTIONS_TOO_LARGE",
  );
  f.raw
    .prepare("UPDATE official_channel_media SET archive_asset_id=NULL WHERE id='media_ui_fixture'")
    .run();
  assert.equal((await f.listStudioCaptions(f.scope)).length, 0);
});
test("automatic captions reserve once and recover ambiguous requests by polling the same generation", async (t) => {
  const f = await fixture(t);
  let requests = 0,
    key;
  const provider = {
    generate: async (asset, identity) => {
      requests++;
      key = identity;
      throw Error("timeout");
    },
    read: async (asset, identity) => {
      assert.equal(asset, "MuxAssetCaption1");
      assert.equal(identity, key);
      return vtt;
    },
  };
  await f.saveStudioCaptions(
    f.scope,
    { mediaId: "media_ui_fixture", version: 0, action: "generate" },
    provider,
  );
  assert.equal(requests, 1);
  const uncertain = await f.listStudioCaptions(f.scope);
  assert.equal(uncertain[0].status, "uncertain");
  await f.saveStudioCaptions(
    f.scope,
    { mediaId: "media_ui_fixture", version: 1, action: "generate" },
    provider,
  );
  assert.equal(requests, 1);
  const ready = await f.listStudioCaptions(f.scope, provider);
  assert.equal(ready[0].status, "ready");
  assert.equal(ready[0].vtt, vtt);
  assert.equal(requests, 1);
});
test("public captions require public authority and the current asset", async (t) => {
  const f = await fixture(t);
  await f.saveStudioCaptions(f.scope, { mediaId: "media_ui_fixture", version: 0, vtt });
  let allowed = false;
  const route = await f.route("app/api/v1/watch/[itemId]/captions/route.ts", {
    getPublicWatchFilm: async () => (allowed ? {} : null),
  });
  const context = { params: Promise.resolve({ itemId: "media_ui_fixture" }) };
  assert.equal((await route.GET(new Request("https://tngo.local"), context)).status, 404);
  allowed = true;
  assert.equal((await route.GET(new Request("https://tngo.local"), context)).status, 404);
  f.raw
    .prepare(
      "UPDATE official_channel_media SET inclusion_status='included_public',release_status='public_preview' WHERE id='media_ui_fixture'",
    )
    .run();
  const response = await route.GET(new Request("https://tngo.local"), context);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), vtt);
  f.raw
    .prepare(
      "UPDATE official_channel_media SET release_status='draft_only',inclusion_status='included_private' WHERE id='media_ui_fixture'",
    )
    .run();
  assert.equal((await route.GET(new Request("https://tngo.local"), context)).status, 404);
});
test("Mux caption adapter uses audio-track generation and bounded signed subtitle retrieval", async () => {
  const calls = [];
  const { createStudioCaptionProvider } = await load("lib/server/studio-mux-captions.ts", {
    muxSigningKey: () => ({ keyId: "key" }),
    signMuxPlaybackToken: async () => "signed-token",
  });
  const provider = createStudioCaptionProvider(
    { tokenId: "local-id", tokenSecret: "local-secret" },
    async (url, init) => {
      calls.push({ url, init });
      if (url.includes("generate-subtitles")) {
        assert.equal(JSON.parse(init.body).generated_subtitles[0].passthrough, "generation-one");
        return Response.json({ data: [] });
      }
      if (url.includes(".vtt?")) return new Response(vtt);
      return Response.json({
        data: {
          tracks: [
            { id: "AudioTrack1234", type: "audio" },
            {
              id: "TextTrack12345",
              type: "text",
              text_type: "subtitles",
              status: "ready",
              passthrough: "generation-one",
            },
          ],
          playback_ids: [{ id: "PlaybackSigned123", policy: "signed" }],
        },
      });
    },
  );
  await provider.generate("AssetCaption123", "generation-one");
  assert.equal(await provider.read("AssetCaption123", "generation-one"), vtt);
  assert.equal(await provider.read("AssetCaption123", "foreign-generation"), null);
  assert.match(calls[1].url, /\/tracks\/AudioTrack1234\/generate-subtitles$/);
  assert.ok(
    calls.some(
      (call) =>
        call.url ===
        "https://stream.mux.com/PlaybackSigned123/text/TextTrack12345.vtt?token=signed-token",
    ),
  );
  assert.ok(
    calls
      .filter((call) => call.url.startsWith("https://api.mux.com"))
      .every((call) => call.init.headers.authorization.startsWith("Basic ")),
  );
});
