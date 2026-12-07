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
const muxApi = await load("lib/server/mux-api.ts", { env: {} });
const processing = await load("lib/server/mux-processing.ts", muxApi);

const muxId = (id) => `MuxAsset${String(id).padStart(12, "0")}`;
function seed(db, id = 1) {
  const providerAssetId = muxId(id),
    assetId = `asset_${id}`,
    mediaId = `media_${id}`,
    jobId = `job_${id}`;
  insert(db.raw, "media_assets", {
    id: assetId,
    organization_id: "org_tngo",
    kind: "video_master",
    status: "processing",
    archive_provider: "r2_owned",
    storage_key: `archive/${id}`,
    byte_size: 100,
    video_provider: "mux",
    provider_asset_id: providerAssetId,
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
    id: `upload_${id}`,
    organization_id: "org_tngo",
    channel_id: "channel_test",
    asset_id: assetId,
    target_media_id: mediaId,
    status: "archive_validated",
    provider_upload_id: `r2_${id}`,
    byte_size: 100,
    storage_key: `archive/${id}`,
    archive_verification_status: "verified",
    archive_verified_at: OLD,
    archive_etag: `archive-etag-${id}`,
    idempotency_key: `upload_${id}`,
  });
  insert(db.raw, "media_processing_jobs", {
    id: jobId,
    organization_id: "org_tngo",
    asset_id: assetId,
    job_type: "adaptive_package",
    provider: "mux",
    status: "processing",
    attempts: 1,
    updated_at: OLD,
    created_at: OLD,
  });
  return { providerAssetId, assetId, mediaId, jobId };
}
const assetIdFor = (providerAssetId) => `asset_${Number(providerAssetId.slice(8))}`;
const readyAsset = (providerAssetId, overrides = {}) => ({
  id: providerAssetId,
  status: "ready",
  passthrough: JSON.stringify({ tngoAssetId: assetIdFor(providerAssetId), attempt: 1 }),
  duration: 30,
  playback_ids: [{ id: `Play${providerAssetId}`, policy: "signed" }],
  tracks: [{ type: "video", max_width: 1920, max_height: 1080 }],
  ...overrides,
});
async function recovery() {
  return load("lib/server/media-recovery.ts", { ...muxApi, ...processing });
}
const fakeMux = (getAsset = async (id) => readyAsset(id)) => {
  const calls = [];
  return {
    calls,
    async getAsset(id) {
      calls.push(id);
      return getAsset(id);
    },
  };
};
const count = (db, table) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
function assertPrivate(db, mediaId = "media_1") {
  assert.deepEqual(
    {
      ...db.raw
        .prepare(
          "SELECT inclusion_status,release_status,automatic_publish,automatic_syndication FROM official_channel_media WHERE id=?",
        )
        .get(mediaId),
    },
    {
      inclusion_status: "included_private",
      release_status: "draft_only",
      automatic_publish: 0,
      automatic_syndication: 0,
    },
  );
}

test("a missed Mux webhook is recovered from Mux's own asset record without publishing", async () => {
  const db = await database();
  const { providerAssetId } = seed(db);
  const mux = fakeMux();
  const { recoverMediaJobs } = await recovery();
  const result = await recoverMediaJobs(db, "recovery@test", () => NOW, mux);
  assert.deepEqual(result, {
    checked: 1,
    ready: 1,
    processing: 0,
    deferred: 0,
    attention: 0,
    busy: false,
  });
  assert.deepEqual(mux.calls, [providerAssetId]);
  assert.equal(db.raw.prepare("SELECT status FROM media_processing_jobs").get().status, "ready");
  assert.equal(db.raw.prepare("SELECT status FROM media_assets").get().status, "ready");
  const playback = db.raw.prepare("SELECT * FROM media_asset_mux_playback").get();
  assert.equal(playback.mux_asset_id, providerAssetId);
  assert.equal(playback.playback_policy, "signed");
  assert.equal(playback.status, "ready");
  const metadata = db.raw.prepare("SELECT * FROM media_asset_video_metadata").get();
  assert.deepEqual([metadata.width, metadata.height, metadata.duration_ms], [1920, 1080, 30000]);
  assert.equal(
    db.raw.prepare("SELECT source_kind, playback_status FROM official_channel_media_playback").get()
      .playback_status,
    "stream_ready",
  );
  assertPrivate(db);
  assert.equal(
    db.raw.prepare("SELECT outcome FROM media_recovery_checks WHERE job_id='job_1'").get().outcome,
    "ready",
  );
});

test("a preparing asset stays processing and an errored asset needs the owner", async () => {
  const db = await database();
  seed(db, 1);
  seed(db, 2);
  const mux = fakeMux(async (id) =>
    id === muxId(1)
      ? readyAsset(id, { status: "preparing", playback_ids: [], tracks: [] })
      : readyAsset(id, { status: "errored", errors: { type: "invalid_input" } }),
  );
  const { recoverMediaJobs } = await recovery();
  const result = await recoverMediaJobs(db, "recovery@test", () => NOW, mux);
  assert.equal(result.processing, 1);
  assert.equal(result.attention, 1);
  const jobs = db.raw
    .prepare("SELECT id, status, last_error_code FROM media_processing_jobs ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
  assert.deepEqual(jobs, [
    { id: "job_1", status: "processing", last_error_code: null },
    { id: "job_2", status: "provider_error", last_error_code: "MUX_INVALID_INPUT" },
  ]);
  assert.equal(count(db, "media_asset_mux_playback"), 0);
});

test("a Mux asset bound to another asset or attempt, or with public playback, stops for review without writes", async () => {
  for (const [override, code] of [
    [
      { passthrough: JSON.stringify({ tngoAssetId: "asset_other", attempt: 1 }) },
      "RECOVERY_IDENTITY_MISMATCH",
    ],
    [
      { passthrough: JSON.stringify({ tngoAssetId: "asset_1", attempt: 2 }) },
      "RECOVERY_IDENTITY_MISMATCH",
    ],
    [{ id: "not a mux id" }, "RECOVERY_IDENTITY_MISMATCH"],
    [
      { playback_ids: [{ id: "PublicPlayback0001", policy: "public" }] },
      "RECOVERY_PLAYBACK_POLICY_INVALID",
    ],
  ]) {
    const db = await database();
    seed(db);
    const { recoverMediaJobs } = await recovery();
    const result = await recoverMediaJobs(
      db,
      "recovery@test",
      () => NOW,
      fakeMux(async (id) => readyAsset(id, override)),
    );
    assert.equal(result.attention, 1, JSON.stringify(override));
    const check = db.raw.prepare("SELECT outcome, error_code FROM media_recovery_checks").get();
    assert.deepEqual({ ...check }, { outcome: "attention", error_code: code });
    assert.equal(
      db.raw.prepare("SELECT status FROM media_processing_jobs").get().status,
      "processing",
    );
    assert.equal(count(db, "media_asset_mux_playback"), 0);
    assert.equal(count(db, "official_channel_media_playback"), 0);
  }
});

test("Mux read failures back off, are redacted, and stop for review after repeated failures", async () => {
  const db = await database();
  seed(db);
  const { recoverMediaJobs } = await recovery();
  const mux = fakeMux(async () => {
    throw new Error("private-mux-token-secret");
  });
  let now = NOW;
  for (let pass = 1; pass <= 6; pass++) {
    const result = await recoverMediaJobs(db, "recovery@test", () => now, mux);
    assert.equal(result.checked, 1);
    const check = db.raw.prepare("SELECT * FROM media_recovery_checks").get();
    assert.equal(check.consecutive_failures, pass);
    assert.equal(check.error_code, "RECOVERY_STATUS_UNAVAILABLE");
    assert.doesNotMatch(JSON.stringify(check), /private-mux-token-secret/);
    assert.equal(check.outcome, pass < 6 ? "deferred" : "attention");
    now = Date.parse(check.next_check_at);
  }
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => now + 1, mux)).checked, 0);
  assert.equal(mux.calls.length, 6);
});

test("a reading that lands after the job moved to a new attempt is refused", async () => {
  const db = await database();
  seed(db);
  const { recoverMediaJobs } = await recovery();
  const mux = fakeMux(async (id) => {
    db.raw.exec("UPDATE media_processing_jobs SET attempts=2");
    return readyAsset(id);
  });
  const result = await recoverMediaJobs(db, "recovery@test", () => NOW, mux);
  assert.equal(result.ready, 0);
  assert.equal(result.deferred, 1);
  assert.equal(db.raw.prepare("SELECT status FROM media_assets").get().status, "processing");
  assert.equal(count(db, "media_asset_mux_playback"), 0);
  assert.equal(count(db, "media_asset_video_metadata"), 0);
});

test("concurrent passes share one lease and a stale lease can be reclaimed", async () => {
  const db = await database();
  seed(db);
  const { recoverMediaJobs } = await recovery();
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const slow = fakeMux(async (id) => {
    await gate;
    return readyAsset(id);
  });
  const first = recoverMediaJobs(db, "recovery@test", () => NOW, slow);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW, fakeMux())).busy, true);
  release();
  assert.equal((await first).ready, 1);
  db.raw.exec(
    "UPDATE media_recovery_runs SET lease_token='stale', lease_until='2026-09-08T01:00:00.000Z'",
  );
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW, fakeMux())).busy, false);
});

test("a pass checks at most five jobs and the next pass advances to the rest", async () => {
  const db = await database();
  for (let id = 1; id <= 7; id++) seed(db, id);
  const { recoverMediaJobs, RECOVERY_INTERVAL_MS } = await recovery();
  const mux = fakeMux(async (id) =>
    readyAsset(id, { status: "preparing", playback_ids: [], tracks: [] }),
  );
  assert.equal((await recoverMediaJobs(db, "recovery@test", () => NOW, mux)).checked, 5);
  const second = await recoverMediaJobs(db, "recovery@test", () => NOW + 1000, mux);
  assert.equal(second.checked, 2);
  assert.equal(new Set(mux.calls).size, 7);
  assert.ok(RECOVERY_INTERVAL_MS > 0);
});

test("unsubmitted, unverified, Brand Studio, released and withdrawn jobs are never read", async () => {
  for (const mutation of [
    "UPDATE media_processing_jobs SET status='queued'",
    "UPDATE media_processing_jobs SET provider='r2_only'",
    "UPDATE media_uploads SET archive_verification_status='pending'",
    "UPDATE official_channel_media SET inclusion_status='excluded'",
    "UPDATE official_channel_media SET automatic_publish=1",
    "UPDATE media_processing_jobs SET updated_at='2026-09-08T01:59:00.000Z'",
    (raw) => {
      // Only the Brand Studio link matters here, so the original receipt is not modelled.
      raw.exec("PRAGMA foreign_keys=OFF");
      insert(raw, "studio_mux_uploads", {
        id: "mux_upload",
        organization_id: "org_tngo",
        channel_id: "channel_test",
        asset_id: "asset_1",
        media_id: "media_1",
        status: "processing",
        format: "film",
        upload_id: "upload_1",
      });
    },
  ]) {
    const db = await database();
    seed(db);
    if (typeof mutation === "function") mutation(db.raw);
    else db.raw.exec(mutation);
    const mux = fakeMux();
    const { recoverMediaJobs } = await recovery();
    assert.equal(
      (await recoverMediaJobs(db, "recovery@test", () => NOW, mux)).checked,
      0,
      String(mutation),
    );
    assert.deepEqual(mux.calls, [], String(mutation));
  }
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
    recoverMediaJobs(db, "recovery@test", () => NOW, fakeMux()),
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

async function reconcileRoute(db, getAsset = async (id) => readyAsset(id), configured = true) {
  const calls = [];
  const route = await load("app/api/studio/media-processing/[jobId]/reconcile/route.ts", {
    getD1: () => db,
    muxCredentials: () => (configured ? { tokenId: "id", tokenSecret: "secret" } : {}),
    describeMuxAsset: processing.describeMuxAsset,
    persistMuxProcessingState: processing.persistMuxProcessingState,
    muxProcessingApi: () => ({
      async getAsset(id) {
        calls.push(id);
        return getAsset(id);
      },
    }),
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
  });
  const call = (jobId = "job_1", headers = {}) =>
    route.POST(
      new Request(`https://tngo.tv/api/studio/media-processing/${jobId}/reconcile`, {
        method: "POST",
        headers: { "x-test-role": "owner", origin: "https://tngo.tv", ...headers },
      }),
      { params: Promise.resolve({ jobId }) },
    );
  return { call, calls };
}

test("owner reconcile refuses other roles, other origins and unsubmitted jobs before reading Mux", async () => {
  const db = await database();
  seed(db);
  const { call, calls } = await reconcileRoute(db);
  assert.equal((await call("job_1", { "x-test-role": "viewer" })).status, 403);
  assert.equal((await call("job_1", { origin: "https://attacker.example" })).status, 403);
  db.raw.exec("UPDATE media_processing_jobs SET status='queued'");
  assert.equal((await call()).status, 404);
  db.raw.exec("UPDATE media_processing_jobs SET status='processing'");
  db.raw.exec("UPDATE official_channel_media SET inclusion_status='excluded'");
  assert.equal((await call()).status, 404);
  assert.equal((await call("job_missing")).status, 404);
  assert.deepEqual(calls, []);
  const unconfigured = await reconcileRoute(db, undefined, false);
  assert.equal((await unconfigured.call()).status, 503);
  assert.deepEqual(unconfigured.calls, []);
});

test("owner reconcile records a ready Mux asset privately and is safe to repeat", async () => {
  const db = await database();
  seed(db);
  const { call, calls } = await reconcileRoute(db);
  for (let repeat = 0; repeat < 2; repeat++) {
    const response = await call();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {
      job: { id: "job_1", assetId: "asset_1", status: "ready" },
    });
  }
  assert.equal(calls.length, 2);
  assert.equal(count(db, "media_asset_mux_playback"), 1);
  assertPrivate(db);
  assert.equal(
    db.raw
      .prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='media.mux.reconciled'")
      .get().n,
    1,
  );
});

test("owner reconcile refuses mismatched identity and late readings, and redacts Mux failures", async () => {
  const db = await database();
  seed(db);
  let mode = "identity";
  const { call } = await reconcileRoute(db, async (id) => {
    if (mode === "identity")
      return readyAsset(id, {
        passthrough: JSON.stringify({ tngoAssetId: "asset_1", attempt: 9 }),
      });
    if (mode === "late") {
      db.raw.exec("UPDATE media_processing_jobs SET attempts=2");
      return readyAsset(id);
    }
    throw new Error("private-mux-token-secret");
  });
  let response = await call();
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "MUX_PROVIDER_IDENTITY_MISMATCH");
  mode = "late";
  response = await call();
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "MUX_STATE_CONFLICT");
  db.raw.exec("UPDATE media_processing_jobs SET attempts=1");
  mode = "failure";
  response = await call();
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private-mux-token-secret/);
  assert.equal(count(db, "media_asset_mux_playback"), 0);
  assert.equal(
    db.raw.prepare("SELECT status FROM media_processing_jobs").get().status,
    "processing",
  );
});
