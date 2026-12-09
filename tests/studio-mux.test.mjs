import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const standards = await load("lib/domain/upload-standard.ts");
const providers = await load("lib/domain/video-providers.ts");
const ingest = await load("lib/server/mux-ingest-plan.ts", providers);
const { createStudioMux, studioMuxReady } = await load("lib/server/studio-mux.ts", {
  ...standards,
  ...ingest,
});
const original = {
  originalId: "original_00000000-0000-0000-0000-000000000001",
  organizationId: "org_tngo",
  byteSize: 42,
  checksumAlgorithm: "sha256_part_manifest_v1",
  checksum: "a".repeat(64),
};
const assetId = "asset_00000000-0000-0000-0000-000000000001";
const signedSource = `https://tngo.tv/api/internal/original-source/${original.originalId}?exp=${Math.floor(Date.now() / 1000) + 3600}&sig=${"b".repeat(64)}`;
test("Mux boundary submits only retained signed originals and fails closed without credentials", async () => {
  let requests = 0;
  const mock = async (url, options) => {
    requests++;
    assert.equal(url, "https://api.mux.com/video/v1/assets");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.playback_policies, ["signed"]);
    assert.equal(body.inputs[0].url, signedSource);
    assert.deepEqual(JSON.parse(body.passthrough), { assetId, originalId: original.originalId });
    return Response.json({ data: { id: "MuxAsset123456", status: "preparing" } });
  };
  await assert.rejects(
    createStudioMux({}, mock).ingest(original, assetId, signedSource),
    /MUX_INGEST_NOT_CONFIGURED/,
  );
  assert.equal(requests, 0);
  const mux = createStudioMux({ tokenId: "local-id", tokenSecret: "local-secret" }, mock);
  await assert.rejects(
    mux.ingest(original, assetId, "https://untrusted.invalid/video"),
    /PRIVATE_ORIGINAL_SOURCE_REQUIRED/,
  );
  assert.equal(requests, 0);
  assert.equal((await mux.ingest(original, assetId, signedSource)).status, "preparing");
  assert.equal(requests, 1);
});
test("Mux readiness rejects wrong identity, public playback and overlength Stories", () => {
  const asset = {
    id: "MuxAsset123456",
    status: "ready",
    passthrough: JSON.stringify({ assetId, originalId: original.originalId }),
    duration: 180,
    tracks: [{ type: "video", max_width: 1080, max_height: 1920 }],
    playback_ids: [{ id: "SignedPlayback123", policy: "signed" }],
  };
  for (const [format, width, height] of [
    ["film", 3840, 2161],
    ["film", 1280, 720],
    ["story", 720, 1280],
  ]) {
    const wrong = { ...asset, tracks: [{ type: "video", max_width: width, max_height: height }] };
    assert.throws(
      () => studioMuxReady(wrong, original.originalId, assetId, format),
      format === "film" ? /exactly 16:9, at least 1920×1080/ : /exactly 9:16, at least 1080×1920/,
    );
  }
  assert.equal(studioMuxReady(asset, original.originalId, assetId, "story").durationMs, 180000);
  const uhd = { ...asset, tracks: [{ type: "video", max_width: 3840, max_height: 2160 }] };
  assert.equal(studioMuxReady(uhd, original.originalId, assetId, "film").durationMs, 180000);
  assert.equal(
    studioMuxReady({ ...asset, status: "preparing" }, original.originalId, assetId, "story"),
    null,
  );
  assert.throws(
    () => studioMuxReady({ ...asset, duration: 181 }, original.originalId, assetId, "story"),
    /no longer than 3 minutes/,
  );
  assert.throws(
    () => studioMuxReady({ ...asset, passthrough: "other" }, original.originalId, assetId, "story"),
    /IDENTITY_MISMATCH/,
  );
  assert.throws(
    () =>
      studioMuxReady(
        {
          ...asset,
          playback_ids: [...asset.playback_ids, { id: "PublicPlayback123", policy: "public" }],
        },
        original.originalId,
        assetId,
        "story",
      ),
    /SIGNED_PLAYBACK_REQUIRED/,
  );
  assert.throws(
    () => studioMuxReady(asset, original.originalId, assetId, "film"),
    /Films must be exactly 16:9/,
  );
});
