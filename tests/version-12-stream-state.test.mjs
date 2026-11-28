import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

const streamStateSource = await read("../lib/server/stream-state.ts");
const submitSource = await read("../app/api/studio/media-processing/[jobId]/submit/route.ts");
const webhookSource = await read("../app/api/webhooks/cloudflare-stream/route.ts");

const runnableStreamState = streamStateSource.replace(
  `import {
  streamVideoPlaybackPolicyValid,
  streamVideoReady,
  type StreamVideo,
} from "./cloudflare-stream";`,
  `const streamVideoReady = (video) =>
    video.readyToStream === true &&
    video.status?.state === "ready" &&
    Number(video.status?.pctComplete ?? 0) >= 100;
const streamVideoPlaybackPolicyValid = (video) =>
  video.requireSignedURLs === true &&
  Array.isArray(video.allowedOrigins) &&
  ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"].every(origin => video.allowedOrigins.includes(origin));`,
);
assert.notEqual(
  runnableStreamState,
  streamStateSource,
  "the runtime harness must replace only the Worker import",
);

const compiledStreamState = transpileFixture(runnableStreamState, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
  fileName: "stream-state.ts",
}).outputText;
const { persistStreamVideoState } = await import(
  `data:text/javascript;base64,${Buffer.from(compiledStreamState).toString("base64")}`
);

class SqliteD1Statement {
  constructor(database, sql, parameters = []) {
    this.database = database;
    this.sql = sql;
    this.parameters = parameters;
  }

  bind(...parameters) {
    return new SqliteD1Statement(this.database, this.sql, parameters);
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.parameters);
    return { success: true, meta: { changes: Number(result.changes) } };
  }

  async first() {
    const row = this.database.prepare(this.sql).get(...this.parameters);
    return row ? { ...row } : null;
  }
}

class SqliteD1 {
  constructor(database) {
    this.database = database;
  }

  prepare(sql) {
    return new SqliteD1Statement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

function createStreamStateHarness({
  assetStatus = "processing",
  jobStatus = "submitting",
  providerAssetId = null,
  playbackStatus = null,
} = {}) {
  const database = new DatabaseSync(":memory:");
  database.exec(`
    CREATE TABLE media_assets (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      video_provider TEXT,
      provider_asset_id TEXT,
      stream_access_policy TEXT NOT NULL DEFAULT 'unverified',
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE media_processing_jobs (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      provider TEXT,
      status TEXT NOT NULL,
      last_error_code TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE official_channel_media_playback (
      media_id TEXT PRIMARY KEY,
      playback_status TEXT NOT NULL,
      preview_path TEXT,
      source_kind TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE stream_direct_uploads (
      upload_id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_asset_id TEXT NOT NULL,
      status TEXT NOT NULL,
      transferred_at TEXT,
      failure_code TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE media_uploads (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      status TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      uploaded_bytes INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      failure_code TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE audit_events (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const now = new Date(0).toISOString();
  database
    .prepare(
      `
      INSERT INTO media_assets
        (id, organization_id, video_provider, provider_asset_id, status, updated_at)
      VALUES ('asset_test', 'org_tngo', 'cloudflare_stream', ?, ?, ?)
    `,
    )
    .run(providerAssetId, assetStatus, now);
  database
    .prepare(
      `
      INSERT INTO media_processing_jobs
        (id, organization_id, asset_id, provider, status, last_error_code, updated_at)
      VALUES ('job_test', 'org_tngo', 'asset_test', 'cloudflare_stream', ?, NULL, ?)
    `,
    )
    .run(jobStatus, now);
  if (playbackStatus) {
    database
      .prepare(
        `
        INSERT INTO official_channel_media_playback
          (media_id, playback_status, preview_path, source_kind, version, created_at, updated_at)
        VALUES ('media_test', ?, NULL, 'cloudflare_stream', 1, ?, ?)
      `,
      )
      .run(playbackStatus, now, now);
  }

  const target = {
    jobId: "job_test",
    assetId: "asset_test",
    mediaId: "media_test",
    organizationId: "org_tngo",
    previousProviderAssetId: providerAssetId,
  };
  const d1 = new SqliteD1(database);
  const state = () => ({
    ...database
      .prepare(
        `
        SELECT ma.status AS assetStatus, ma.provider_asset_id AS providerAssetId,
               mpj.status AS jobStatus, mpj.last_error_code AS errorCode,
               playback.playback_status AS playbackStatus
        FROM media_assets ma
        JOIN media_processing_jobs mpj ON mpj.asset_id = ma.id
        LEFT JOIN official_channel_media_playback playback ON playback.media_id = 'media_test'
        WHERE ma.id = 'asset_test'
      `,
      )
      .get(),
  });
  return { database, d1, target, state };
}

function providerVideo(uid, state, pctComplete, extra = {}) {
  const {
    requireSignedURLs = true,
    allowedOrigins = ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"],
    ...statusExtra
  } = extra;
  return {
    uid,
    creator: "tngo-org_tngo",
    readyToStream: state === "ready",
    status: { state, pctComplete, ...statusExtra },
    meta: { name: "tngo:asset_test", tngoAssetId: "asset_test", tngoAttempt: 1 },
    requireSignedURLs,
    allowedOrigins,
  };
}

async function persist(harness, video, action = "media.stream.webhook") {
  return persistStreamVideoState(
    harness.d1,
    harness.target,
    video,
    "stream-test@tngo.tv",
    `request_${action}`,
    action,
  );
}

test("a fast Stream error cannot be regressed by a later stale processing event", async () => {
  const harness = createStreamStateHarness();
  const uid = "11111111111111111111111111111111";
  try {
    await persist(harness, providerVideo(uid, "error", 12, { errorReasonCode: "ERR_FAST" }));
    assert.deepEqual(harness.state(), {
      assetStatus: "processing_failed",
      providerAssetId: uid,
      jobStatus: "provider_error",
      errorCode: "ERR_FAST",
      playbackStatus: "stream_error",
    });

    const stale = await persist(harness, providerVideo(uid, "inprogress", 18));
    assert.equal(stale.jobStatus, "provider_error");
    assert.deepEqual(harness.state(), {
      assetStatus: "processing_failed",
      providerAssetId: uid,
      jobStatus: "provider_error",
      errorCode: "ERR_FAST",
      playbackStatus: "stream_error",
    });
  } finally {
    harness.database.close();
  }
});

test("ready below 100 stays processing and reconciliation at 100 becomes playable", async () => {
  const harness = createStreamStateHarness();
  const uid = "22222222222222222222222222222222";
  try {
    const premature = await persist(
      harness,
      providerVideo(uid, "ready", 99),
      "media.stream.submitted",
    );
    assert.equal(premature.ready, false);
    assert.deepEqual(harness.state(), {
      assetStatus: "processing",
      providerAssetId: uid,
      jobStatus: "processing",
      errorCode: null,
      playbackStatus: "stream_processing",
    });

    const complete = await persist(
      harness,
      providerVideo(uid, "ready", 100),
      "media.stream.reconciled",
    );
    assert.equal(complete.ready, true);
    assert.deepEqual(harness.state(), {
      assetStatus: "ready",
      providerAssetId: uid,
      jobStatus: "ready",
      errorCode: null,
      playbackStatus: "stream_ready",
    });
  } finally {
    harness.database.close();
  }
});

test("ready Stream bytes remain non-playable until the signed-origin policy is valid", async () => {
  const harness = createStreamStateHarness();
  const uid = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  try {
    const result = await persist(
      harness,
      providerVideo(uid, "ready", 100, { requireSignedURLs: false }),
      "media.stream.reconciled",
    );
    assert.equal(result.ready, false);
    assert.deepEqual(harness.state(), {
      assetStatus: "processing",
      providerAssetId: uid,
      jobStatus: "processing",
      errorCode: null,
      playbackStatus: "stream_processing",
    });
  } finally {
    harness.database.close();
  }
});

function webhookTargetsCurrentAttempt(current, event) {
  return (
    current.attempts === event.attempt &&
    (current.providerAssetId === event.uid ||
      (current.assetStatus !== "ready" && current.assetId === event.assetId))
  );
}

test("a webhook from an old Stream attempt is ignored after retry advances the lease", () => {
  assert.match(
    streamStateSource,
    /AND mpj\.attempts = \?[\s\S]*?ma\.provider_asset_id = \?[\s\S]*?ma\.status <> 'ready'/,
  );
  assert.match(
    webhookSource,
    /\.bind\(payload\.uid, payload\.uid, payload\.uid, metadataAttempt, payload\.uid, metadataAssetId\)/,
  );
  assert.match(webhookSource, /target\.assetId !== metadataAssetId/);

  const oldUid = "33333333333333333333333333333333";
  const current = {
    assetId: "asset_test",
    assetStatus: "processing",
    providerAssetId: oldUid,
    attempts: 2,
  };
  assert.equal(
    webhookTargetsCurrentAttempt(current, {
      uid: oldUid,
      assetId: "asset_test",
      attempt: 1,
    }),
    false,
  );
  assert.equal(
    webhookTargetsCurrentAttempt(current, {
      uid: oldUid,
      assetId: "asset_test",
      attempt: 2,
    }),
    true,
  );
});

function staleSubmissionPlan(jobStatus, attempts) {
  const reuseStaleAttempt = jobStatus === "submitting";
  return {
    submissionAttempt: reuseStaleAttempt ? Math.max(1, attempts) : attempts + 1,
    attemptsAfterClaim: reuseStaleAttempt ? attempts : attempts + 1,
  };
}

test("a stale submitting lease reuses its attempt number instead of creating a duplicate", () => {
  assert.match(submitSource, /const reuseStaleAttempt = job\.jobStatus === "submitting"/);
  assert.match(
    submitSource,
    /job\.jobStatus === "submitting"[\s\S]*?Math\.max\(1, Number\(job\.attempts\)\)/,
  );
  assert.match(submitSource, /attempts = CASE WHEN \? = 1 THEN attempts ELSE attempts \+ 1 END/);

  assert.deepEqual(staleSubmissionPlan("submitting", 3), {
    submissionAttempt: 3,
    attemptsAfterClaim: 3,
  });
  assert.deepEqual(staleSubmissionPlan("provider_error", 3), {
    submissionAttempt: 4,
    attemptsAfterClaim: 4,
  });
});

function claimReceipt(receipt, now) {
  if (receipt.status === "processed") return { outcome: "replayed", receipt };
  const stale =
    receipt.status === "processing" &&
    receipt.processedAt !== null &&
    now - receipt.processedAt > 5 * 60_000;
  const reset = stale ? { status: "received", processedAt: null } : receipt;
  if (reset.status !== "received") return { outcome: "in_progress", receipt: reset };
  return { outcome: "claimed", receipt: { status: "processing", processedAt: now } };
}

test("webhook receipt leases recover stale work and make failed application retryable", () => {
  assert.match(
    webhookSource,
    /status = 'processing'[\s\S]*?processed_at IS NOT NULL AND processed_at < \?/,
  );
  assert.match(
    webhookSource,
    /SET status = 'processing', processed_at = \?[\s\S]*?status = 'received'/,
  );
  assert.match(
    webhookSource,
    /SET status = 'received', processed_at = NULL[\s\S]*?status = 'processing'/,
  );
  assert.match(
    streamStateSource,
    /SET status = 'processed', processed_at = \?[\s\S]*?status = 'processing'/,
  );

  const now = 1_000_000;
  const first = claimReceipt({ status: "received", processedAt: null }, now);
  assert.equal(first.outcome, "claimed");
  assert.equal(claimReceipt(first.receipt, now + 1_000).outcome, "in_progress");

  const retryable = { status: "received", processedAt: null };
  assert.equal(claimReceipt(retryable, now + 2_000).outcome, "claimed");

  const stale = claimReceipt({ status: "processing", processedAt: now }, now + 5 * 60_000 + 1);
  assert.equal(stale.outcome, "claimed");
  assert.equal(
    claimReceipt({ status: "processed", processedAt: now }, now + 10_000).outcome,
    "replayed",
  );
});

function ambiguousCopyRecovery(job, foundExactAttempt) {
  const searchesPreviousAttempt =
    !job.providerAssetId &&
    job.attempts > 0 &&
    new Set(["submitting", "provider_error", "failed"]).has(job.status);
  if (searchesPreviousAttempt && foundExactAttempt) {
    return { action: "persist_existing", searchAttempt: job.attempts, copy: false };
  }
  const { submissionAttempt } = staleSubmissionPlan(job.status, job.attempts);
  return { action: "submit", searchAttempt: submissionAttempt, copy: true };
}

test("ambiguous copy recovery searches the exact attempt before issuing another copy", () => {
  const recoverySearch = submitSource.indexOf("const foundAttempt = await findExistingStreamVideo");
  const staleClaim = submitSource.indexOf("const claimedAt = new Date().toISOString()");
  const copy = submitSource.indexOf("copyAssetToStream(job.assetId");
  assert.ok(recoverySearch >= 0 && recoverySearch < staleClaim);
  assert.ok(staleClaim < copy);

  assert.deepEqual(
    ambiguousCopyRecovery({ status: "submitting", attempts: 2, providerAssetId: null }, true),
    { action: "persist_existing", searchAttempt: 2, copy: false },
  );
});

test("only ready current-provider dimensions become trusted metadata; fractional runtime rounds up", async () => {
  const harness = createStreamStateHarness();
  harness.database.exec(`CREATE TABLE media_asset_video_metadata (
    asset_id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, provider_asset_id TEXT NOT NULL,
    width INTEGER, height INTEGER, duration_ms INTEGER, verified_at TEXT NOT NULL
  )`);
  const uid = "11111111111111111111111111111111";
  const metadata = () => harness.database.prepare("SELECT * FROM media_asset_video_metadata").get();
  try {
    await persist(harness, {
      ...providerVideo(uid, "inprogress", 40),
      input: { width: 1080, height: 1920 },
      duration: 30,
    });
    assert.equal(metadata(), undefined);
    await persist(harness, {
      ...providerVideo(uid, "ready", 100),
      input: { width: 1080, height: 1920 },
      duration: 180.0001,
    });
    assert.equal(metadata().duration_ms, 180001);
    assert.equal(metadata().width, 1080);
    assert.equal(metadata().height, 1920);
    assert.equal(metadata().provider_asset_id, uid);
    for (const input of [
      undefined,
      { width: "1080", height: 1920 },
      { width: 0, height: 1920 },
      { width: 1080.5, height: 1920 },
    ]) {
      await persist(harness, { ...providerVideo(uid, "ready", 100), input, duration: 10 });
      assert.equal(metadata().duration_ms, 180001);
    }
    // An obsolete ready response cannot attach dimensions to a newer asset.
    const stale = {
      ...providerVideo("22222222222222222222222222222222", "ready", 100),
      input: { width: 720, height: 1280 },
      duration: 12,
    };
    await persist(harness, stale);
    assert.equal(metadata().provider_asset_id, uid);
    assert.equal(metadata().width, 1080);
  } finally {
    harness.database.close();
  }
});
