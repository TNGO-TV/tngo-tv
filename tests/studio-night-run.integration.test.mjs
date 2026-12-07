import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";

test("retained Mux original → review → publish → channel visibility → withdrawal invalidates edge HTML", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw
    .prepare(
      "SELECT id,slug,name,channel_type AS channelType,verification_status AS verificationStatus,publishing_status AS publishingStatus FROM channels WHERE slug='pof-usa'",
    )
    .get();
  channel.role = "owner";
  const principal = { ...f.auth, isOwner: true, channels: [channel] },
    scope = { channel, principal };
  const errors = await load("lib/server/brand-studio.ts", f.deps),
    standards = await load("lib/domain/upload-standard.ts");
  const original = {
    original_id: "original_00000000-0000-4000-8000-000000000002",
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: channel.id,
    actor: principal.actor,
    storage_key: "originals/private/film.mp4",
    object_etag: "retained-etag",
    byte_size: 1024,
    filename: "film.mp4",
    mime_type: "video/mp4",
    checksum_algorithm: "sha256_part_manifest_v1",
    checksum: "d".repeat(64),
    provenance: "authenticated_browser_original",
    verified_at: new Date().toISOString(),
  };
  insert(f.raw, "media_original_uploads", {
    id: original.original_id,
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: channel.id,
    actor: principal.actor,
    idempotency_key: "night-original-key",
    request_sha256: "c".repeat(64),
    object_etag: original.object_etag,
    manifest_sha256: original.checksum,
    verified_at: original.verified_at,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    filename: "film.mp4",
    mime_type: "video/mp4",
    byte_size: 1024,
    client_fingerprint_sha256: "e".repeat(64),
    storage_key: original.storage_key,
    part_size: 8388608,
    total_parts: 1,
    status: "verified",
  });
  insert(f.raw, "media_original_receipts", original);
  const ingest = await load("lib/server/studio-mux-uploads.ts", {
    ...f.deps,
    ...errors,
    ...standards,
    ...(await load("lib/server/studio-mux.ts", standards)),
    requireOriginalReceipt: async () => original,
    signedOriginalSourceUrl: async (id, origin) =>
      `${origin}/api/internal/original-source/${id}?exp=4102444800&sig=${"a".repeat(64)}`,
  });
  let identity;
  const mux = {
    ingest: async (_original, assetId) => {
      identity = JSON.stringify({ assetId, originalId: original.original_id });
      return { id: "MuxNightAsset123", status: "preparing", passthrough: identity };
    },
    asset: async () => ({
      id: "MuxNightAsset123",
      status: "ready",
      passthrough: identity,
      duration: 20,
      tracks: [{ type: "video", max_width: 1920, max_height: 1080 }],
      playback_ids: [{ id: "SignedNightPlay123", policy: "signed" }],
    }),
  };
  const uploaded = await ingest.startStudioMuxUpload(
    scope,
    new Request("https://tngo.tv/upload", {
      headers: { "idempotency-key": "night-upload-123456" },
    }),
    {
      originalId: original.original_id,
      filename: original.filename,
      byteSize: 1024,
      format: "film",
      title: "Studio film",
      synopsis: "Film label",
      width: 1920,
      height: 1080,
      durationSeconds: 20,
      rightsOwner: "Rights holder",
      musicRightsStatus: "owned",
      rightsConfirmed: false,
      publicReleaseConfirmed: false,
    },
    mux,
  );
  assert.equal(uploaded.status, "ready");
  const short = await load("lib/server/short-form-video.ts");
  const publicRoute = await f.route("app/api/v1/channels/[slug]/official-media/route.ts", {
    ...short,
    ...(await load("lib/domain/original-video-selection.ts")),
    muxPlaybackConfigured: () => true,
  });
  const publicContext = { params: Promise.resolve({ slug: channel.slug }) };
  const publicItems = async () =>
    (await (await publicRoute.GET(new Request("https://tngo.local"), publicContext)).json()).items;
  assert.ok(!(await publicItems()).some((item) => item.id === uploaded.mediaId));
  const mail = await load("lib/server/studio-media-mail.ts");
  const projection = await load("lib/server/studio-publication-projection.ts", {
    ...f.deps,
    ...errors,
  });
  const publish = await f.route(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/publish/route.ts",
    {
      ...errors,
      ...standards,
      ...(await load("lib/domain/vetted-publish.ts")),
      ...mail,
      ...projection,
      requireBrandChannel: async () => scope,
    },
  );
  const context = { params: Promise.resolve({ slug: channel.slug, mediaId: uploaded.mediaId }) };
  const request = (action) =>
    new Request("https://tngo.local/publish", {
      method: "POST",
      headers: { origin: "https://tngo.local", "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
  assert.equal(
    (await publish.POST(request("publish"), context)).status,
    409,
    "rights are required",
  );
  f.raw
    .prepare(
      "UPDATE media_uploads SET rights_confirmed=1,public_release_confirmed=1,version=version+1 WHERE id=?",
    )
    .run(
      f.raw.prepare("SELECT upload_id FROM studio_mux_uploads WHERE id=?").get(uploaded.id)
        .upload_id,
    );
  assert.equal(
    (await (await publish.POST(request("publish"), context)).json()).error,
    "REVIEW_STILL_REQUIRED",
  );
  const review = await f.route("app/api/studio/media-upload-reviews/route.ts", {
    ...errors,
    ...mail,
    ...(await load("lib/domain/content-check.ts")),
  });
  const decision = (body) =>
    new Request("https://tngo.local/review", {
      method: "POST",
      headers: { origin: "https://tngo.local", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const rejected = await review.POST(
    decision({
      mediaId: uploaded.mediaId,
      status: "removed",
      note: "Review the label.",
      version: 0,
    }),
  );
  assert.equal(rejected.status, 200, await rejected.text());
  assert.ok(!(await publicItems()).some((item) => item.id === uploaded.mediaId));
  const approved = await review.POST(
    decision({ mediaId: uploaded.mediaId, status: "cleared", version: 1 }),
  );
  assert.equal(approved.status, 200, await approved.text());
  const { withBrandPageCache } = await load("worker/brand-page-cache.ts");
  const entries = new Map(),
    keys = [],
    pending = [];
  let renders = 0;
  const cache = {
    match: async (key) => {
      keys.push(key.url);
      return entries.get(key.url)?.clone();
    },
    put: async (key, value) => entries.set(key.url, value),
  };
  const revisionDb = {
    prepare: (sql) => sql,
    batch: async (statements) =>
      statements.map((sql) => ({ success: true, results: f.raw.prepare(sql).all() })),
  };
  const html = async () => {
    const result = await withBrandPageCache(
      new Request("https://tngo.local/brands/pof-usa", { headers: { accept: "text/html" } }),
      revisionDb,
      cache,
      "night",
      async () => new Response("render " + ++renders, { headers: { "content-type": "text/html" } }),
      (promise) => pending.push(promise),
    );
    await Promise.all(pending);
    return result.text();
  };
  assert.equal(await html(), "render 1");
  assert.equal(await html(), "render 1");
  const released = await publish.POST(request("publish"), context);
  assert.equal(released.status, 200, await released.text());
  const publicFilm = (await publicItems()).find((item) => item.id === uploaded.mediaId);
  assert.ok(publicFilm);
  assert.equal(publicFilm.showOnChannel, true);
  assert.match(publicFilm.watchPagePath, /\/watch\/films\//);
  assert.equal(await html(), "render 2");
  assert.notEqual(keys[1], keys[2], "publish replaces the reachable edge cache key");
  const takenDown = await publish.POST(request("takedown"), context);
  assert.equal(takenDown.status, 200);
  assert.ok(!(await publicItems()).some((item) => item.id === uploaded.mediaId));
  assert.equal(await html(), "render 3");
  const wrongChannel = await f.route(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/publish/route.ts",
    {
      ...errors,
      ...standards,
      ...(await load("lib/domain/vetted-publish.ts")),
      ...mail,
      ...projection,
      requireBrandChannel: async () => ({
        ...scope,
        channel: { ...channel, id: "another-channel" },
      }),
    },
  );
  assert.equal((await wrongChannel.POST(request("publish"), context)).status, 404);
});
