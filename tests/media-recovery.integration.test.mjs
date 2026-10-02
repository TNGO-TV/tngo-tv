import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { runMediaRecovery } from "../scripts/media-recovery.mjs";

const OLD = "2026-09-08T00:00:00.000Z";
const NOW = Date.parse("2026-09-08T02:00:00.000Z");
class Statement {
  constructor(raw, sql, args = []) { this.raw = raw; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.raw, this.sql, args); }
  async run() { return { meta: { changes: Number(this.raw.prepare(this.sql).run(...this.args).changes) } }; }
  async first() { return this.raw.prepare(this.sql).get(...this.args) ?? null; }
  async all() { return { results: this.raw.prepare(this.sql).all(...this.args) }; }
}
class D1 {
  constructor(raw) { this.raw = raw; }
  prepare(sql) { return new Statement(this.raw, sql); }
  async batch(statements) {
    this.raw.exec("BEGIN IMMEDIATE");
    try { const results = []; for (const s of statements) results.push(await s.run()); this.raw.exec("COMMIT"); return results; }
    catch (error) { this.raw.exec("ROLLBACK"); throw error; }
  }
}
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const sourceFile = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  let body = "";
  for (const node of sourceFile.statements) if (!ts.isImportDeclaration(node)) body += node.getFullText(sourceFile);
  const key = `__recovery_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const { ${Object.keys(dependencies).join(", ")} } = globalThis[${JSON.stringify(key)}];\n${body}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`); }
  finally { delete globalThis[key]; }
}
const provider = await load("lib/server/cloudflare-stream.ts", { env: {} });
const state = await load("lib/server/stream-state.ts", provider);

async function database() {
  const raw = new DatabaseSync(":memory:"); raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url))).filter((f) => /^\d+.*\.sql$/.test(f)).sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  const db = new D1(raw);
  insert(raw, "organizations", { id: "org_tngo", slug: "tngo", name: "TNGO", kind: "platform" });
  insert(raw, "channels", { id: "channel_test", organization_id: "org_tngo", slug: "test", name: "Test", channel_type: "manufacturer" });
  return db;
}
function insert(raw, table, values) {
  const data = { ...values };
  for (const column of raw.prepare(`PRAGMA table_info(${table})`).all()) {
    if (column.notnull && column.dflt_value === null && !(column.name in data)) data[column.name] = column.type.toLowerCase() === "integer" ? 0 : "";
  }
  raw.prepare(`INSERT INTO ${table} (${Object.keys(data).join(",")}) VALUES (${Object.keys(data).map(() => "?").join(",")})`).run(...Object.values(data));
}
function seed(db, id = 1, direct = false) {
  const uid = id.toString(16).padStart(32, "0");
  const assetId = `asset_${id}`, mediaId = `media_${id}`, jobId = `job_${id}`, uploadId = `upload_${id}`;
  insert(db.raw, "media_assets", { id: assetId, organization_id: "org_tngo", kind: direct ? "stream_source" : "video_master", status: "processing", archive_provider: direct ? "cloudflare_stream" : "r2_owned", video_provider: "cloudflare_stream", provider_asset_id: uid, stream_access_policy: "signed_required", updated_at: OLD });
  insert(db.raw, "official_channel_media", { id: mediaId, organization_id: "org_tngo", channel_id: "channel_test", media_kind: "video", source_provider: "google_drive", source_file_id: `source_${id}`, inclusion_status: "included_private", release_status: "draft_only", archive_asset_id: assetId, automatic_publish: 0, automatic_syndication: 0 });
  insert(db.raw, "media_uploads", { id: uploadId, organization_id: "org_tngo", channel_id: "channel_test", asset_id: assetId, target_media_id: mediaId, status: direct ? "uploading" : "archive_validated", provider_upload_id: direct ? `stream-tus:${uid}` : `r2_${id}`, byte_size: 100, storage_key: `archive/${id}`, archive_verification_status: "verified", archive_verified_at: OLD, idempotency_key: `upload_${id}` });
  insert(db.raw, "media_processing_jobs", { id: jobId, organization_id: "org_tngo", asset_id: assetId, job_type: "adaptive_package", provider: "cloudflare_stream", status: "processing", attempts: 1, updated_at: OLD, created_at: OLD });
  if (direct) insert(db.raw, "stream_direct_uploads", { id: `direct_${id}`, organization_id: "org_tngo", channel_id: "channel_test", asset_id: assetId, media_id: mediaId, upload_id: uploadId, provider_asset_id: uid, upload_url: `https://upload.example/${id}`, upload_length: 100, reserved_duration_seconds: 60, status: "transferring", expires_at: "2026-09-09T00:00:00.000Z" });
  return { uid, assetId, mediaId, jobId, uploadId };
}
const readyVideo = (uid, assetId = `asset_${parseInt(uid, 16)}`) => ({ uid, creator: "tngo-org_tngo", meta: { tngoAssetId: assetId, tngoAttempt: 1, name: `tngo:${assetId}` }, requireSignedURLs: true, allowedOrigins: ["tngo.tv", "tngotv.com", "tngo-tv.zenas-capetown.chatgpt.site"], readyToStream: true, status: { state: "ready", pctComplete: 100 } });
async function recovery(overrides = {}) {
  return load("lib/server/media-recovery.ts", { ...provider, ...state, getStreamVideo: async (uid) => readyVideo(uid), getDirectStreamUploadProgress: async () => ({ offset: 100, length: 100 }), ...overrides });
}

test("missed webhooks recover real migrated R2 and direct uploads without publication", async () => {
  const db = await database(); seed(db); seed(db, 2, true);
  const { recoverMediaJobs, mediaRecoveryHealth } = await recovery();
  assert.equal((await mediaRecoveryHealth(db, NOW)).recovery.heartbeat, "never_run");
  assert.deepEqual(await recoverMediaJobs(db, "recovery@test", () => NOW), { checked: 2, ready: 2, processing: 0, deferred: 0, attention: 0, busy: false });
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM media_processing_jobs WHERE status='ready'").get().n, 2);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM official_channel_media WHERE inclusion_status='included_private' AND release_status='draft_only' AND automatic_publish=0 AND automatic_syndication=0").get().n, 2);
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 0);
  assert.equal((await mediaRecoveryHealth(db, NOW)).recovery.heartbeat, "recent");
  assert.equal((await mediaRecoveryHealth(db, NOW + 16 * 60_000)).recovery.heartbeat, "stale");
});

test("incomplete direct transfers stay incomplete, back off, and stop for review", async () => {
  const db = await database(); seed(db, 1, true); let providerReads = 0;
  const { recoverMediaJobs } = await recovery({ getDirectStreamUploadProgress: async () => ({ offset: 40, length: 100 }), getStreamVideo: async () => { providerReads++; } });
  let now = NOW;
  for (let n = 0; n < 6; n++) {
    const result = await recoverMediaJobs(db, "recovery@test", () => now);
    assert.equal(result.checked, 1);
    assert.equal(result.attention, n === 5 ? 1 : 0);
    const check = db.raw.prepare("SELECT * FROM media_recovery_checks").get();
    assert.equal(check.consecutive_failures, n + 1);
    assert.equal((await recoverMediaJobs(db, "recovery@test", () => now + 1)).checked, 0);
    now = Date.parse(check.next_check_at);
  }
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => now + 86400_000)).checked, 0);
  assert.equal(providerReads, 0);
  assert.equal(db.raw.prepare("SELECT status FROM media_uploads").get().status, "uploading");
});

test("concurrent passes use one durable lease and stale leases can be reclaimed", async () => {
  const db = await database(); seed(db); let release;
  const gate = new Promise((resolve) => { release = resolve; }); let entered;
  const started = new Promise((resolve) => { entered = resolve; });
  const { recoverMediaJobs } = await recovery({ getStreamVideo: async (uid) => { entered(); await gate; return readyVideo(uid); } });
  const first = recoverMediaJobs(db, "recovery@test", () => NOW); await started;
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).busy, true);
  release(); await first;
  db.raw.prepare("UPDATE media_recovery_runs SET lease_token='dead-worker', lease_until=?").run(OLD);
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).busy, false);
});

test("late provider response cannot mark a replacement attempt ready", async () => {
  const db = await database(); const job = seed(db);
  const { recoverMediaJobs } = await recovery({ getStreamVideo: async (uid) => {
    db.raw.prepare("UPDATE media_processing_jobs SET attempts=2").run();
    db.raw.prepare("UPDATE media_assets SET provider_asset_id=?").run("f".repeat(32));
    return readyVideo(uid);
  } });
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).deferred, 1);
  assert.equal(db.raw.prepare("SELECT status FROM media_processing_jobs WHERE id=?").get(job.jobId).status, "processing");
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM official_channel_media_playback").get().n, 0);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n, 0);
});

test("identity and playback policy mismatches stop safely and redact provider exceptions", async () => {
  for (const variant of ["identity", "policy", "exception", "provider_error"]) {
    const db = await database(); seed(db);
    const { recoverMediaJobs, mediaRecoveryHealth } = await recovery({ getStreamVideo: async (uid) => {
      if (variant === "exception") throw new Error("secret=sensitive-signed-url");
      const video = readyVideo(uid);
      if (variant === "identity") video.creator = "other-tenant";
      if (variant === "policy") video.requireSignedURLs = false;
      if (variant === "provider_error") video.status = { state: "error", errorReasonCode: "bad-source" };
      return video;
    } });
    const result = await recoverMediaJobs(db, "recovery@test", () => NOW);
    assert.equal(result.ready, 0);
    assert.equal(result.attention, variant === "exception" ? 0 : 1);
    assert.doesNotMatch(JSON.stringify(await mediaRecoveryHealth(db, NOW)), /sensitive|signed-url|upload.example/);
  }
});

test("batch size is bounded and next pass advances to remaining jobs", async () => {
  const db = await database(); for (let n = 1; n <= 7; n++) seed(db, n);
  const { recoverMediaJobs } = await recovery();
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 5);
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 2);
});

test("aborted, unverified, unpublished-excluded and unsubmitted jobs are not checked", async () => {
  const db = await database(); for (let n = 1; n <= 4; n++) seed(db, n);
  db.raw.exec("UPDATE media_uploads SET status='aborted' WHERE id='upload_1'; UPDATE media_uploads SET archive_verification_status='pending' WHERE id='upload_2'; UPDATE official_channel_media SET inclusion_status='excluded' WHERE id='media_3'; UPDATE media_processing_jobs SET status='awaiting_provider' WHERE id='job_4'");
  const { recoverMediaJobs } = await recovery({ getStreamVideo: async () => { assert.fail("Provider must not be called"); } });
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 0);
});

test("machine credential validation fails closed and runner never follows redirects or exposes payloads", async () => {
  const { timingSafeEqual } = await import("node:crypto");
  const { validRecoveryAuthorization } = await load("lib/server/media-recovery-auth.ts", { timingSafeEqual });
  const token = "a".repeat(64);
  assert.equal(validRecoveryAuthorization(new Request("https://tngotv.com"), token), false);
  const req = new Request("https://tngotv.com", { headers: { authorization: `Bearer ${token}` } });
  assert.equal(validRecoveryAuthorization(req, undefined), false);
  assert.equal(validRecoveryAuthorization(req, "b".repeat(64)), false);
  assert.equal(validRecoveryAuthorization(req, token), true);
  await assert.rejects(runMediaRecovery({ token: "short" }), /not configured/);
  const result = await runMediaRecovery({ token, fetchImpl: async (url, init) => {
    assert.equal(url, "https://tngotv.com/api/internal/media-recovery"); assert.equal(init.redirect, "error");
    return Response.json({ checked: 1, ready: 1, processing: 0, deferred: 0, attention: 0, private: "do-not-return" });
  } });
  assert.doesNotMatch(JSON.stringify(result), /do-not-return/);
});

test("withdrawal or cancellation during a provider read prevents all recovery writes", async () => {
  for (const mutation of ["UPDATE media_uploads SET status='aborting'", "UPDATE official_channel_media SET inclusion_status='excluded'"]) {
    const db = await database(); seed(db);
    const { recoverMediaJobs } = await recovery({ getStreamVideo: async (uid) => { db.raw.exec(mutation); return readyVideo(uid); } });
    assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).ready, 0);
    assert.equal(db.raw.prepare("SELECT status FROM media_assets").get().status, "processing");
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM official_channel_media_playback").get().n, 0);
  }
});

test("an interrupted pass leaves its heartbeat incomplete and releases its lease", async () => {
  const db = await database(); seed(db);
  const { recoverMediaJobs, mediaRecoveryHealth } = await recovery();
  const original = db.prepare.bind(db);
  db.prepare = (sql) => { if (sql.includes("FROM media_processing_jobs job\n")) throw new Error("DB unavailable"); return original(sql); };
  await assert.rejects(recoverMediaJobs(db, "recovery@test", () => NOW), /MEDIA_RECOVERY_PASS_FAILED/);
  db.prepare = original;
  const health = await mediaRecoveryHealth(db, NOW);
  assert.equal(health.recovery.heartbeat, "never_run"); assert.equal(health.recovery.running, 0);
});

test("machine and owner routes deny unauthorized work before touching jobs", async () => {
  const { timingSafeEqual } = await import("node:crypto");
  const auth = await load("lib/server/media-recovery-auth.ts", { timingSafeEqual });
  let runs = 0;
  const deps = {
    ...auth, env: { TNGO_MEDIA_RECOVERY_TOKEN: "a".repeat(64) },
    getD1: () => { runs++; return {}; }, recoverMediaJobs: async () => ({ checked: 0 }), recoverAcademyMedia: async () => ({ checked: 0 }), mediaRecoveryHealth: async () => ({}),
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    requireStudioOwner: async (req, options) => {
      if (req.headers.get("x-test-owner") !== "yes") return { response: new Response(null, { status: 403 }) };
      if (options?.sameOrigin && req.headers.get("origin") !== "https://tngotv.com") return { response: new Response(null, { status: 403 }) };
      return { response: null, actor: "owner@test" };
    },
  };
  const machine = await load("app/api/internal/media-recovery/route.ts", deps);
  const owner = await load("app/api/studio/media-recovery/route.ts", deps);
  const req = new Request("https://tngotv.com/api/internal/media-recovery", { method: "POST" });
  assert.equal((await machine.POST(req)).status, 401); assert.equal((await machine.GET(req)).status, 401);
  assert.equal((await owner.POST(req)).status, 403); assert.equal((await owner.GET(req)).status, 403);
  assert.equal((await owner.POST(new Request(req, { headers: { "x-test-owner": "yes", origin: "https://attacker.example" } }))).status, 403);
  assert.equal(runs, 0);
  assert.equal((await machine.POST(new Request(req, { headers: { authorization: `Bearer ${"a".repeat(64)}` } }))).status, 200);
  assert.equal((await owner.POST(new Request(req, { headers: { "x-test-owner": "yes", origin: "https://tngotv.com" } }))).status, 200);
  assert.equal(runs, 2);
});

// SO2 executes the manual reconciliation route with the same migrated SQL/state
// implementation as recovery. Identity and provider transport remain fixtures.
async function manualReconcile(db, overrides = {}) {
  const route = await load("app/api/studio/media-processing/[jobId]/reconcile/route.ts", {
    ...provider, ...state,
    getD1: () => db,
    assertStreamProviderConfigured: () => {},
    getStreamVideo: async (uid) => readyVideo(uid),
    secureStreamVideo: async (video) => video,
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    requestId: () => "manual-fixture-request",
    requireStudioOwner: async (request, options) => {
      assert.equal(options?.sameOrigin, true);
      if (request.headers.get("x-test-role") !== "owner") return { response: new Response(null, { status: 403 }) };
      if (request.headers.get("origin") !== "https://tngotv.com") return { response: new Response(null, { status: 403 }) };
      return { organizationId: "org_tngo", actor: "owner@test" };
    },
    ...overrides,
  });
  return (jobId = "job_1", headers = {}) => route.POST(new Request("https://tngotv.com/api/studio/media-processing/job_1/reconcile", {
    method: "POST", headers: { "x-test-role": "owner", origin: "https://tngotv.com", ...headers },
  }), { params: Promise.resolve({ jobId }) });
}
function privateMaster(db) {
  const media = db.raw.prepare("SELECT inclusion_status,release_status,automatic_publish,automatic_syndication FROM official_channel_media WHERE id='media_1'").get();
  assert.deepEqual({ ...media }, { inclusion_status: "included_private", release_status: "draft_only", automatic_publish: 0, automatic_syndication: 0 });
}

test("manual reconcile denies role/origin and ineligible jobs before provider reads", async t => {
  const db = await database(); t.after(() => db.raw.close()); seed(db);
  let reads = 0;
  const reconcile = await manualReconcile(db, { getStreamVideo: async () => { reads++; assert.fail("Provider read denied"); } });
  for (const headers of [{ "x-test-role": "viewer" }, { "x-test-role": "" }, { origin: "https://attacker.example" }]) {
    assert.equal((await reconcile("job_1", headers)).status, 403);
  }
  assert.equal((await reconcile("unknown")).status, 404);
  db.raw.exec("UPDATE media_uploads SET archive_verification_status='pending'");
  assert.equal((await reconcile()).status, 404);
  assert.equal(reads, 0); privateMaster(db);
});

test("manual reconcile provider failure is redacted and retry/replay stays private", async t => {
  const db = await database(); t.after(() => db.raw.close()); seed(db);
  let fail = true;
  const reconcile = await manualReconcile(db, { getStreamVideo: async uid => {
    if (fail) throw new Error("secret-provider-fixture-token");
    return readyVideo(uid);
  } });
  const failed = await reconcile(); assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /secret-provider-fixture-token/);
  assert.equal(db.raw.prepare("SELECT status FROM media_processing_jobs").get().status, "processing");
  fail = false;
  for (let i = 0; i < 2; i++) {
    const response = await reconcile(); assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).job.status, "ready");
  }
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events WHERE action='media.stream.reconciled'").get().n, 1);
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM official_channel_media_playback").get().n, 1);
  privateMaster(db);
});

test("manual reconcile rejects provider identity and playback policy mismatches", async t => {
  for (const variant of ["creator", "asset", "attempt", "policy"]) {
    const db = await database(); t.after(() => db.raw.close()); seed(db);
    const reconcile = await manualReconcile(db, { getStreamVideo: async uid => {
      const video = readyVideo(uid);
      if (variant === "creator") video.creator = "other-tenant";
      if (variant === "asset") video.meta.tngoAssetId = "other-asset";
      if (variant === "attempt") video.meta.tngoAttempt = 2;
      if (variant === "policy") video.requireSignedURLs = false;
      return video;
    } });
    assert.equal((await reconcile()).status, 409, variant);
    assert.equal(db.raw.prepare("SELECT status FROM media_processing_jobs").get().status, "processing");
    assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 0);
    privateMaster(db);
  }
});

test("manual reconcile cannot apply late results after replacement or withdrawal", async t => {
  for (const mutation of [
    "UPDATE media_processing_jobs SET attempts=2",
    "UPDATE media_processing_jobs SET attempts=2; UPDATE media_assets SET provider_asset_id='ffffffffffffffffffffffffffffffff'",
    "UPDATE media_uploads SET status='aborting'",
    "UPDATE official_channel_media SET inclusion_status='excluded'",
  ]) {
    const db = await database(); t.after(() => db.raw.close()); seed(db);
    const reconcile = await manualReconcile(db, { getStreamVideo: async uid => {
      db.raw.exec(mutation); return readyVideo(uid);
    } });
    assert.equal((await reconcile()).status, 409, mutation);
    assert.equal(db.raw.prepare("SELECT status FROM media_processing_jobs").get().status, "processing");
    assert.equal(db.raw.prepare("SELECT status FROM media_assets").get().status, "processing");
    assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM official_channel_media_playback").get().n, 0);
    assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 0);
  }
});

test("manual reconcile records provider errors without allowing delayed processing to clear them", async t => {
  const db = await database(); t.after(() => db.raw.close()); seed(db);
  let status = { state: "error", errorReasonCode: "bad-source" };
  const reconcile = await manualReconcile(db, { getStreamVideo: async uid => ({ ...readyVideo(uid), readyToStream: false, status }) });
  assert.equal((await (await reconcile()).json()).job.status, "provider_error");
  status = { state: "inprogress" };
  assert.equal((await (await reconcile()).json()).job.status, "provider_error");
  privateMaster(db);
});
