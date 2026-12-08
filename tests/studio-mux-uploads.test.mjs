import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
async function fixture(t) {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id,slug,name FROM channels WHERE slug='pof-usa'").get();
  const originalId = "original_00000000-0000-4000-8000-000000000001",
    at = new Date().toISOString(),
    storageKey = `originals/org_tngo/${originalId}/film.mp4`;
  const original = {
    original_id: originalId,
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: channel.id,
    actor: "owner@fixture.test",
    storage_key: storageKey,
    object_etag: "original-etag",
    byte_size: 1024,
    filename: "film.mp4",
    mime_type: "video/mp4",
    checksum_algorithm: "sha256_part_manifest_v1",
    checksum: "d".repeat(64),
    provenance: "authenticated_browser_original",
    verified_at: at,
  };
  insert(f.raw, "media_original_uploads", {
    id: originalId,
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: channel.id,
    actor: original.actor,
    idempotency_key: "original_local",
    request_sha256: "c".repeat(64),
    filename: original.filename,
    mime_type: original.mime_type,
    byte_size: 1024,
    client_fingerprint_sha256: "e".repeat(64),
    storage_key: storageKey,
    part_size: 8388608,
    total_parts: 1,
    status: "verified",
    object_etag: original.object_etag,
    manifest_sha256: original.checksum,
    verified_at: at,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    created_at: at,
    updated_at: at,
  });
  insert(f.raw, "media_original_receipts", original);
  const standards = await load("lib/domain/upload-standard.ts");
  const helpers = await load("lib/server/brand-studio.ts", f.deps);
  const muxDomain = await load("lib/server/studio-mux.ts", standards);
  const deps = {
    ...f.deps,
    ...helpers,
    ...standards,
    ...muxDomain,
    requireOriginalReceipt: async (id, scope) => {
      if (id !== originalId || scope.id !== channel.id || scope.actor !== original.actor)
        throw new helpers.BrandStudioInputError("ORIGINAL_NOT_FOUND", "Original unavailable.", 404);
      return original;
    },
    signedOriginalSourceUrl: async (id, origin) =>
      `${origin}/api/internal/original-source/${id}?exp=4102444800&sig=${"a".repeat(64)}`,
  };
  const service = await load("lib/server/studio-mux-uploads.ts", deps);
  const scope = {
    channel: { ...channel, channelType: "manufacturer", role: "owner" },
    principal: { actor: original.actor, organizationId: "org_tngo", isOwner: true },
  };
  const request = new Request("https://tngo.tv/upload", {
    headers: { "idempotency-key": "mux-upload-local-123456" },
  });
  const input = {
    originalId,
    filename: original.filename,
    byteSize: original.byte_size,
    format: "film",
    title: "Reviewed film",
    synopsis: "Label",
    width: 1920,
    height: 1080,
    durationSeconds: 30,
    rightsOwner: "Rights holder",
    rightsConfirmed: true,
    publicReleaseConfirmed: true,
    musicRightsStatus: "owned",
  };
  return { ...f, ...service, scope, request, input, original };
}
test("Mux ingest uses the verified original once and records provider-measured readiness without publishing", async (t) => {
  const f = await fixture(t);
  let created = 0,
    ready = false,
    identity;
  const mux = {
    ingest: async (original, assetId, url) => {
      created++;
      assert.equal(original.originalId, f.original.original_id);
      assert.match(url, /^https:\/\/tngo\.tv\/api\/internal\/original-source\//);
      identity = JSON.stringify({ assetId, originalId: original.originalId });
      return { id: "MuxAsset123456", status: "preparing", passthrough: identity };
    },
    asset: async () => ({
      id: "MuxAsset123456",
      status: ready ? "ready" : "preparing",
      passthrough: identity,
      duration: 30,
      tracks: [{ type: "video", max_width: 1920, max_height: 1080 }],
      playback_ids: [{ id: "SignedPlayback123", policy: "signed" }],
    }),
  };
  const first = await f.startStudioMuxUpload(f.scope, f.request, f.input, mux);
  assert.equal(first.status, "processing");
  assert.equal(created, 1);
  const replay = await f.startStudioMuxUpload(f.scope, f.request, f.input, mux);
  assert.equal(replay.id, first.id);
  assert.equal(created, 1);
  ready = true;
  const rows = await f.listStudioMuxUploads(f.scope, mux);
  assert.equal(rows[0].status, "ready");
  const media = f.raw
    .prepare(
      "SELECT inclusion_status,release_status,automatic_publish,automatic_syndication,width,height FROM official_channel_media WHERE id=?",
    )
    .get(first.mediaId);
  assert.deepEqual(
    { ...media },
    {
      inclusion_status: "included_private",
      release_status: "draft_only",
      automatic_publish: 0,
      automatic_syndication: 0,
      width: 1920,
      height: 1080,
    },
  );
  assert.equal(
    f.raw.prepare("SELECT video_provider,status FROM media_assets WHERE id=?").get(first.assetId)
      .video_provider,
    "mux",
  );
  assert.equal(
    f.raw
      .prepare("SELECT playback_policy FROM media_asset_mux_playback WHERE asset_id=?")
      .get(first.assetId).playback_policy,
    "signed",
  );
  await assert.rejects(
    f.startStudioMuxUpload(f.scope, f.request, { ...f.input, title: "Changed" }, mux),
    (error) => error.code === "UPLOAD_CHANGED",
  );
  assert.equal(created, 1);
});
test("ambiguous provider requests never re-ingest and another channel cannot claim an original", async (t) => {
  const f = await fixture(t);
  let created = 0;
  const mux = {
    ingest: async () => {
      created++;
      throw Error("timeout");
    },
    asset: async () => {
      throw Error("must not poll an unknown asset");
    },
  };
  await assert.rejects(
    f.startStudioMuxUpload(
      { ...f.scope, channel: { ...f.scope.channel, id: "foreign" } },
      f.request,
      f.input,
      mux,
    ),
    (error) => error.code === "ORIGINAL_NOT_FOUND",
  );
  assert.equal(created, 0);
  await assert.rejects(
    f.startStudioMuxUpload(f.scope, f.request, f.input, mux),
    (error) => error.code === "MUX_INGEST_UNCONFIRMED",
  );
  assert.equal(created, 1);
  assert.equal(
    (await f.startStudioMuxUpload(f.scope, f.request, f.input, mux)).status,
    "uncertain",
  );
  assert.equal(created, 1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM studio_mux_uploads").get().n, 1);
});
test("provider measurements reject a browser-claimed Film with portrait media", async (t) => {
  const f = await fixture(t);
  let identity;
  const mux = {
    ingest: async (original, assetId) => {
      identity = JSON.stringify({ assetId, originalId: original.originalId });
      return { id: "MuxAssetWrong1", status: "preparing", passthrough: identity };
    },
    asset: async () => ({
      id: "MuxAssetWrong1",
      status: "ready",
      passthrough: identity,
      duration: 30,
      tracks: [{ type: "video", max_width: 1080, max_height: 1920 }],
      playback_ids: [{ id: "SignedPlayback123", policy: "signed" }],
    }),
  };
  const result = await f.startStudioMuxUpload(f.scope, f.request, f.input, mux);
  assert.equal(result.status, "failed");
  assert.equal(result.errorCode, "MUX_STANDARD_REJECTED");
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM media_asset_mux_playback WHERE status='ready'").get().n,
    0,
  );
});
test("a request Mux refused is sent again under the same reservation", async (t) => {
  const f = await fixture(t);
  let created = 0;
  let refuse = true;
  const sent = [];
  const mux = {
    ingest: async (original, assetId) => {
      created++;
      sent.push(assetId);
      if (refuse) throw Error("MUX_REFUSED");
      return {
        id: "muxasset0000000001",
        status: "preparing",
        passthrough: JSON.stringify({ assetId, originalId: original.originalId }),
      };
    },
    asset: async () => ({ id: "muxasset0000000001", status: "preparing" }),
  };
  await assert.rejects(
    f.startStudioMuxUpload(f.scope, f.request, f.input, mux),
    (error) => error.code === "MUX_INGEST_UNCONFIRMED",
  );
  assert.equal(
    f.raw.prepare("SELECT error_code FROM studio_mux_uploads").get().error_code,
    "MUX_REFUSED",
  );
  await assert.rejects(
    f.startStudioMuxUpload(f.scope, f.request, f.input, mux),
    (error) => error.code === "MUX_INGEST_UNCONFIRMED",
  );
  refuse = false;
  const view = await f.startStudioMuxUpload(f.scope, f.request, f.input, mux);
  assert.equal(view.status, "processing");
  assert.equal(created, 3);
  assert.equal(new Set(sent).size, 1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM studio_mux_uploads").get().n, 1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM media_assets").get().n, 1);
  assert.equal(
    f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,
    "accepted",
  );
  assert.equal(
    (await f.startStudioMuxUpload(f.scope, f.request, f.input, mux)).status,
    "processing",
  );
  assert.equal(created, 3);
});
