import assert from "node:assert/strict";
import { createWorker, scriptManifest } from "../../tests/support/miniflare.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { load } from "../../tests/helpers/studios-fixture.mjs";
const evidence = "docs/testing/evidence/SHORT-FORM";
await mkdir(evidence, { recursive: true });
const mf = createWorker({
  manifest: scriptManifest('export default {fetch(){return new Response("Local test")}}'),
  compatibilityDate: "2026-05-22",
  env: { DB: { type: "d1", id: "short-form-fixture" } },
});
const checks = [];
try {
  const db = await mf.getD1Database("DB");
  // Existing Stream-state fixture schema; actual production statements run against workerd D1 below.
  const stateTest = await readFile("tests/version-12-stream-state.test.mjs", "utf8");
  const schema = stateTest.match(/database\.exec\(`([\s\S]*?)`\);/)[1];
  for (const statement of schema.split(";").filter((s) => s.trim()))
    await db.prepare(statement).run();
  for (const statement of [
    "CREATE TABLE organizations(id TEXT PRIMARY KEY)",
    "CREATE TABLE channels(id TEXT PRIMARY KEY,organization_id TEXT,channel_type TEXT,verification_status TEXT,publishing_status TEXT)",
    `CREATE TABLE official_channel_media(id TEXT PRIMARY KEY,organization_id TEXT,channel_id TEXT,media_kind TEXT,archive_asset_id TEXT,inclusion_status TEXT,release_status TEXT,public_approved_at TEXT,automatic_publish INTEGER DEFAULT 0,automatic_syndication INTEGER DEFAULT 0)`,
    `CREATE TABLE channel_audit_events(id TEXT PRIMARY KEY,organization_id TEXT,channel_id TEXT,actor_email TEXT,actor_role TEXT,action TEXT,entity_type TEXT,entity_id TEXT,request_id TEXT,payload_json TEXT,payload_sha256 TEXT,occurred_at TEXT,created_at TEXT)`,
    "ALTER TABLE media_uploads ADD COLUMN channel_id TEXT",
    "ALTER TABLE media_uploads ADD COLUMN target_media_id TEXT",
    "ALTER TABLE media_uploads ADD COLUMN rights_confirmed INTEGER",
    "ALTER TABLE media_uploads ADD COLUMN public_release_confirmed INTEGER",
    "ALTER TABLE media_uploads ADD COLUMN music_rights_status TEXT",
  ])
    await db.prepare(statement).run();
  for (const filename of [
    "drizzle/0039_brand_video_library.sql",
    "drizzle/0042_short_form_video.sql",
  ]) {
    for (const sql of (await readFile(filename, "utf8"))
      .split("--> statement-breakpoint")
      .filter((s) => s.trim()))
      await db.prepare(sql).run();
  }
  checks.push("actual 0039 and 0042 migrations apply on workerd D1");
  await db.batch([
    db.prepare("INSERT INTO organizations VALUES ('org_tngo')"),
    db.prepare(
      "INSERT INTO channels VALUES ('channel','org_tngo','manufacturer','verified','active')",
    ),
    db.prepare(
      "INSERT INTO official_channel_media(id,organization_id,channel_id,media_kind,archive_asset_id,inclusion_status,release_status) VALUES ('media_test','org_tngo','channel','video','asset_test','included_private','draft_only')",
    ),
    db.prepare(
      "INSERT INTO media_assets(id,organization_id,video_provider,provider_asset_id,status,updated_at) VALUES ('asset_test','org_tngo','cloudflare_stream',NULL,'processing','now')",
    ),
    db.prepare(
      "INSERT INTO media_processing_jobs(id,organization_id,asset_id,provider,status,updated_at) VALUES ('job_test','org_tngo','asset_test','cloudflare_stream','processing','now')",
    ),
  ]);
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const studio = await load("lib/server/brand-studio.ts", {
    ...cryptoHelpers,
    requestId: () => crypto.randomUUID(),
  });
  const library = await load("lib/server/brand-video-library.ts", { ...studio, getD1: () => db });
  const provider = await load("lib/server/cloudflare-stream.ts", { env: {} });
  const stream = await load("lib/server/stream-state.ts", provider);
  const target = {
    jobId: "job_test",
    assetId: "asset_test",
    mediaId: "media_test",
    organizationId: "org_tngo",
  };
  const uid = "11111111111111111111111111111111";
  const video = {
    uid,
    readyToStream: true,
    status: { state: "ready", pctComplete: 100 },
    requireSignedURLs: true,
    allowedOrigins: ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"],
    input: { width: 1080, height: 1920 },
    duration: 30,
  };
  await stream.persistStreamVideoState(
    db,
    target,
    video,
    "fixture",
    "fixture",
    "media.stream.reconciled",
  );
  const metadata = await db.prepare("SELECT * FROM media_asset_video_metadata").first();
  assert.equal(metadata.width, 1080);
  assert.equal(metadata.duration_ms, 30000);
  checks.push("actual Stream state batch persists trusted ready metadata on D1");
  const request = new Request("https://fixture.test/save");
  const save = (expectedVersion, extra = {}) =>
    library.saveCategory("channel", "media_test", "fixture", request, {
      expectedVersion,
      category: "general",
      videoFormat: "short_form",
      ...extra,
    });
  assert.equal((await save(0)).videoFormat, "short_form");
  assert.equal((await library.getVideoDetails("channel", "media_test")).shortFormEligible, true);
  await assert.rejects(
    save(1, { showOnChannel: true }),
    (e) => e.code === "VIDEO_SELECTION_NOT_READY",
  );
  assert.equal(
    (
      await db
        .prepare("SELECT inclusion_status FROM official_channel_media WHERE id='media_test'")
        .first()
    ).inclusion_status,
    "included_private",
  );
  checks.push(
    "trusted private classification succeeds without publishing or selecting private media",
  );
  await assert.rejects(save(0), (e) => e.code === "VIDEO_VERSION_CONFLICT");
  await db
    .prepare("UPDATE media_assets SET provider_asset_id='replacement' WHERE id='asset_test'")
    .run();
  assert.equal((await library.getVideoDetails("channel", "media_test")).shortFormEligible, false);
  await assert.rejects(save(1), (e) => e.code === "SHORT_FORM_NOT_ELIGIBLE");
  checks.push("stale versions and replacement-provider metadata cannot authorize selection");
  await writeFile(
    evidence + "/d1-runtime.json",
    JSON.stringify(
      {
        passed: true,
        scope: "Local Miniflare/workerd D1; synthetic records; no production access",
        checks,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify({ passed: true, checks }));
} finally {
  await mf.dispose();
}
