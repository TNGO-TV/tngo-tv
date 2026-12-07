import test from "node:test";
import assert from "node:assert/strict";
import { studiosFixture, insert, load } from "./helpers/studios-fixture.mjs";
const req = (body, method = "POST") =>
  new Request("https://fixture.test/api", {
    method,
    headers: { origin: "https://fixture.test", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
test("channel workspace rejects malformed input and creates one private audited workspace", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  for (const value of [null, [], 42, "bad", {}])
    assert.equal((await f.routes.workspaces.POST(req(value))).status, 400);
  const body = { name: "Fixture private channel", slug: "fixture-private", channelType: "creator" };
  assert.equal((await f.routes.workspaces.POST(req(body))).status, 201);
  assert.equal((await f.routes.workspaces.POST(req(body))).status, 409);
  assert.equal(
    f.raw.prepare("SELECT publishing_status FROM channels WHERE slug='fixture-private'").get()
      .publishing_status,
    "draft",
  );
  assert.equal(
    f.raw
      .prepare(
        "SELECT COUNT(*) AS n FROM channel_audit_events WHERE action='channel_studio.workspace_created'",
      )
      .get().n,
    1,
  );
  f.auth.role = "viewer";
  assert.equal((await f.routes.workspaces.POST(req({ ...body, slug: "denied" }))).status, 403);
  f.auth.role = "owner";
  f.auth.organizationId = "other";
  assert.deepEqual(
    (await (await f.routes.workspaces.GET(new Request("https://fixture.test"))).json()).workspaces,
    [],
  );
});
test("workspace audit failure rolls back channel and workspace together", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  f.raw.exec(
    "CREATE TRIGGER fixture_fail BEFORE INSERT ON channel_audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal(
    (await f.routes.workspaces.POST(req({ name: "Rollback fixture", channelType: "creator" })))
      .status,
    500,
  );
  assert.equal(
    f.raw.prepare("SELECT COUNT(*) AS n FROM channels WHERE slug='rollback-fixture'").get().n,
    0,
  );
});
test("private playback refuses unmatched media without invoking the signing provider", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  let signs = 0;
  const route = await f.route(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts",
    {
      requireBrandChannel: async () => ({
        channel: { id: "channel_fixture" },
        principal: { organizationId: "org_tngo" },
      }),
      validStreamUid: () => true,
      createStreamPlaybackToken: async () => {
        signs++;
        return "fixture";
      },
      streamSignedHlsUrl: () => "/fixture.m3u8",
    },
  );
  const result = await route.POST(req({}), {
    params: Promise.resolve({ slug: "fixture", mediaId: "media_missing" }),
  });
  assert.equal(result.status, 404);
  assert.equal(signs, 0);
});
test("artwork review binds tenant and version and rolls back on audit failure", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  insert(f.raw, "media_assets", {
    id: "asset_fixture",
    organization_id: "org_tngo",
    kind: "channel_artwork",
    storage_key: "fixture/artwork",
    archive_provider: "r2_owned",
    status: "ready",
  });
  insert(f.raw, "channel_artwork_assets", {
    id: "art_fixture",
    organization_id: "org_tngo",
    channel_id: channel.id,
    asset_id: "asset_fixture",
    slot: "channel_hero",
    width: 2560,
    height: 1440,
    status: "pending_review",
    version: 1,
  });
  const helpers = await load("lib/server/brand-studio.ts", f.deps);
  const domain = await load("lib/domain/channel-studio.ts");
  let organizationId = "org_tngo";
  const route = await f.route("app/api/brand-studio/channels/[slug]/artwork/[slot]/route.ts", {
    ...(await load("lib/server/channel-artwork-mutations.ts")),
    ...helpers,
    ...domain,
    requireBrandChannel: async () => ({
      principal: { organizationId, actor: f.auth.actor },
      channel,
    }),
  });
  const call = (v, status = "approved") =>
    route.PATCH(req({ expectedVersion: v, status }, "PATCH"), {
      params: Promise.resolve({ slug: "pof-usa", slot: "channel_hero" }),
    });
  organizationId = "other";
  assert.equal((await call(1)).status, 404);
  organizationId = "org_tngo";
  assert.equal((await call(1)).status, 200);
  assert.equal((await call(1, "hidden")).status, 409);
  assert.equal(
    f.raw
      .prepare("SELECT COUNT(*) AS n FROM channel_audit_events WHERE entity_id='art_fixture'")
      .get().n,
    1,
  );
  f.raw.exec(
    "CREATE TRIGGER fixture_fail BEFORE INSERT ON channel_audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await call(2, "hidden")).status, 500);
  assert.deepEqual(
    {
      ...f.raw
        .prepare("SELECT status,version FROM channel_artwork_assets WHERE id='art_fixture'")
        .get(),
    },
    { status: "approved", version: 2 },
  );
});

test("manual editorial decisions preserve immutable versions and never release a private film", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  insert(f.raw, "official_channel_media", {
    id: "media_fixture_review",
    organization_id: "org_tngo",
    channel_id: channel.id,
    title: "Private fixture film.mp4",
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: "fixture-review",
    inclusion_status: "included_private",
    release_status: "draft_only",
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  const route = f.routes.editorial;
  const call = (version, status, title = "Fixture title") =>
    route.PATCH(
      req(
        {
          expectedVersion: version,
          status,
          curatedTitle: title,
          channelSection: "Official films",
        },
        "PATCH",
      ),
      { params: Promise.resolve({ mediaId: "media_fixture_review" }) },
    );
  assert.equal((await call(0, "draft")).status, 200);
  assert.equal((await call(0, "approved")).status, 409);
  assert.equal((await call(1, "approved")).status, 200);
  assert.equal((await call(2, "draft", "Revised fixture title")).status, 200);
  assert.deepEqual(
    f.raw
      .prepare(
        "SELECT version,status FROM official_channel_media_editorial_versions WHERE media_id='media_fixture_review' ORDER BY version",
      )
      .all()
      .map((x) => ({ ...x })),
    [
      { version: 1, status: "draft" },
      { version: 2, status: "approved" },
      { version: 3, status: "draft" },
    ],
  );
  assert.equal(
    f.raw
      .prepare("SELECT release_status FROM official_channel_media WHERE id='media_fixture_review'")
      .get().release_status,
    "draft_only",
  );
  f.auth.organizationId = "other";
  assert.equal((await call(3, "approved")).status, 404);
  f.auth.organizationId = "org_tngo";
  f.auth.role = "viewer";
  assert.equal((await call(3, "approved")).status, 403);
  f.auth.role = "owner";
  f.raw.exec(
    "CREATE TRIGGER fixture_fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  await assert.rejects(call(3, "approved"));
  assert.equal(
    f.raw
      .prepare(
        "SELECT MAX(version) AS v FROM official_channel_media_editorial_versions WHERE media_id='media_fixture_review'",
      )
      .get().v,
    3,
  );
});

test("private playback signs only the ready rights-cleared current archive and redacts provider failure", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  insert(f.raw, "media_assets", {
    id: "asset_preview",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "ready",
    archive_provider: "r2_owned",
    video_provider: "mux",
    provider_asset_id: "MuxPreviewAsset0000000000",
    stream_access_policy: "signed_required",
  });
  insert(f.raw, "media_asset_mux_playback", {
    asset_id: "asset_preview",
    organization_id: "org_tngo",
    mux_asset_id: "MuxPreviewAsset0000000000",
    playback_id: "pMuxPreviewAsset0000000000",
    playback_policy: "signed",
    status: "ready",
  });
  insert(f.raw, "official_channel_media", {
    id: "media_preview",
    organization_id: "org_tngo",
    channel_id: channel.id,
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: "fixture-preview",
    inclusion_status: "included_private",
    release_status: "draft_only",
    archive_asset_id: "asset_preview",
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  insert(f.raw, "media_uploads", {
    id: "upload_preview",
    organization_id: "org_tngo",
    channel_id: channel.id,
    asset_id: "asset_preview",
    target_media_id: "media_preview",
    status: "archive_validated",
    archive_verification_status: "verified",
    archive_verified_at: "2026-09-14T00:00:00Z",
    rights_confirmed: 1,
    music_rights_status: "none",
    idempotency_key: "fixture-preview",
  });
  insert(f.raw, "media_processing_jobs", {
    id: "job_preview",
    organization_id: "org_tngo",
    asset_id: "asset_preview",
    job_type: "adaptive_package",
    provider: "mux",
    status: "ready",
  });
  insert(f.raw, "official_channel_media_playback", {
    media_id: "media_preview",
    source_kind: "mux",
    playback_status: "stream_ready",
  });
  let signs = 0,
    fail = false,
    channelId = channel.id;
  const route = await f.route(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts",
    {
      requireBrandChannel: async () => ({
        channel: { id: channelId },
        principal: { organizationId: "org_tngo" },
      }),
      issueMuxPlayback: async (_db, assetId) => {
        assert.equal(assetId, "asset_preview");
        signs++;
        if (fail) throw Error("private-provider-secret");
        return "https://stream.mux.com/pMuxPreviewAsset0000000000.m3u8?token=fixture";
      },
    },
  );
  const call = () =>
    route.POST(req({}), { params: Promise.resolve({ slug: "pof-usa", mediaId: "media_preview" }) });
  let result = await call();
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(signs, 1);
  channelId = "wrong-channel";
  assert.equal((await call()).status, 404);
  assert.equal(signs, 1);
  channelId = channel.id;
  f.raw.exec("UPDATE media_uploads SET rights_confirmed=0 WHERE id='upload_preview'");
  assert.equal((await call()).status, 404);
  assert.equal(signs, 1);
  f.raw.exec("UPDATE media_uploads SET rights_confirmed=1 WHERE id='upload_preview'");
  fail = true;
  result = await call();
  assert.equal(result.status, 503);
  assert.doesNotMatch(await result.text(), /private-provider-secret/);
  assert.equal(
    f.raw
      .prepare("SELECT release_status FROM official_channel_media WHERE id='media_preview'")
      .get().release_status,
    "draft_only",
  );
});
