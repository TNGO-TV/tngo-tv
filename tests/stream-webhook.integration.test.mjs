import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { insert, load } from "./helpers/studios-fixture.mjs";

const OLD = "2026-10-07T00:00:00.000Z";
const NEW = "2026-10-07T01:00:00.000Z";
const UID = "1".repeat(32),
  NEXT_UID = "2".repeat(32);
const ASSET = "asset_" + "a".repeat(24);
const tables = [
  "media_assets",
  "media_processing_jobs",
  "official_channel_media",
  "official_channel_media_playback",
  "media_uploads",
  "stream_direct_uploads",
  "media_asset_video_metadata",
  "audit_events",
];
const migrations = await Promise.all(
  (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((file) => /^\d.*\.sql$/.test(file))
    .sort()
    .map((file) => readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8")),
);
const provider = await load("lib/server/cloudflare-stream.ts", { env: {} });
const stream = await load("lib/server/stream-state.ts", provider);
const hashing = await load("lib/server/crypto.ts");

async function fixture({ direct = false, fast = false, attempt = 1 } = {}) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const sql of migrations) raw.exec(sql);
  insert(raw, "organizations", { id: "org_tngo", slug: "tngo", name: "TNGO", kind: "platform" });
  insert(raw, "channels", {
    id: "channel_fixture",
    organization_id: "org_tngo",
    slug: "fixture",
    name: "Fixture",
    channel_type: "manufacturer",
  });
  insert(raw, "media_assets", {
    id: ASSET,
    organization_id: "org_tngo",
    kind: direct ? "stream_source" : "video_master",
    status: fast ? "archive_validated" : "processing",
    archive_provider: direct ? "cloudflare_stream" : "r2_owned",
    video_provider: fast ? null : "cloudflare_stream",
    provider_asset_id: fast ? null : UID,
    stream_access_policy: fast ? "unverified" : "signed_required",
    updated_at: OLD,
  });
  insert(raw, "official_channel_media", {
    id: "media_fixture",
    organization_id: "org_tngo",
    channel_id: "channel_fixture",
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: "fixture_source",
    archive_asset_id: ASSET,
    inclusion_status: "included_private",
    release_status: "draft_only",
    automatic_publish: 0,
    automatic_syndication: 0,
    updated_at: OLD,
  });
  insert(raw, "media_uploads", {
    id: "upload_fixture",
    organization_id: "org_tngo",
    channel_id: "channel_fixture",
    asset_id: ASSET,
    target_media_id: "media_fixture",
    status: direct ? "uploading" : "archive_validated",
    rights_owner: "Fixture owner",
    rights_confirmed: 1,
    music_rights_status: "owned",
    public_release_confirmed: 0,
    provider_upload_id: direct ? `stream-tus:${UID}` : "r2_fixture",
    byte_size: 100,
    storage_key: "fixture/master",
    archive_verification_status: "verified",
    archive_verified_at: OLD,
    idempotency_key: "fixture",
    updated_at: OLD,
  });
  insert(raw, "media_processing_jobs", {
    id: "job_fixture",
    organization_id: "org_tngo",
    asset_id: ASSET,
    job_type: "adaptive_package",
    provider: "cloudflare_stream",
    status: fast ? "submitting" : "processing",
    attempts: attempt,
    updated_at: OLD,
    created_at: OLD,
  });
  if (direct)
    insert(raw, "stream_direct_uploads", {
      id: "direct_fixture",
      organization_id: "org_tngo",
      channel_id: "channel_fixture",
      asset_id: ASSET,
      media_id: "media_fixture",
      upload_id: "upload_fixture",
      provider_asset_id: UID,
      upload_url: "https://upload.invalid/fixture",
      upload_length: 100,
      reserved_duration_seconds: 60,
      status: "transferring",
      expires_at: "2026-10-08T00:00:00.000Z",
      updated_at: OLD,
    });
  const hooks = { afterRead: null, beforeBatch: null, afterBatch: null };
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    execute() {
      const statement = raw.prepare(this.sql);
      return /^\s*SELECT\b/i.test(this.sql)
        ? { success: true, results: statement.all(...this.args), meta: { changes: 0 } }
        : {
            success: true,
            results: [],
            meta: { changes: Number(statement.run(...this.args).changes) },
          };
    }
    async run() {
      return this.execute();
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      hooks.beforeBatch?.();
      raw.exec("BEGIN IMMEDIATE");
      let results;
      try {
        results = statements.map((statement) => statement.execute());
        raw.exec("COMMIT");
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
      hooks.afterBatch?.();
      return results;
    },
  };
  const route = await load("app/api/webhooks/cloudflare-stream/route.ts", {
    ...stream,
    ...provider,
    getD1: () => db,
    // Signature transport is injected; production policy, metadata and all SQL
    // are real. No credentials, signing service or provider network is used.
    verifyStreamWebhook: async () => true,
    sha256Hex: async (value) => {
      const change = hooks.afterRead;
      hooks.afterRead = null;
      change?.();
      return hashing.sha256Hex(value);
    },
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
  });
  const snapshot = () =>
    Object.fromEntries(
      tables.map((table) => [table, raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
    );
  const payload = (state = "ready", extra = {}) => ({
    uid: UID,
    creator: "tngo-org_tngo",
    modified: `${state}-fixture`,
    meta: {
      tngoAssetId: ASSET,
      tngoAttempt: attempt,
      name: attempt === 1 ? `tngo:${ASSET}` : `tngo:${ASSET}:attempt:${attempt}`,
    },
    readyToStream: state === "ready",
    requireSignedURLs: true,
    allowedOrigins: ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"],
    status: {
      state,
      pctComplete: state === "ready" ? 100 : 25,
      ...(state === "error" ? { errorReasonCode: "ERR_FIXTURE" } : {}),
    },
    input: { width: 1920, height: 1080 },
    duration: 12.5,
    ...extra,
  });
  return {
    raw,
    db,
    hooks,
    snapshot,
    payload,
    send: (body = payload()) =>
      route.POST(
        new Request("https://fixture.invalid/api/webhooks/cloudflare-stream", {
          method: "POST",
          headers: { "content-type": "application/json", "webhook-signature": "fixture" },
          body: JSON.stringify(body),
        }),
      ),
    receipt: () =>
      raw
        .prepare("SELECT * FROM provider_webhook_receipts WHERE provider='cloudflare_stream'")
        .get(),
    audit: () =>
      raw
        .prepare("SELECT * FROM audit_events WHERE action='media.stream.webhook' ORDER BY rowid")
        .all()
        .map((row) => ({ ...row, payload: JSON.parse(row.payload_json) })),
  };
}

for (const direct of [false, true])
  test(`valid ${direct ? "direct" : "R2"} webhook commits state, metadata, audit and receipt atomically and replays`, async (t) => {
    const f = await fixture({ direct });
    t.after(() => f.raw.close());
    const source = f.raw.prepare("SELECT * FROM official_channel_media").all();
    const response = await f.send();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, "ready");
    assert.equal(f.raw.prepare("SELECT status FROM media_assets").get().status, "ready");
    assert.equal(f.raw.prepare("SELECT status FROM media_processing_jobs").get().status, "ready");
    assert.equal(
      f.raw.prepare("SELECT playback_status FROM official_channel_media_playback").get()
        .playback_status,
      "stream_ready",
    );
    assert.deepEqual(
      {
        ...f.raw
          .prepare(
            "SELECT provider_asset_id,width,height,duration_ms FROM media_asset_video_metadata",
          )
          .get(),
      },
      { provider_asset_id: UID, width: 1920, height: 1080, duration_ms: 12500 },
    );
    assert.deepEqual(
      f.raw.prepare("SELECT * FROM official_channel_media").all(),
      source,
      "webhook cannot publish the film",
    );
    if (direct) {
      assert.equal(f.raw.prepare("SELECT status FROM stream_direct_uploads").get().status, "ready");
      assert.equal(f.raw.prepare("SELECT status FROM media_uploads").get().status, "complete");
    }
    assert.equal(f.receipt().status, "processed");
    assert.equal(f.audit().length, 1);
    assert.deepEqual(f.audit()[0].payload, {
      assetId: ASSET,
      mediaId: "media_fixture",
      provider: "cloudflare_stream",
      providerAssetId: UID,
      attempt: 1,
      status: "ready",
      ready: true,
      failed: false,
      errorCode: null,
      attemptedStatus: "ready",
    });
    const before = f.snapshot();
    assert.equal((await (await f.send()).json()).replayed, true);
    assert.deepEqual(f.snapshot(), before);
  });

test("fast R2 event attaches the exact submitting attempt before its copy response has stored a UID", async (t) => {
  const f = await fixture({ fast: true });
  t.after(() => f.raw.close());
  assert.equal((await f.send()).status, 200);
  assert.equal(
    f.raw.prepare("SELECT provider_asset_id FROM media_assets").get().provider_asset_id,
    UID,
  );
  assert.equal(f.audit()[0].payload.attempt, 1);
  assert.equal(f.receipt().status, "processed");
});

test("fast replacement event attaches to the exact current attempt while the failed prior UID is retained", async (t) => {
  const f = await fixture({ attempt: 2 });
  t.after(() => f.raw.close());
  f.raw
    .prepare("UPDATE media_assets SET provider_asset_id=?,status='processing_failed'")
    .run(NEXT_UID);
  f.raw.exec("UPDATE media_processing_jobs SET status='submitting'");
  assert.equal((await f.send()).status, 200);
  assert.equal(
    f.raw.prepare("SELECT provider_asset_id FROM media_assets").get().provider_asset_id,
    UID,
  );
  assert.equal(f.audit()[0].payload.attempt, 2);
});

const races = [
  [
    "new attempt retaining old UID",
    "UPDATE media_processing_jobs SET attempts=2,status='submitting',updated_at='new-claim'",
  ],
  ["same-attempt claim replacement", "UPDATE media_processing_jobs SET updated_at='new-claim'"],
  ["new attached UID", `UPDATE media_assets SET provider_asset_id='${NEXT_UID}'`],
  ["provider replacement", "UPDATE media_processing_jobs SET provider='replacement-provider'"],
  ["job kind replacement", "UPDATE media_processing_jobs SET job_type='replacement-kind'"],
  ["hosting rights revoked", "UPDATE media_uploads SET rights_confirmed=0,version=version+1"],
  [
    "music rights revoked",
    "UPDATE media_uploads SET music_rights_status='unconfirmed',version=version+1",
  ],
  ["same-value rights revision", "UPDATE media_uploads SET version=version+1"],
  ["archive proof withdrawn", "UPDATE media_uploads SET archive_verification_status='pending'"],
  [
    "source replaced",
    "UPDATE media_uploads SET storage_key='replacement/master',version=version+1",
  ],
  [
    "current attachment removed",
    "UPDATE official_channel_media SET archive_asset_id=NULL,release_version=release_version+1",
  ],
  [
    "channel access withdrawn",
    "UPDATE official_channel_media SET inclusion_status='excluded',release_version=release_version+1",
  ],
  [
    "public release revision withdrawn",
    "UPDATE official_channel_media SET release_version=release_version+1,public_approved_at=NULL",
  ],
  ["playback policy withdrawn", "UPDATE media_assets SET stream_access_policy='unsigned_allowed'"],
];
for (const [name, sql] of races)
  test(`event selected before ${name} cannot mutate state or append a success audit`, async (t) => {
    const f = await fixture();
    t.after(() => f.raw.close());
    let changed;
    f.hooks.afterRead = () => {
      f.raw.exec(sql);
      changed = f.snapshot();
    };
    const response = await f.send();
    assert.equal(response.status, 503, await response.clone().text());
    assert.deepEqual(f.snapshot(), changed);
    assert.equal(f.audit().length, 0);
    assert.equal(f.receipt().status, "received");
    assert.equal(f.receipt().processed_at, null);
  });

test("cancelled direct upload cannot be revived by an already-selected ready event", async (t) => {
  const f = await fixture({ direct: true });
  t.after(() => f.raw.close());
  let changed;
  f.hooks.afterRead = () => {
    f.raw.exec(
      "UPDATE stream_direct_uploads SET status='expired',failure_code='USER_CANCELLED',version=version+1; UPDATE media_uploads SET status='aborted',version=version+1; UPDATE media_assets SET status='upload_aborted'; UPDATE media_processing_jobs SET status='cancelled'; UPDATE official_channel_media SET inclusion_status='excluded'",
    );
    changed = f.snapshot();
  };
  assert.equal((await f.send()).status, 503);
  assert.deepEqual(f.snapshot(), changed);
  assert.equal(f.audit().length, 0);
  assert.equal((await f.send()).status, 202);
  assert.deepEqual(f.snapshot(), changed);
});

test("revoked rights before target selection ignore the event without a processing receipt", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  f.raw.exec("UPDATE media_uploads SET rights_confirmed=0");
  const before = f.snapshot();
  assert.equal((await f.send()).status, 202);
  assert.deepEqual(f.snapshot(), before);
  assert.equal(f.receipt(), undefined);
});

test("old attempt event arriving after the owner retry is ignored before receipt capture", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  f.raw.exec("UPDATE media_processing_jobs SET attempts=2,status='submitting'");
  const before = f.snapshot();
  assert.equal((await f.send()).status, 202);
  assert.deepEqual(f.snapshot(), before);
  assert.equal(f.receipt(), undefined);
});

test("rights revision conflict leaves received receipt safely retryable against the current valid revision", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  f.hooks.afterRead = () => f.raw.exec("UPDATE media_uploads SET version=version+1");
  assert.equal((await f.send()).status, 503);
  assert.equal(f.receipt().status, "received");
  assert.equal((await f.send()).status, 200);
  assert.equal(f.receipt().status, "processed");
  assert.equal(f.audit().length, 1);
});

for (const failure of ["audit", "receipt"])
  test(`${failure} write failure rolls back all state and metadata and preserves received retry`, async (t) => {
    const f = await fixture({ direct: true });
    t.after(() => f.raw.close());
    f.raw.exec(
      failure === "audit"
        ? "CREATE TRIGGER fail_fixture BEFORE INSERT ON audit_events WHEN NEW.action='media.stream.webhook' BEGIN SELECT RAISE(ABORT,'fixture failure'); END"
        : "CREATE TRIGGER fail_fixture BEFORE UPDATE ON provider_webhook_receipts WHEN NEW.status='processed' BEGIN SELECT RAISE(ABORT,'fixture failure'); END",
    );
    const before = f.snapshot();
    assert.equal((await f.send()).status, 503);
    assert.deepEqual(f.snapshot(), before);
    assert.equal(f.receipt().status, "received");
    assert.equal(f.audit().length, 0);
    f.raw.exec("DROP TRIGGER fail_fixture");
    assert.equal((await f.send()).status, 200);
    assert.equal(f.audit().length, 1);
  });

test("expired worker cannot write state or reset a newer receipt lease", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  const before = f.snapshot();
  f.hooks.beforeBatch = () =>
    f.raw
      .prepare("UPDATE provider_webhook_receipts SET processed_at=? WHERE status='processing'")
      .run(NEW);
  assert.equal((await f.send()).status, 503);
  assert.deepEqual(f.snapshot(), before);
  assert.equal(f.receipt().status, "processing");
  assert.equal(f.receipt().processed_at, NEW);
  f.hooks.beforeBatch = null;
  f.raw
    .prepare("UPDATE provider_webhook_receipts SET processed_at=?")
    .run(new Date(Date.now() - 6 * 60_000).toISOString());
  assert.equal((await f.send()).status, 200);
  assert.equal(f.receipt().status, "processed");
});

test("post-commit new attempt cannot leak into the old event's response or audit", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  f.hooks.afterBatch = () => {
    f.raw.exec("UPDATE media_processing_jobs SET attempts=2,status='submitting'");
    f.raw.prepare("UPDATE media_assets SET provider_asset_id=?,status='processing'").run(NEXT_UID);
  };
  const response = await f.send();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ready");
  assert.equal(f.audit()[0].payload.attempt, 1);
  assert.equal(f.audit()[0].payload.providerAssetId, UID);
  assert.equal(f.audit()[0].payload.status, "ready");
  assert.equal(f.raw.prepare("SELECT attempts FROM media_processing_jobs").get().attempts, 2);
  assert.equal(f.receipt().status, "processed");
});

test("direct error, late processing, ready and late error remain monotonic with truthful atomic audits", async (t) => {
  const f = await fixture({ direct: true });
  t.after(() => f.raw.close());
  for (const [incoming, expected, modified] of [
    ["error", "provider_error", "first-error"],
    ["inprogress", "provider_error", "late-processing"],
    ["ready", "ready", "ready"],
    ["error", "ready", "late-error"],
  ]) {
    const response = await f.send(f.payload(incoming, { modified }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, expected);
    assert.equal(f.audit().at(-1).payload.status, expected);
    assert.equal(f.audit().at(-1).payload.failed, expected === "provider_error");
  }
  assert.deepEqual(
    { ...f.raw.prepare("SELECT status,failure_code FROM stream_direct_uploads").get() },
    { status: "ready", failure_code: null },
  );
  assert.deepEqual(
    { ...f.raw.prepare("SELECT status,failure_code FROM media_uploads").get() },
    { status: "complete", failure_code: null },
  );
  assert.equal(
    f.raw.prepare("SELECT playback_status FROM official_channel_media_playback").get()
      .playback_status,
    "stream_ready",
  );
  assert.equal(
    f.raw
      .prepare("SELECT COUNT(*) AS n FROM provider_webhook_receipts WHERE status='processed'")
      .get().n,
    4,
  );
});

test("ready at 99 percent stays processing and unsigned events cannot publish trusted metadata", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  let response = await f.send(f.payload("ready", { status: { state: "ready", pctComplete: 99 } }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "processing");
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM media_asset_video_metadata").get().n, 0);
  const before = f.snapshot();
  response = await f.send(f.payload("ready", { requireSignedURLs: false }));
  assert.equal(response.status, 202);
  assert.deepEqual(f.snapshot(), before);
});

test("a failed current attempt keeps its failure on late processing and can still reconcile a later ready event", async (t) => {
  const f = await fixture();
  t.after(() => f.raw.close());
  assert.equal((await f.send(f.payload("error"))).status, 200);
  f.raw.exec("UPDATE media_processing_jobs SET status='failed'");
  const response = await f.send(f.payload("inprogress"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "failed");
  assert.equal(f.audit().at(-1).payload.failed, true);
  assert.equal(f.audit().at(-1).payload.errorCode, "ERR_FIXTURE");
  assert.equal(
    f.raw.prepare("SELECT playback_status FROM official_channel_media_playback").get()
      .playback_status,
    "stream_error",
  );
  assert.equal((await f.send()).status, 200);
  assert.equal(f.audit().at(-1).payload.status, "ready");
});
