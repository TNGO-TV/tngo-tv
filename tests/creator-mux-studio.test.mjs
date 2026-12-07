import { transpileFixture } from "./support/fixture-logger.mjs";
import { memberPlayback } from "./helpers/member-playback.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { load, insert } from "./helpers/studios-fixture.mjs";
import { releasedFixture } from "./helpers/creator-release-fixture.mjs";
const sponsorReadsDomain = await load("lib/domain/sponsor-reads.ts");
test("a reviewed retained Mux original can pass Creator review and gets Mux-only signed playback", async (t) => {
  const f = await releasedFixture(t);
  const muxId = "MuxAsset123456";
  f.raw
    .prepare(
      "UPDATE media_assets SET video_provider='mux',provider_asset_id=? WHERE id='film_asset'",
    )
    .run(muxId);
  f.raw.exec("UPDATE official_channel_media_playback SET source_kind='mux' WHERE media_id='film'");
  f.raw.exec(
    "DELETE FROM media_asset_mux_playback WHERE asset_id='film_asset'; DELETE FROM media_asset_video_metadata WHERE asset_id='film_asset'",
  );
  insert(f.raw, "media_asset_mux_playback", {
    asset_id: "film_asset",
    organization_id: "org_tngo",
    mux_asset_id: muxId,
    playback_id: "SignedPlayback123",
    playback_policy: "signed",
    status: "ready",
    duration_ms: 10000,
    aspect_ratio: "16:9",
  });
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: "film_asset",
    organization_id: "org_tngo",
    provider_asset_id: muxId,
    width: 1920,
    height: 1080,
    duration_ms: 10000,
    verified_at: new Date().toISOString(),
  });
  let item = await f.save(f.item, { title: "Reviewed Mux film", synopsis: "Reviewed label" });
  let response = await f.patch(item, "submit");
  assert.equal(response.response.status, 200, JSON.stringify(response.data));
  item = response.data.item;
  response = await f.patch(item, "clear", {}, { role: "owner" });
  assert.equal(response.response.status, 200, JSON.stringify(response.data));
  const published = await f.call();
  assert.equal(published.status, "published");
  const service = await load("lib/server/public-creator-film.ts", {
    ...sponsorReadsDomain,
    env: {},
    ...f.deps,
    ...f.creators,
    ...f.short,
    muxPlaybackConfigured: () => true,
  });
  const media = await service.getPublicCreatorPlayback("film");
  assert.equal(media.videoProvider, "mux");
  let signed = 0;
  const signing = {
    getD1: () => f.db,
    issueMuxPlayback: async (_db, assetId) => {
      assert.equal(assetId, "film_asset");
      signed++;
      return "https://stream.mux.com/SignedPlayback123.m3u8?token=header.payload.signature";
    },
  };
  const route = await load("app/api/v1/creator-films/[itemId]/playback/route.ts", {
    ...sponsorReadsDomain,
    env: {},
    ...service,
    ...signing,
    ...memberPlayback,
  });
  const playback = await route.GET(new Request("https://fixture.test/play"), {
    params: Promise.resolve({ itemId: "film" }),
  });
  assert.equal(playback.status, 200);
  assert.match((await playback.json()).manifestUrl, /stream\.mux\.com/);
  assert.equal(signed, 1);
  f.raw.exec("UPDATE media_asset_mux_playback SET status='errored' WHERE asset_id='film_asset'");
  assert.equal(
    (
      await route.GET(new Request("https://fixture.test/play"), {
        params: Promise.resolve({ itemId: "film" }),
      })
    ).status,
    404,
  );
  assert.equal(signed, 1, "a revoked readiness receipt cannot reach signing");
});
test("private preview plays only signed Mux through TngoPlayer's private mode", async () => {
  const preview = await readFile(
    new URL("../app/brand-studio/brand-media-private-preview.tsx", import.meta.url),
    "utf8",
  );
  assert.match(preview, /<TngoPlayer[\s\S]*?mode="private_preview"/);
  assert.match(preview, /endpointMethod="POST"/);
  assert.doesNotMatch(preview, /hls\.js|<video/);
  const domainSource = await readFile(
    new URL("../lib/domain/tngo-player.ts", import.meta.url),
    "utf8",
  );
  const js = transpileFixture(domainSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const { tngoPlayerSource } = await import(
    "data:text/javascript;base64," + Buffer.from(js).toString("base64")
  );
  assert.deepEqual(
    tngoPlayerSource(
      "https://stream.mux.com/SignedPlayback123.m3u8?token=header.payload.signature",
    ),
    { kind: "mux", playbackId: "SignedPlayback123", token: "header.payload.signature" },
  );
  for (const url of [
    "https://stream.mux.com/SignedPlayback123.m3u8",
    "https://evil.invalid/SignedPlayback123.m3u8?token=h.p.s",
    "https://user@stream.mux.com/SignedPlayback123.m3u8?token=h.p.s",
  ])
    assert.equal(tngoPlayerSource(url), null);
});
