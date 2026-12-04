import test from "node:test";
import assert from "node:assert/strict";
import { studiosFixture, load, insert } from "./helpers/studios-fixture.mjs";
async function fixture(t) {
  const f = await studiosFixture();
  t.after(f.close);
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  insert(f.raw, "media_assets", {
    id: "asset_rights",
    organization_id: "org_tngo",
    kind: "video_master",
    archive_provider: "r2_owned",
    status: "ready",
  });
  insert(f.raw, "official_channel_media", {
    id: "media_rights",
    organization_id: "org_tngo",
    channel_id: channel.id,
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: "rights-fixture",
    inclusion_status: "included_private",
    release_status: "draft_only",
    archive_asset_id: "asset_rights",
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  insert(f.raw, "media_uploads", {
    id: "upload_rights",
    organization_id: "org_tngo",
    channel_id: channel.id,
    asset_id: "asset_rights",
    target_media_id: "media_rights",
    status: "archive_validated",
    archive_verification_status: "verified",
    archive_verified_at: "2026-09-21T00:00:00Z",
    idempotency_key: "rights-fixture",
  });
  insert(f.raw, "media_processing_jobs", {
    id: "job_rights",
    organization_id: "org_tngo",
    asset_id: "asset_rights",
    job_type: "adaptive_package",
    provider: "cloudflare_stream",
    status: "blocked_rights",
  });
  insert(f.raw, "media_rights_declarations", {
    id: "rights_initial",
    organization_id: "org_tngo",
    upload_id: "upload_rights",
    declaration_version: 1,
    terms_version: "manufacturer_media_terms_v1",
    declaration_json: "{}",
    declaration_sha256: "a".repeat(64),
    declarant_email: "owner@fixture.test",
  });
  const brand = await load("lib/server/brand-studio.ts", f.deps);
  const route = await f.route("app/api/studio/media-uploads/[uploadId]/rights/route.ts", {
    ...brand,
    requireBrandMediaUpload: async () =>
      f.auth.role === "owner" && f.auth.organizationId === "org_tngo"
        ? { principal: f.auth, channel }
        : { response: f.deps.apiError("FORBIDDEN", "No scope", 403) },
  });
  const call = (body) =>
    route.POST(
      new Request("https://fixture.test/api", {
        method: "POST",
        headers: { origin: "https://fixture.test", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ uploadId: "upload_rights" }) },
    );
  return { ...f, call };
}
const body = {
  expectedVersion: 1,
  rightsOwner: "Fixture rights owner",
  rightsConfirmed: true,
  musicRightsStatus: "none",
  publicReleaseConfirmed: false,
};
test("asset rights rejects malformed JSON shapes/types without writing", async (t) => {
  const f = await fixture(t);
  for (const input of [
    null,
    [],
    { ...body, rightsOwner: 3 },
    { ...body, musicRightsStatus: {} },
    { ...body, rightsConfirmed: "true" },
  ])
    assert.equal((await f.call(input)).status, 400);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM media_rights_declarations").get().n, 1);
});
test("separate asset revision is immutable, stale-safe and leaves private publication untouched", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.call(body)).status, 200);
  assert.equal((await f.call(body)).status, 409);
  const row = f.raw
    .prepare("SELECT * FROM media_rights_declarations WHERE declaration_version=2")
    .get();
  assert.equal(row.declaration_sha256, await f.deps.sha256Hex(row.declaration_json));
  assert.equal(
    f.raw
      .prepare("SELECT declaration_json FROM media_rights_declarations WHERE id='rights_initial'")
      .get().declaration_json,
    "{}",
  );
  assert.deepEqual(
    {
      ...f.raw
        .prepare(
          "SELECT release_status,automatic_publish,automatic_syndication FROM official_channel_media WHERE id='media_rights'",
        )
        .get(),
    },
    { release_status: "draft_only", automatic_publish: 0, automatic_syndication: 0 },
  );
});
test("competing asset declarations cannot mutate the winning snapshot or processing job", async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all([
    f.call(body),
    f.call({
      ...body,
      rightsOwner: "Different rights holder",
      rightsConfirmed: false,
      musicRightsStatus: "unconfirmed",
    }),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  const declared = JSON.parse(
    f.raw
      .prepare("SELECT declaration_json FROM media_rights_declarations WHERE declaration_version=2")
      .get().declaration_json,
  );
  const current = f.raw
    .prepare("SELECT rights_owner,rights_confirmed FROM media_uploads WHERE id='upload_rights'")
    .get();
  assert.equal(current.rights_owner, declared.rightsOwner);
  assert.equal(current.rights_confirmed, Number(declared.rightsConfirmed));
  assert.equal(
    f.raw.prepare("SELECT status FROM media_processing_jobs WHERE id='job_rights'").get().status,
    declared.rightsConfirmed ? "awaiting_provider" : "blocked_rights",
  );
  assert.equal(
    f.raw
      .prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='media.rights.revised'")
      .get().n,
    1,
  );
});
test("scope denial and audit failure leave rights and processing unchanged", async (t) => {
  const f = await fixture(t);
  f.auth.role = "viewer";
  assert.equal((await f.call(body)).status, 403);
  f.auth.role = "owner";
  f.auth.organizationId = "other";
  assert.equal((await f.call(body)).status, 403);
  f.auth.organizationId = "org_tngo";
  f.raw.exec(
    "CREATE TRIGGER fail_rights BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await f.call(body)).status, 409);
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM media_rights_declarations").get().n, 1);
  assert.equal(
    f.raw.prepare("SELECT status FROM media_processing_jobs WHERE id='job_rights'").get().status,
    "blocked_rights",
  );
});
