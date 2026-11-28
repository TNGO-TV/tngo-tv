import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { runMediaRecovery } from "../scripts/media-recovery.mjs";

const OLD = "2026-09-08T00:00:00.000Z";
const NOW = Date.parse("2026-09-08T02:00:00.000Z");
class Statement {
  constructor(raw, sql, args = []) {
    this.raw = raw;
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    return new Statement(this.raw, this.sql, args);
  }
  async run() {
    return { meta: { changes: Number(this.raw.prepare(this.sql).run(...this.args).changes) } };
  }
  async first() {
    return this.raw.prepare(this.sql).get(...this.args) ?? null;
  }
  async all() {
    return { results: this.raw.prepare(this.sql).all(...this.args) };
  }
}
class D1 {
  constructor(raw) {
    this.raw = raw;
  }
  prepare(sql) {
    return new Statement(this.raw, sql);
  }
  async batch(statements) {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const s of statements) results.push(await s.run());
      this.raw.exec("COMMIT");
      return results;
    } catch (error) {
      this.raw.exec("ROLLBACK");
      throw error;
    }
  }
}
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const sourceFile = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  let body = "";
  for (const node of sourceFile.statements)
    if (!ts.isImportDeclaration(node)) body += node.getFullText(sourceFile);
  const key = `__recovery_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const { ${Object.keys(dependencies).join(", ")} } = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const provider = await load("lib/server/cloudflare-stream.ts", { env: {} });
const state = await load("lib/server/stream-state.ts", provider);

async function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  const db = new D1(raw);
  insert(raw, "organizations", { id: "org_tngo", slug: "tngo", name: "TNGO", kind: "platform" });
  insert(raw, "channels", {
    id: "channel_test",
    organization_id: "org_tngo",
    slug: "test",
    name: "Test",
    channel_type: "manufacturer",
  });
  return db;
}
function insert(raw, table, values) {
  const data = { ...values };
  for (const column of raw.prepare(`PRAGMA table_info(${table})`).all()) {
    if (column.notnull && column.dflt_value === null && !(column.name in data))
      data[column.name] = column.type.toLowerCase() === "integer" ? 0 : "";
  }
  raw
    .prepare(
      `INSERT INTO ${table} (${Object.keys(data).join(",")}) VALUES (${Object.keys(data)
        .map(() => "?")
        .join(",")})`,
    )
    .run(...Object.values(data));
}
function seed(db, id = 1, direct = false) {
  const uid = id.toString(16).padStart(32, "0");
  const assetId = `asset_${id}`,
    mediaId = `media_${id}`,
    jobId = `job_${id}`,
    uploadId = `upload_${id}`;
  insert(db.raw, "media_assets", {
    id: assetId,
    organization_id: "org_tngo",
    kind: direct ? "stream_source" : "video_master",
    status: "processing",
    archive_provider: direct ? "cloudflare_stream" : "r2_owned",
    storage_key: "archive/" + id,
    byte_size: 100,
    video_provider: "cloudflare_stream",
    provider_asset_id: uid,
    stream_access_policy: "signed_required",
    updated_at: OLD,
  });
  insert(db.raw, "official_channel_media", {
    id: mediaId,
    organization_id: "org_tngo",
    channel_id: "channel_test",
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: `source_${id}`,
    inclusion_status: "included_private",
    release_status: "draft_only",
    archive_asset_id: assetId,
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  insert(db.raw, "media_uploads", {
    id: uploadId,
    organization_id: "org_tngo",
    channel_id: "channel_test",
    asset_id: assetId,
    target_media_id: mediaId,
    status: direct ? "uploading" : "archive_validated",
    provider_upload_id: direct ? `stream-tus:${uid}` : `r2_${id}`,
    byte_size: 100,
    storage_key: `archive/${id}`,
    archive_verification_status: "verified",
    archive_verified_at: OLD,
    archive_etag: "archive-etag-" + id,
    idempotency_key: `upload_${id}`,
  });
  insert(db.raw, "media_processing_jobs", {
    id: jobId,
    organization_id: "org_tngo",
    asset_id: assetId,
    job_type: "adaptive_package",
    provider: "cloudflare_stream",
    status: "processing",
    attempts: 1,
    updated_at: OLD,
    created_at: OLD,
  });
  if (direct)
    insert(db.raw, "stream_direct_uploads", {
      id: `direct_${id}`,
      organization_id: "org_tngo",
      channel_id: "channel_test",
      asset_id: assetId,
      media_id: mediaId,
      upload_id: uploadId,
      provider_asset_id: uid,
      upload_url: `https://upload.example/${id}`,
      upload_length: 100,
      reserved_duration_seconds: 60,
      status: "transferring",
      expires_at: "2026-09-09T00:00:00.000Z",
    });
  return { uid, assetId, mediaId, jobId, uploadId };
}
const readyVideo = (uid, assetId = `asset_${parseInt(uid, 16)}`) => ({
  uid,
  creator: "tngo-org_tngo",
  meta: { tngoAssetId: assetId, tngoAttempt: 1, name: `tngo:${assetId}` },
  requireSignedURLs: true,
  allowedOrigins: ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"],
  readyToStream: true,
  status: { state: "ready", pctComplete: 100 },
});
async function recovery(overrides = {}) {
  return load("lib/server/media-recovery.ts", {
    ...provider,
    ...state,
    getStreamVideo: async (uid) => readyVideo(uid),
    getDirectStreamUploadProgress: async () => ({ offset: 100, length: 100 }),
    ...overrides,
  });
}

test("missed webhooks recover real migrated R2 and direct uploads without publication", async () => {
  const db = await database();
  seed(db);
  seed(db, 2, true);
  const { recoverMediaJobs, mediaRecoveryHealth } = await recovery();
  assert.equal((await mediaRecoveryHealth(db, NOW)).recovery.heartbeat, "never_run");
  assert.deepEqual(await recoverMediaJobs(db, "recovery@test", () => NOW), {
    checked: 2,
    ready: 2,
    processing: 0,
    deferred: 0,
    attention: 0,
    busy: false,
  });
  assert.equal(
    db.raw.prepare("SELECT COUNT(*) AS n FROM media_processing_jobs WHERE status='ready'").get().n,
    2,
  );
  assert.equal(
    db.raw
      .prepare(
        "SELECT COUNT(*) AS n FROM official_channel_media WHERE inclusion_status='included_private' AND release_status='draft_only' AND automatic_publish=0 AND automatic_syndication=0",
      )
      .get().n,
    2,
  );
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 0);
  assert.equal((await mediaRecoveryHealth(db, NOW)).recovery.heartbeat, "recent");
  assert.equal((await mediaRecoveryHealth(db, NOW + 16 * 60_000)).recovery.heartbeat, "stale");
});

test("incomplete direct transfers stay incomplete, back off, and stop for review", async () => {
  const db = await database();
  seed(db, 1, true);
  let providerReads = 0;
  const { recoverMediaJobs } = await recovery({
    getDirectStreamUploadProgress: async () => ({ offset: 40, length: 100 }),
    getStreamVideo: async () => {
      providerReads++;
    },
  });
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
  const db = await database();
  seed(db);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const { recoverMediaJobs } = await recovery({
    getStreamVideo: async (uid) => {
      entered();
      await gate;
      return readyVideo(uid);
    },
  });
  const first = recoverMediaJobs(db, "recovery@test", () => NOW);
  await started;
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).busy, true);
  release();
  await first;
  db.raw
    .prepare("UPDATE media_recovery_runs SET lease_token='dead-worker', lease_until=?")
    .run(OLD);
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).busy, false);
});

test("late provider response cannot mark a replacement attempt ready", async () => {
  const db = await database();
  const job = seed(db);
  const { recoverMediaJobs } = await recovery({
    getStreamVideo: async (uid) => {
      db.raw.prepare("UPDATE media_processing_jobs SET attempts=2").run();
      db.raw.prepare("UPDATE media_assets SET provider_asset_id=?").run("f".repeat(32));
      return readyVideo(uid);
    },
  });
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).deferred, 1);
  assert.equal(
    db.raw.prepare("SELECT status FROM media_processing_jobs WHERE id=?").get(job.jobId).status,
    "processing",
  );
  assert.equal(
    db.raw.prepare("SELECT COUNT(*) AS n FROM official_channel_media_playback").get().n,
    0,
  );
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n, 0);
});

test("identity and playback policy mismatches stop safely and redact provider exceptions", async () => {
  for (const variant of ["identity", "policy", "exception", "provider_error"]) {
    const db = await database();
    seed(db);
    const { recoverMediaJobs, mediaRecoveryHealth } = await recovery({
      getStreamVideo: async (uid) => {
        if (variant === "exception") throw new Error("secret=sensitive-signed-url");
        const video = readyVideo(uid);
        if (variant === "identity") video.creator = "other-tenant";
        if (variant === "policy") video.requireSignedURLs = false;
        if (variant === "provider_error")
          video.status = { state: "error", errorReasonCode: "bad-source" };
        return video;
      },
    });
    const result = await recoverMediaJobs(db, "recovery@test", () => NOW);
    assert.equal(result.ready, 0);
    assert.equal(result.attention, variant === "exception" ? 0 : 1);
    assert.doesNotMatch(
      JSON.stringify(await mediaRecoveryHealth(db, NOW)),
      /sensitive|signed-url|upload.example/,
    );
  }
});

test("batch size is bounded and next pass advances to remaining jobs", async () => {
  const db = await database();
  for (let n = 1; n <= 7; n++) seed(db, n);
  const { recoverMediaJobs } = await recovery();
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 5);
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 2);
});

test("aborted, unverified, unpublished-excluded and unsubmitted jobs are not checked", async () => {
  const db = await database();
  for (let n = 1; n <= 4; n++) seed(db, n);
  db.raw.exec(
    "UPDATE media_uploads SET status='aborted' WHERE id='upload_1'; UPDATE media_uploads SET archive_verification_status='pending' WHERE id='upload_2'; UPDATE official_channel_media SET inclusion_status='excluded' WHERE id='media_3'; UPDATE media_processing_jobs SET status='awaiting_provider' WHERE id='job_4'",
  );
  const { recoverMediaJobs } = await recovery({
    getStreamVideo: async () => {
      assert.fail("Provider must not be called");
    },
  });
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).checked, 0);
});

test("machine credential validation fails closed and runner never follows redirects or exposes payloads", async () => {
  const { timingSafeEqual } = await import("node:crypto");
  const { validRecoveryAuthorization } = await load("lib/server/media-recovery-auth.ts", {
    timingSafeEqual,
  });
  const token = "a".repeat(64);
  assert.equal(validRecoveryAuthorization(new Request("https://tngo.tv"), token), false);
  const req = new Request("https://tngo.tv", { headers: { authorization: `Bearer ${token}` } });
  assert.equal(validRecoveryAuthorization(req, undefined), false);
  assert.equal(validRecoveryAuthorization(req, "b".repeat(64)), false);
  assert.equal(validRecoveryAuthorization(req, token), true);
  await assert.rejects(runMediaRecovery({ token: "short" }), /not configured/);
  const result = await runMediaRecovery({
    token,
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://tngo.tv/api/internal/media-recovery");
      assert.equal(init.redirect, "error");
      return Response.json({
        checked: 1,
        ready: 1,
        processing: 0,
        deferred: 0,
        attention: 0,
        private: "do-not-return",
      });
    },
  });
  assert.doesNotMatch(JSON.stringify(result), /do-not-return/);
});

test("withdrawal or cancellation during a provider read prevents all recovery writes", async () => {
  for (const mutation of [
    "UPDATE media_uploads SET status='aborting'",
    "UPDATE official_channel_media SET inclusion_status='excluded'",
  ]) {
    const db = await database();
    seed(db);
    const { recoverMediaJobs } = await recovery({
      getStreamVideo: async (uid) => {
        db.raw.exec(mutation);
        return readyVideo(uid);
      },
    });
    assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW)).ready, 0);
    assert.equal(db.raw.prepare("SELECT status FROM media_assets").get().status, "processing");
    assert.equal(
      db.raw.prepare("SELECT COUNT(*) AS n FROM official_channel_media_playback").get().n,
      0,
    );
  }
});

test("an interrupted pass leaves its heartbeat incomplete and releases its lease", async () => {
  const db = await database();
  seed(db);
  const { recoverMediaJobs, mediaRecoveryHealth } = await recovery();
  const original = db.prepare.bind(db);
  db.prepare = (sql) => {
    if (sql.includes("FROM media_processing_jobs job\n")) throw new Error("DB unavailable");
    return original(sql);
  };
  await assert.rejects(
    recoverMediaJobs(db, "recovery@test", () => NOW),
    /MEDIA_RECOVERY_PASS_FAILED/,
  );
  db.prepare = original;
  const health = await mediaRecoveryHealth(db, NOW);
  assert.equal(health.recovery.heartbeat, "never_run");
  assert.equal(health.recovery.running, 0);
});

test("machine and owner routes deny unauthorized work before touching jobs", async () => {
  const { timingSafeEqual } = await import("node:crypto");
  const auth = await load("lib/server/media-recovery-auth.ts", { timingSafeEqual });
  let runs = 0;
  const deps = {
    ...auth,
    env: { TNGO_MEDIA_RECOVERY_TOKEN: "a".repeat(64) },
    getD1: () => {
      runs++;
      return {};
    },
    recoverMediaJobs: async () => ({ checked: 0 }),
    recoverAcademyMedia: async () => ({ checked: 0 }),
    mediaRecoveryHealth: async () => ({}),
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    requireStudioOwner: async (req, options) => {
      if (req.headers.get("x-test-owner") !== "yes")
        return { response: new Response(null, { status: 403 }) };
      if (options?.sameOrigin && req.headers.get("origin") !== "https://tngo.tv")
        return { response: new Response(null, { status: 403 }) };
      return { response: null, actor: "owner@test" };
    },
  };
  const machine = await load("app/api/internal/media-recovery/route.ts", deps);
  const owner = await load("app/api/studio/media-recovery/route.ts", deps);
  const req = new Request("https://tngo.tv/api/internal/media-recovery", { method: "POST" });
  assert.equal((await machine.POST(req)).status, 401);
  assert.equal((await machine.GET(req)).status, 401);
  assert.equal((await owner.POST(req)).status, 403);
  assert.equal((await owner.GET(req)).status, 403);
  assert.equal(
    (
      await owner.POST(
        new Request(req, {
          headers: { "x-test-owner": "yes", origin: "https://attacker.example" },
        }),
      )
    ).status,
    403,
  );
  assert.equal(runs, 0);
  assert.equal(
    (
      await machine.POST(
        new Request(req, { headers: { authorization: `Bearer ${"a".repeat(64)}` } }),
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await owner.POST(
        new Request(req, { headers: { "x-test-owner": "yes", origin: "https://tngo.tv" } }),
      )
    ).status,
    200,
  );
  assert.equal(runs, 2);
});

// SO2 executes the manual reconciliation route with the same migrated SQL/state
// implementation as recovery. Identity and provider transport remain fixtures.
async function manualReconcile(db, overrides = {}) {
  const route = await load("app/api/studio/media-processing/[jobId]/reconcile/route.ts", {
    ...provider,
    ...state,
    getD1: () => db,
    assertStreamProviderConfigured: () => {},
    getStreamVideo: async (uid) => readyVideo(uid),
    secureStreamVideo: async (video) => video,
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    requestId: () => "manual-fixture-request",
    requireStudioOwner: async (request, options) => {
      assert.equal(options?.sameOrigin, true);
      if (request.headers.get("x-test-role") !== "owner")
        return { response: new Response(null, { status: 403 }) };
      if (request.headers.get("origin") !== "https://tngo.tv")
        return { response: new Response(null, { status: 403 }) };
      return { organizationId: "org_tngo", actor: "owner@test" };
    },
    ...overrides,
  });
  return (jobId = "job_1", headers = {}) =>
    route.POST(
      new Request("https://tngo.tv/api/studio/media-processing/job_1/reconcile", {
        method: "POST",
        headers: { "x-test-role": "owner", origin: "https://tngo.tv", ...headers },
      }),
      { params: Promise.resolve({ jobId }) },
    );
}
function privateMaster(db) {
  const media = db.raw
    .prepare(
      "SELECT inclusion_status,release_status,automatic_publish,automatic_syndication FROM official_channel_media WHERE id='media_1'",
    )
    .get();
  assert.deepEqual(
    { ...media },
    {
      inclusion_status: "included_private",
      release_status: "draft_only",
      automatic_publish: 0,
      automatic_syndication: 0,
    },
  );
}

test("manual reconcile denies role/origin and ineligible jobs before provider reads", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  seed(db);
  let reads = 0;
  const reconcile = await manualReconcile(db, {
    getStreamVideo: async () => {
      reads++;
      assert.fail("Provider read denied");
    },
  });
  for (const headers of [
    { "x-test-role": "viewer" },
    { "x-test-role": "" },
    { origin: "https://attacker.example" },
  ]) {
    assert.equal((await reconcile("job_1", headers)).status, 403);
  }
  assert.equal((await reconcile("unknown")).status, 404);
  db.raw.exec("UPDATE media_uploads SET archive_verification_status='pending'");
  assert.equal((await reconcile()).status, 404);
  assert.equal(reads, 0);
  privateMaster(db);
});

test("manual reconcile provider failure is redacted and retry/replay stays private", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  seed(db);
  let fail = true;
  const reconcile = await manualReconcile(db, {
    getStreamVideo: async (uid) => {
      if (fail) throw new Error("secret-provider-fixture-token");
      return readyVideo(uid);
    },
  });
  const failed = await reconcile();
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /secret-provider-fixture-token/);
  assert.equal(
    db.raw.prepare("SELECT status FROM media_processing_jobs").get().status,
    "processing",
  );
  fail = false;
  for (let i = 0; i < 2; i++) {
    const response = await reconcile();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).job.status, "ready");
  }
  assert.equal(
    db.raw
      .prepare("SELECT COUNT(*) n FROM audit_events WHERE action='media.stream.reconciled'")
      .get().n,
    1,
  );
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM official_channel_media_playback").get().n, 1);
  privateMaster(db);
});

test("manual reconcile rejects provider identity and playback policy mismatches", async (t) => {
  for (const variant of ["creator", "asset", "attempt", "policy"]) {
    const db = await database();
    t.after(() => db.raw.close());
    seed(db);
    const reconcile = await manualReconcile(db, {
      getStreamVideo: async (uid) => {
        const video = readyVideo(uid);
        if (variant === "creator") video.creator = "other-tenant";
        if (variant === "asset") video.meta.tngoAssetId = "other-asset";
        if (variant === "attempt") video.meta.tngoAttempt = 2;
        if (variant === "policy") video.requireSignedURLs = false;
        return video;
      },
    });
    assert.equal((await reconcile()).status, 409, variant);
    assert.equal(
      db.raw.prepare("SELECT status FROM media_processing_jobs").get().status,
      "processing",
    );
    assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 0);
    privateMaster(db);
  }
});

test("manual reconcile cannot apply late results after replacement or withdrawal", async (t) => {
  for (const mutation of [
    "UPDATE media_processing_jobs SET attempts=2",
    "UPDATE media_processing_jobs SET attempts=2; UPDATE media_assets SET provider_asset_id='ffffffffffffffffffffffffffffffff'",
    "UPDATE media_uploads SET status='aborting'",
    "UPDATE official_channel_media SET inclusion_status='excluded'",
  ]) {
    const db = await database();
    t.after(() => db.raw.close());
    seed(db);
    const reconcile = await manualReconcile(db, {
      getStreamVideo: async (uid) => {
        db.raw.exec(mutation);
        return readyVideo(uid);
      },
    });
    assert.equal((await reconcile()).status, 409, mutation);
    assert.equal(
      db.raw.prepare("SELECT status FROM media_processing_jobs").get().status,
      "processing",
    );
    assert.equal(db.raw.prepare("SELECT status FROM media_assets").get().status, "processing");
    assert.equal(
      db.raw.prepare("SELECT COUNT(*) n FROM official_channel_media_playback").get().n,
      0,
    );
    assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 0);
  }
});

test("manual reconcile records provider errors without allowing delayed processing to clear them", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  seed(db);
  let status = { state: "error", errorReasonCode: "bad-source" };
  const reconcile = await manualReconcile(db, {
    getStreamVideo: async (uid) => ({ ...readyVideo(uid), readyToStream: false, status }),
  });
  assert.equal((await (await reconcile()).json()).job.status, "provider_error");
  status = { state: "inprogress" };
  assert.equal((await (await reconcile()).json()).job.status, "provider_error");
  privateMaster(db);
});

// Execute owner retry against migrated SQL with provider transports replaced by
// local fixtures. The Stream state adapter and its persistence remain real.
async function manualSubmit(db, overrides = {}) {
  const route = await load("app/api/studio/media-processing/[jobId]/submit/route.ts", {
    ...provider,
    ...state,
    getD1: () => db,
    ...(await load("lib/server/r2-multipart.ts", {})),
    getMediaBucket: () => ({
      head: async (key) => {
        const id = key.split("/").at(-1);
        return {
          size: 100,
          etag: "archive-etag-" + id,
          customMetadata: { organization: "org_tngo", asset: "asset_" + id },
        };
      },
    }),
    assertStreamProviderConfigured: () => {},
    getStreamVideo: async (uid) => readyVideo(uid),
    secureStreamVideo: async (video) => video,
    createStreamSourceSignature: async () => "local-fixture-signature",
    findExistingStreamVideo: async () => {
      throw new Error("UNEXPECTED_ALLOCATION_LOOKUP");
    },
    copyAssetToStream: async () => {
      throw new Error("UNEXPECTED_REPLACEMENT_COPY");
    },
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
    requestId: () => "retry-fixture-request",
    requireStudioOwner: async (request, options) => {
      assert.equal(options?.sameOrigin, true);
      if (
        request.headers.get("x-test-role") !== "owner" ||
        request.headers.get("origin") !== "https://tngo.tv"
      ) {
        return { response: new Response(null, { status: 403 }) };
      }
      return { organizationId: "org_tngo", actor: "owner@test" };
    },
    ...overrides,
  });
  return (jobId = "job_1", headers = {}) =>
    route.POST(
      new Request("https://tngo.tv/api/studio/media-processing/job_1/submit", {
        method: "POST",
        headers: { "x-test-role": "owner", origin: "https://tngo.tv", ...headers },
      }),
      { params: Promise.resolve({ jobId }) },
    );
}
function retryMaster(db, status = "provider_error") {
  const job = seed(db);
  db.raw
    .prepare("UPDATE media_processing_jobs SET status=?,last_error_code='ORIGINAL_FAILURE'")
    .run(status);
  db.raw.exec(
    "UPDATE media_assets SET status='processing_failed'; UPDATE media_uploads SET rights_confirmed=1,music_rights_status='none'",
  );
  return job;
}
function retrySnapshot(db) {
  return [
    "media_processing_jobs",
    "media_assets",
    "media_uploads",
    "official_channel_media",
    "official_channel_media_playback",
    "media_asset_video_metadata",
    "audit_events",
  ].map((table) => db.raw.prepare(`SELECT * FROM ${table}`).all());
}
function attemptVideo(uid, attempt = 1, status = "ready") {
  return {
    ...readyVideo(uid, "asset_1"),
    meta: {
      tngoAssetId: "asset_1",
      tngoAttempt: attempt,
      name: attempt === 1 ? "tngo:asset_1" : `tngo:asset_1:attempt:${attempt}`,
    },
    readyToStream: status === "ready",
    input: { width: 1920, height: 1080 },
    duration: 12.345,
    status:
      status === "error"
        ? { state: "error", errorReasonCode: "SOURCE_FAILURE" }
        : { state: status, pctComplete: status === "ready" ? 100 : 30 },
  };
}

test("known-attempt read or security failures preserve the complete retry receipt without allocating", async (t) => {
  for (const status of ["provider_error", "failed", "awaiting_provider"])
    for (const stage of ["read", "secure"]) {
      const db = await database();
      t.after(() => db.raw.close());
      retryMaster(db, status);
      const before = retrySnapshot(db);
      let copies = 0,
        lookups = 0;
      const submit = await manualSubmit(db, {
        getStreamVideo: async (uid) => {
          if (stage === "read") throw new Error("private-provider-token-and-source-url");
          return attemptVideo(uid, 1, "error");
        },
        secureStreamVideo: async () => {
          throw new Error("private-provider-token-and-source-url");
        },
        findExistingStreamVideo: async () => {
          lookups++;
          return null;
        },
        copyAssetToStream: async () => {
          copies++;
          throw new Error("Unexpected copy");
        },
      });
      const response = await submit();
      assert.equal(response.status, 503, `${status}/${stage}`);
      const body = await response.text();
      assert.match(body, /STREAM_PROVIDER_RECONCILE_FAILED/);
      assert.doesNotMatch(body, /private-provider-token|source-url/);
      assert.deepEqual(
        retrySnapshot(db),
        before,
        "failed verification must not change attempt, asset, media, playback or audit",
      );
      assert.equal(copies, 0);
      assert.equal(lookups, 0);
    }
});

test("a later successful known-attempt read reconciles and replays without another encode", async (t) => {
  for (const status of ["provider_error", "awaiting_provider"]) {
    const db = await database();
    t.after(() => db.raw.close());
    retryMaster(db, status);
    let fail = true;
    const submit = await manualSubmit(db, {
      getStreamVideo: async (uid) => {
        if (fail) throw new Error("temporary read failure");
        return attemptVideo(uid);
      },
    });
    assert.equal((await submit()).status, 503);
    fail = false;
    for (let i = 0; i < 2; i++) {
      const response = await submit();
      assert.equal(response.status, 200, await response.clone().text());
      const result = await response.json();
      assert.equal(result.job.status, "ready");
      assert.equal(result.replayed, true);
    }
    assert.deepEqual(
      { ...db.raw.prepare("SELECT status,attempts FROM media_processing_jobs").get() },
      { status: "ready", attempts: 1 },
    );
    assert.equal(
      db.raw.prepare("SELECT status,stream_access_policy FROM media_assets").get()
        .stream_access_policy,
      "signed_required",
    );
    assert.equal(
      db.raw
        .prepare("SELECT COUNT(*) n FROM audit_events WHERE action='media.stream.reconciled'")
        .get().n,
      1,
    );
    privateMaster(db);
  }
});

test("owner retry rejects wrong UID, asset, attempt, creator and name before securing or allocating", async (t) => {
  for (const variant of ["uid", "asset", "attempt", "creator", "name"]) {
    const db = await database();
    t.after(() => db.raw.close());
    retryMaster(db);
    const before = retrySnapshot(db);
    let secured = 0;
    const submit = await manualSubmit(db, {
      getStreamVideo: async (uid) => {
        const video = attemptVideo(uid, 1, "error");
        if (variant === "uid") video.uid = "f".repeat(32);
        if (variant === "asset") video.meta.tngoAssetId = "another_asset";
        if (variant === "attempt") video.meta.tngoAttempt = 2;
        if (variant === "creator") video.creator = "another_tenant";
        if (variant === "name") video.meta.name = "tngo:asset_1:attempt:2";
        return video;
      },
      secureStreamVideo: async (video) => {
        secured++;
        return video;
      },
    });
    const response = await submit();
    assert.equal(response.status, 409, variant);
    assert.equal((await response.json()).code, "STREAM_PROVIDER_IDENTITY_MISMATCH");
    assert.equal(secured, 0);
    assert.deepEqual(retrySnapshot(db), before);
  }
});

test("confirmed provider failure allocates one next attempt and later verifies signed private playback", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  const original = retryMaster(db);
  const replacementUid = "b".repeat(32);
  let copies = 0;
  const submit = await manualSubmit(db, {
    getStreamVideo: async (uid) =>
      uid === original.uid ? attemptVideo(uid, 1, "error") : attemptVideo(uid, 2),
    findExistingStreamVideo: async (assetId, attempt) => {
      assert.equal(assetId, original.assetId);
      assert.equal(attempt, 2);
      return null;
    },
    copyAssetToStream: async (assetId, source, attempt) => {
      copies++;
      assert.equal(assetId, original.assetId);
      assert.equal(attempt, 2);
      assert.equal(new URL(source).pathname, `/api/internal/stream-source/${assetId}`);
      return attemptVideo(replacementUid, 2, "inprogress");
    },
  });
  let response = await submit();
  assert.equal(response.status, 202, await response.clone().text());
  assert.equal((await response.json()).job.status, "processing");
  assert.equal(db.raw.prepare("SELECT attempts FROM media_processing_jobs").get().attempts, 2);
  response = await submit();
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).job.status, "ready");
  assert.equal(copies, 1);
  assert.equal(
    db.raw.prepare("SELECT provider_asset_id FROM media_assets").get().provider_asset_id,
    replacementUid,
  );
  assert.equal(
    db.raw.prepare("SELECT playback_status FROM official_channel_media_playback").get()
      .playback_status,
    "stream_ready",
  );
  assert.deepEqual(
    {
      ...db.raw
        .prepare(
          "SELECT provider_asset_id,width,height,duration_ms FROM media_asset_video_metadata",
        )
        .get(),
    },
    { provider_asset_id: replacementUid, width: 1920, height: 1080, duration_ms: 12345 },
  );
  assert.equal(
    db.raw
      .prepare("SELECT COUNT(*) n FROM audit_events WHERE action='media.stream.submitted'")
      .get().n,
    1,
  );
  privateMaster(db);
});

test("concurrent retries claim only one new encode after verifying the same failed attempt", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  retryMaster(db);
  let release;
  const bothRead = new Promise((resolve) => {
    release = resolve;
  });
  let reads = 0,
    copies = 0;
  const submit = await manualSubmit(db, {
    getStreamVideo: async (uid) => {
      if (++reads === 2) release();
      await bothRead;
      return attemptVideo(uid, 1, "error");
    },
    findExistingStreamVideo: async () => null,
    copyAssetToStream: async () => {
      copies++;
      return attemptVideo("b".repeat(32), 2, "inprogress");
    },
  });
  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [202, 409]);
  assert.equal(copies, 1);
  assert.equal(db.raw.prepare("SELECT attempts FROM media_processing_jobs").get().attempts, 2);
  privateMaster(db);
});

test("retry claim rechecks changed attempts, source identity, rights and withdrawal after provider reads", async (t) => {
  for (const mutation of [
    "UPDATE media_processing_jobs SET attempts=2",
    "UPDATE media_assets SET provider_asset_id='ffffffffffffffffffffffffffffffff'",
    "UPDATE media_uploads SET rights_confirmed=0",
    "UPDATE media_uploads SET archive_verification_status='pending'",
    "UPDATE media_uploads SET status='aborting'",
    "UPDATE official_channel_media SET inclusion_status='excluded'",
  ]) {
    const db = await database();
    t.after(() => db.raw.close());
    retryMaster(db);
    let copies = 0;
    const submit = await manualSubmit(db, {
      getStreamVideo: async (uid) => {
        db.raw.exec(mutation);
        return attemptVideo(uid, 1, "error");
      },
      findExistingStreamVideo: async () => null,
      copyAssetToStream: async () => {
        copies++;
        return attemptVideo("b".repeat(32), 2, "inprogress");
      },
    });
    assert.equal((await submit()).status, 409, mutation);
    assert.equal(copies, 0);
    assert.equal(
      db.raw.prepare("SELECT status FROM media_processing_jobs").get().status,
      "provider_error",
    );
    assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 0);
  }
});

test("older retry failure cleanup cannot overwrite a newer processing lease", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  retryMaster(db);
  const newerTime = "2099-01-01T00:00:00Z";
  const submit = await manualSubmit(db, {
    getStreamVideo: async (uid) => attemptVideo(uid, 1, "error"),
    findExistingStreamVideo: async () => null,
    copyAssetToStream: async () => {
      db.raw
        .prepare("UPDATE media_processing_jobs SET attempts=3,status='submitting',updated_at=?")
        .run(newerTime);
      throw new Error("private-provider-secret");
    },
  });
  const response = await submit();
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private-provider-secret/);
  assert.deepEqual(
    { ...db.raw.prepare("SELECT attempts,status,updated_at FROM media_processing_jobs").get() },
    { attempts: 3, status: "submitting", updated_at: newerTime },
  );
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 0);
  privateMaster(db);
});

test("retry denies non-owner, cross-origin and rights-blocked requests before provider transport", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  retryMaster(db);
  let reads = 0;
  const submit = await manualSubmit(db, {
    getStreamVideo: async () => {
      reads++;
      throw new Error("Provider must not be called");
    },
  });
  for (const headers of [
    { "x-test-role": "editor" },
    { "x-test-role": "" },
    { origin: "https://attacker.example" },
  ])
    assert.equal((await submit("job_1", headers)).status, 403);
  db.raw.exec("UPDATE media_uploads SET rights_confirmed=0");
  assert.equal((await submit()).status, 409);
  assert.equal(reads, 0);
  privateMaster(db);
});

test("accepted copy with lost confirmation is discovered exactly without another allocation", async (t) => {
  for (const firstAttempt of [true, false]) {
    const db = await database();
    t.after(() => db.raw.close());
    const original = retryMaster(db);
    if (firstAttempt)
      db.raw.exec(
        "UPDATE media_assets SET provider_asset_id=NULL; UPDATE media_processing_jobs SET status='awaiting_provider',attempts=0",
      );
    const attempt = firstAttempt ? 1 : 2;
    const uid = "c".repeat(32);
    let copies = 0,
      visible = false,
      failedConfirmation = false;
    const submit = await manualSubmit(db, {
      getStreamVideo: async (storedUid) => {
        assert.equal(storedUid, original.uid);
        return attemptVideo(storedUid, 1, "error");
      },
      findExistingStreamVideo: async (assetId, requestedAttempt) => {
        assert.equal(assetId, original.assetId);
        assert.equal(requestedAttempt, attempt);
        return visible ? attemptVideo(uid, attempt) : null;
      },
      copyAssetToStream: async (assetId, source, requestedAttempt) => {
        assert.equal(requestedAttempt, attempt);
        copies++;
        return attemptVideo(uid, attempt);
      },
      secureStreamVideo: async (video) => {
        if (video.uid === uid && !failedConfirmation) {
          failedConfirmation = true;
          throw new Error("secret-provider-url");
        }
        return video;
      },
    });
    let response = await submit();
    assert.equal(response.status, 503, await response.clone().text());
    assert.match(await response.text(), /could not be confirmed/);
    assert.equal(copies, 1);
    const failedReceipt = retrySnapshot(db);
    response = await submit();
    assert.equal(response.status, 503, await response.clone().text());
    assert.deepEqual(retrySnapshot(db), failedReceipt);
    assert.equal(copies, 1);
    if (firstAttempt) {
      // Rights corrections reopen an unconfirmed attempt without clearing it.
      for (const status of ["awaiting_provider", "awaiting_public_approval"]) {
        db.raw.prepare("UPDATE media_processing_jobs SET status=?").run(status);
        const reopenedReceipt = retrySnapshot(db);
        response = await submit();
        assert.equal(response.status, 503, await response.clone().text());
        assert.deepEqual(retrySnapshot(db), reopenedReceipt);
        assert.equal(copies, 1);
      }
    }
    visible = true;
    response = await submit();
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal((await response.json()).job.status, "ready");
    assert.equal(copies, 1);
    assert.deepEqual(
      { ...db.raw.prepare("SELECT attempts,status FROM media_processing_jobs").get() },
      { attempts: attempt, status: "ready" },
    );
    assert.equal(
      db.raw.prepare("SELECT provider_asset_id,stream_access_policy FROM media_assets").get()
        .provider_asset_id,
      uid,
    );
    assert.equal(
      db.raw.prepare("SELECT playback_status FROM official_channel_media_playback").get()
        .playback_status,
      "stream_ready",
    );
    assert.deepEqual(
      {
        ...db.raw
          .prepare(
            "SELECT provider_asset_id,width,height,duration_ms FROM media_asset_video_metadata",
          )
          .get(),
      },
      { provider_asset_id: uid, width: 1920, height: 1080, duration_ms: 12345 },
    );
    assert.equal(
      db.raw
        .prepare("SELECT COUNT(*) n FROM audit_events WHERE action='media.stream.reconciled'")
        .get().n,
      1,
    );
    privateMaster(db);
  }
});

test("late discovery and copy results cannot rebind changed claims or withdrawn sources", async (t) => {
  for (const phase of ["discovery", "copy"])
    for (const mutation of [
      "UPDATE media_processing_jobs SET attempts=3",
      "UPDATE media_processing_jobs SET updated_at='2099-01-01T00:00:00.000Z'",
      "UPDATE media_assets SET provider_asset_id='ffffffffffffffffffffffffffffffff'",
      "UPDATE media_assets SET status='upload_aborted'",
      "UPDATE media_uploads SET rights_confirmed=0",
      "UPDATE media_uploads SET music_rights_status='unconfirmed'",
      "UPDATE media_uploads SET archive_verification_status='pending'",
      "UPDATE media_uploads SET status='aborting'",
      "UPDATE official_channel_media SET inclusion_status='excluded'",
    ]) {
      const db = await database();
      t.after(() => db.raw.close());
      retryMaster(db);
      if (phase === "discovery") db.raw.exec("UPDATE media_assets SET provider_asset_id=NULL");
      let afterChange,
        copies = 0;
      const change = (video) => {
        db.raw.exec(mutation);
        afterChange = retrySnapshot(db);
        return video;
      };
      const submit = await manualSubmit(db, {
        getStreamVideo: async (uid) => attemptVideo(uid, 1, "error"),
        findExistingStreamVideo: async () =>
          phase === "discovery" ? change(attemptVideo("b".repeat(32), 1)) : null,
        copyAssetToStream: async () => {
          copies++;
          return change(attemptVideo("b".repeat(32), 2));
        },
      });
      const response = await submit();
      assert.equal(response.status, 409, `${phase}: ${mutation}: ${await response.clone().text()}`);
      assert.equal(copies, phase === "copy" ? 1 : 0);
      assert.deepEqual(retrySnapshot(db), afterChange, `${phase}: ${mutation}`);
    }
});

test("new-attempt playback and metadata writes share the atomic attachment guard", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  const original = retryMaster(db);
  db.raw.exec(`CREATE TRIGGER fail_retry_metadata BEFORE INSERT ON media_asset_video_metadata
    BEGIN SELECT RAISE(ABORT, 'fixture metadata failure'); END;`);
  const uid = "d".repeat(32);
  let copies = 0,
    visible = false;
  const submit = await manualSubmit(db, {
    getStreamVideo: async (oldUid) => attemptVideo(oldUid, 1, "error"),
    findExistingStreamVideo: async (assetId, attempt) => {
      assert.equal(attempt, 2);
      return visible ? attemptVideo(uid, 2) : null;
    },
    copyAssetToStream: async () => {
      copies++;
      visible = true;
      return attemptVideo(uid, 2);
    },
  });
  let response = await submit();
  assert.equal(response.status, 503, await response.clone().text());
  assert.equal(
    db.raw.prepare("SELECT provider_asset_id FROM media_assets").get().provider_asset_id,
    original.uid,
  );
  for (const table of [
    "official_channel_media_playback",
    "media_asset_video_metadata",
    "audit_events",
  ]) {
    assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0);
  }
  db.raw.exec("DROP TRIGGER fail_retry_metadata");
  response = await submit();
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(copies, 1);
  assert.equal(
    db.raw.prepare("SELECT playback_status FROM official_channel_media_playback").get()
      .playback_status,
    "stream_ready",
  );
  assert.equal(
    db.raw.prepare("SELECT provider_asset_id FROM media_asset_video_metadata").get()
      .provider_asset_id,
    uid,
  );
  privateMaster(db);
});

test("new legacy R2 encoding refuses missing, changed or foreign original objects before claim or provider creation", async (t) => {
  for (const variant of [
    "missing",
    "etag",
    "size",
    "tenant",
    "asset",
    "unavailable",
    "source_changed",
  ]) {
    const db = await database();
    t.after(() => db.raw.close());
    retryMaster(db);
    const before = retrySnapshot(db);
    let copies = 0;
    const submit = await manualSubmit(db, {
      getStreamVideo: async (uid) => attemptVideo(uid, 1, "error"),
      findExistingStreamVideo: async () => null,
      copyAssetToStream: async () => {
        copies++;
        throw Error("No new encode permitted");
      },
      getMediaBucket: () => ({
        head: async () => {
          if (variant === "missing") return null;
          if (variant === "unavailable") throw Error("storage temporarily unavailable");
          if (variant === "source_changed")
            db.raw.exec("UPDATE media_assets SET storage_key='replaced/source'");
          return {
            size: variant === "size" ? 101 : 100,
            etag: variant === "etag" ? "different" : "archive-etag-1",
            customMetadata: {
              organization: variant === "tenant" ? "org_other" : "org_tngo",
              asset: variant === "asset" ? "asset_other" : "asset_1",
            },
          };
        },
      }),
    });
    const response = await submit();
    assert.equal(response.status, variant === "unavailable" ? 503 : 409, variant);
    assert.equal(copies, 0);
    assert.equal(db.raw.prepare("SELECT attempts FROM media_processing_jobs").get().attempts, 1);
    if (variant !== "source_changed") assert.deepEqual(retrySnapshot(db), before);
  }
});
test("existing private encode reconciliation remains readable when original storage is temporarily unavailable", async (t) => {
  const db = await database();
  t.after(() => db.raw.close());
  retryMaster(db);
  let heads = 0;
  const submit = await manualSubmit(db, {
    getStreamVideo: async (uid) => attemptVideo(uid),
    getMediaBucket: () => ({
      head: async () => {
        heads++;
        throw Error("No storage read for reconciliation");
      },
    }),
  });
  assert.equal((await submit()).status, 200);
  assert.equal(heads, 0);
  assert.equal(db.raw.prepare("SELECT status FROM media_processing_jobs").get().status, "ready");
  privateMaster(db);
});
