import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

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

const intake = await load("lib/domain/drive-intake.ts", {});
const domain = {
  ...await load("lib/domain/founding-drive-transfer.ts", intake),
  FOUNDING_DRIVE_RUN_ID: "drive_transfer_fixture",
  FOUNDING_DRIVE_MANIFEST_SHA256: "a".repeat(64),
  FOUNDING_DRIVE_CANONICAL_COUNT: 1,
  FOUNDING_DRIVE_PENDING_COUNT: 2,
  FOUNDING_DRIVE_PENDING_BYTES: 200,
};
const google = await load("lib/server/google-drive-transfer.ts", {});
const mediaIntake = await load("lib/domain/media-intake.ts", {});
const manufacturers = { launchManufacturerById: id => ({id, name: "Fixture Brand"}) };
const cryptoHelpers = await load("lib/server/crypto.ts", {});
const { migrationErrorDetails, assertDriveMetadataMatches, driveSourceSnapshotSha256 } = await load(
  "lib/server/drive-migration.ts",
  { ...google, ...intake, ...mediaIntake, ...cryptoHelpers },
);
const { readBoundedJson } = await load("lib/server/brand-studio.ts", {});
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
async function harness(
  t,
  {
    runStatus = "running",
    connectionStatus = "connected",
    itemStatus = "waiting",
    preflightError,
    tokenCheck,
    configured = true,
    metadataRead,
    uploadCreate,
    rangeRead,
    partAccept,
    uploadComplete,
    archiveVerify,
    bucketHead,
    archiveAttach,
  } = {},
) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  const db = new D1(raw);
  let tail = Promise.resolve();
  const batch = db.batch.bind(db);
  db.batch = (statements) => {
    const work = tail.then(() => batch(statements));
    tail = work.catch(() => {});
    return work;
  };
  raw
    .prepare(
      "UPDATE drive_transfer_connections SET status=?, account_label='fixture-private-account',current_secret_ref='fixture-secret-handle'",
    )
    .run(connectionStatus);
  const channelId = raw
    .prepare("SELECT id FROM channels WHERE organization_id='org_tngo' AND slug='hardy-rifles'")
    .get().id;
  insert(raw, "official_channel_media", {
    id: "media_fixture",
    organization_id: "org_tngo",
    channel_id: channelId,
    source_provider: "google_drive",
    source_file_id: "fixture-private-source",
    source_path: "Fixture/Product/Film.mp4",
    title: "Fixture Film",
    media_kind: "video",
    mime_type: "video/mp4",
    byte_size: 100,
    inclusion_status: "included_private",
    release_status: "draft_only",
  });
  if (runStatus) {
    insert(raw, "drive_transfer_runs", {
      id: domain.FOUNDING_DRIVE_RUN_ID,
      organization_id: "org_tngo",
      manifest_sha256: domain.FOUNDING_DRIVE_MANIFEST_SHA256,
      status: runStatus,
      total_items: 1,
      total_bytes: 100,
      started_by: "owner@example.test",
    });
    insert(raw, "drive_transfer_items", {
      id: "item_fixture",
      run_id: domain.FOUNDING_DRIVE_RUN_ID,
      organization_id: "org_tngo",
      media_id: "media_fixture",
      channel_id: channelId,
      source_file_id: "fixture-private-source",
      source_path: "Fixture/Product/Film.mp4",
      source_filename: "Film.mp4",
      mime_type: "video/mp4",
      byte_size: 100,
      status: itemStatus,
      transferred_bytes: 25,
      attempt_count: 1,
    });
  }
  let preflights = 0;
  let providerCalls = 0;
  const forbidden = () => {
    providerCalls++;
    throw Error("Control tests must not invoke transfer/provider operations");
  };
  const deps = {
    ...domain,
    ...google,
    ...cryptoHelpers,
    ...manufacturers,
    ...mediaIntake,
    getD1: () => db,
    migrationErrorDetails,
    readBoundedJson,
    assertDriveMetadataMatches,
    driveSourceSnapshotSha256,
    mediaOrientation: intake.mediaOrientation,
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requestId: () => "fixture-request",
    requireStudioOwner: async (request, options) => {
      assert.equal(options.sameOrigin, true);
      if (
        request.headers.get("x-test-role") !== "owner" ||
        request.headers.get("origin") !== "https://tngo.tv"
      )
        return { response: new Response(null, { status: 403 }) };
      return { actor: "owner@example.test", organizationId: "org_tngo" };
    },
    googleDriveOauthConfigured: () => configured,
    driveTransferSecretConfigured: () => configured,
    foundingDrivePreflight: async () => {
      preflights++;
      if (preflightError) throw preflightError;
      return {
        pending: [
          {
            id: "media_fixture",
            channelId,
            mimeType: "video/mp4",
            channelSlug: "fixture",
            brandName: "Fixture Brand",
            title: "Fixture Film",
            byteSize: 100,
            sourceFileId: "fixture-private-source",
            sourcePath: "Fixture/Product/Film.mp4",
          },
        ],
      };
    },
    getMediaBucket: bucketHead ? () => ({ head: bucketHead }) : forbidden,
    currentGoogleDriveAccessToken: tokenCheck ?? forbidden,
    readGoogleDriveMetadata: metadataRead ?? forbidden,
    readGoogleDriveRange: rangeRead ?? forbidden,
    createMediaUpload: uploadCreate ?? forbidden,
    acceptMediaPart: partAccept ?? forbidden,
    completeMediaUpload: uploadComplete ?? forbidden,
    verifyMediaArchive: archiveVerify ?? forbidden,
    attachMediaArchive: archiveAttach ?? forbidden,
  };
  const route = await load("app/api/studio/drive-migration/route.ts", deps);
  t.after(() => assert.equal(providerCalls, 0));
  const headers = {
    "x-test-role": "owner",
    origin: "https://tngo.tv",
    "content-type": "application/json",
  };
  return {
    db,
    preflights: () => preflights,
    get: (extra = {}) =>
      route.GET(
        new Request("https://tngo.tv/api/studio/drive-migration", {
          headers: { ...headers, ...extra },
        }),
      ),
    post: (body, extra = {}) =>
      route.POST(
        new Request("https://tngo.tv/api/studio/drive-migration", {
          method: "POST",
          headers: { ...headers, ...extra },
          body: typeof body === "string" ? body : JSON.stringify(body),
        }),
      ),
    run: () => raw.prepare("SELECT * FROM drive_transfer_runs").get(),
    audits: () =>
      raw
        .prepare(
          "SELECT * FROM audit_events WHERE action IN ('drive_transfer.paused','drive_transfer.running','drive_transfer.retry_started')",
        )
        .all(),
  };
}
test("migration status and controls require owner/same-origin invocation", async (t) => {
  const h = await harness(t);
  for (const headers of [{ "x-test-role": "viewer" }, { origin: "https://attacker.example" }]) {
    assert.equal((await h.get(headers)).status, 403);
    assert.equal((await h.post({ action: "pause", expectedVersion: 1 }, headers)).status, 403);
  }
  assert.equal(h.run().version, 1);
  assert.equal(h.audits().length, 0);
});
test("migration status exposes progress and private policy without source or credential handles", async (t) => {
  const h = await harness(t);
  const before = h.run();
  const response = await h.get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = await response.json();
  assert.equal(body.run.transferredBytes, 25);
  assert.equal(body.items[0].title, "Fixture Film");
  assert.equal(body.run.actions.pause, true);
  assert.equal(body.run.actions.resume, false);
  assert.deepEqual(body.policy, {
    sourceReadOnly: true,
    computerDownload: false,
    archive: "private_r2",
    streamStarted: false,
    automaticPublish: false,
    automaticSyndication: false,
    publicReleaseSeparate: true,
  });
  assert.doesNotMatch(
    JSON.stringify(body),
    /fixture-private-source|Fixture\/Product|fixture-private-account|fixture-secret-handle|sourceFileId|sourcePath|currentSecretRef/,
  );
  assert.deepEqual(h.run(), before);
  assert.equal(h.preflights(), 0);
});
test("not-started status uses a read-only preview and sanitizes preflight failures", async (t) => {
  const h = await harness(t, { runStatus: null });
  const response = await h.get();
  const body = await response.json();
  assert.equal(body.run.status, "not_started");
  assert.equal(body.items[0].status, "waiting");
  assert.equal(h.run(), undefined);
  assert.equal(h.preflights(), 1);
  const broken = await harness(t, {
    runStatus: null,
    preflightError: Error("fixture confidential detail"),
  });
  const failure = await broken.get();
  assert.equal(failure.status, 503);
  assert.doesNotMatch(await failure.text(), /fixture confidential detail/);
});
test("pause and resume persist one audit per transition and enforce stale-version conflicts", async (t) => {
  const h = await harness(t);
  const pause = await h.post({ action: "pause", expectedVersion: 1 });
  assert.equal(pause.status, 200);
  assert.equal((await pause.json()).run.actions.resume, true);
  assert.equal(h.run().status, "paused");
  assert.ok(h.run().paused_at);
  assert.equal(h.run().version, 2);
  assert.equal((await h.post({ action: "resume", expectedVersion: 1 })).status, 409);
  assert.equal(h.audits().length, 1);
  assert.equal((await h.post({ action: "resume", expectedVersion: 2 })).status, 200);
  assert.equal(h.run().status, "running");
  assert.equal(h.run().paused_at, null);
  assert.equal(h.run().version, 3);
  assert.deepEqual(
    h.audits().map((a) => a.action),
    ["drive_transfer.paused", "drive_transfer.running"],
  );
});
test("illegal or completed-state transitions are conflicts without audits", async (t) => {
  for (const runStatus of ["running", "completed", "cancelled", "ready"]) {
    const h = await harness(t, { runStatus });
    assert.equal((await h.post({ action: "resume", expectedVersion: 1 })).status, 409);
    assert.equal(h.audits().length, 0);
    assert.equal(h.run().version, 1);
  }
});
test("concurrent pause requests with the same version change state and audit once", async (t) => {
  const h = await harness(t);
  const responses = await Promise.all([
    h.post({ action: "pause", expectedVersion: 1 }),
    h.post({ action: "pause", expectedVersion: 1 }),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal(h.run().version, 2);
  assert.equal(h.audits().length, 1);
});
test("pause audit failure must roll back the state change", async (t) => {
  const h = await harness(t);
  const before = h.run();
  h.db.raw.exec(
    "CREATE TRIGGER reject_control_audit BEFORE INSERT ON audit_events WHEN NEW.action='drive_transfer.paused' BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await h.post({ action: "pause", expectedVersion: 1 })).status, 503);
  assert.deepEqual(h.run(), before);
  assert.equal(h.audits().length, 0);
});
test("resume must enforce the disconnected status action gate", async (t) => {
  const h = await harness(t, { runStatus: "paused", connectionStatus: "reauthorization_required" });
  assert.equal((await (await h.get()).json()).run.actions.resume, false);
  assert.equal((await h.post({ action: "resume", expectedVersion: 1 })).status, 409);
  assert.equal(h.run().status, "paused");
  assert.equal(h.audits().length, 0);
});
test("resume must enforce the failed-item status action gate", async (t) => {
  const h = await harness(t, { runStatus: "paused", itemStatus: "failed" });
  assert.equal((await (await h.get()).json()).run.actions.resume, false);
  assert.equal((await h.post({ action: "resume", expectedVersion: 1 })).status, 409);
  assert.equal(h.run().status, "paused");
  assert.equal(h.audits().length, 0);
});
test("invalid action bodies including JSON null return a handled input error", async (t) => {
  const h = await harness(t);
  for (const body of ["{", "null", "[]", "{}", '{"action":"unknown"}'])
    assert.equal((await h.post(body)).status, 400);
  assert.equal(h.run().version, 1);
  assert.equal(h.audits().length, 0);
});

test("run write failure rolls back the preceding audit insert", async (t) => {
  const h = await harness(t);
  const before = h.run();
  h.db.raw.exec(
    "CREATE TRIGGER reject_pause BEFORE UPDATE ON drive_transfer_runs WHEN NEW.status='paused' BEGIN SELECT RAISE(ABORT,'fixture run write failure'); END",
  );
  assert.equal((await h.post({ action: "pause", expectedVersion: 1 })).status, 503);
  assert.deepEqual(h.run(), before);
  assert.equal(h.audits().length, 0);
});
test("resume rechecks connection eligibility at transaction entry", async (t) => {
  const h = await harness(t, { runStatus: "paused" });
  assert.equal((await (await h.get()).json()).run.actions.resume, true);
  const batch = h.db.batch.bind(h.db);
  h.db.batch = (statements) => {
    h.db.raw.exec("UPDATE drive_transfer_connections SET status='reauthorization_required'");
    return batch(statements);
  };
  assert.equal((await h.post({ action: "resume", expectedVersion: 1 })).status, 409);
  assert.equal(h.run().status, "paused");
  assert.equal(h.run().version, 1);
  assert.equal(h.audits().length, 0);
});

async function retryHarness(t, options = {}) {
  return harness(t, {
    runStatus: "paused",
    itemStatus: "failed",
    tokenCheck: async () => "fixture-token",
    ...options,
  });
}
const item = (h) =>
  h.db.raw.prepare("SELECT * FROM drive_transfer_items WHERE id='item_fixture'").get();
test("retry rejects stale versions and ineligible run states without writes", async (t) => {
  for (const runStatus of [null, "ready", "running", "completed", "cancelled", "paused"]) {
    const h = await retryHarness(t, { runStatus });
    const before = h.run();
    assert.equal(
      (await h.post({ action: "retry", expectedVersion: runStatus === "paused" ? 0 : 1 })).status,
      409,
    );
    assert.deepEqual(h.run(), before);
    assert.equal(h.audits().length, 0);
  }
});
test("retry refuses empty and permanent-only failure sets advertised as unavailable", async (t) => {
  for (const itemStatus of ["waiting", "failed"]) {
    const h = await retryHarness(t, { itemStatus });
    if (itemStatus === "failed")
      h.db.raw.exec(
        "UPDATE drive_transfer_items SET retryable=0,last_error_code='DRIVE_SOURCE_NOT_FOUND'",
      );
    const before = h.run(),
      beforeItem = item(h);
    assert.equal((await (await h.get()).json()).run.actions.retry, false);
    assert.equal((await h.post({ action: "retry", expectedVersion: 1 })).status, 409);
    assert.deepEqual(h.run(), before);
    assert.deepEqual(item(h), beforeItem);
    assert.equal(h.audits().length, 0);
  }
});
test("concurrent retries produce only one success audit", async (t) => {
  const h = await retryHarness(t);
  const responses = await Promise.all([
    h.post({ action: "retry", expectedVersion: 1 }),
    h.post({ action: "retry", expectedVersion: 1 }),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal(h.run().version, 2);
  assert.equal(h.audits().length, 1);
  assert.equal(item(h).status, "waiting");
});
test("retry rechecks connection, run state and retryable failures at transaction entry", async (t) => {
  for (const mutation of [
    "UPDATE drive_transfer_connections SET status='reauthorization_required'",
    "UPDATE drive_transfer_runs SET status='cancelled'",
    "UPDATE drive_transfer_items SET retryable=0",
  ]) {
    const h = await retryHarness(t);
    const batch = h.db.batch.bind(h.db);
    h.db.batch = (statements) => {
      h.db.raw.exec(mutation);
      return batch(statements);
    };
    assert.equal((await h.post({ action: "retry", expectedVersion: 1 })).status, 409);
    assert.equal(h.run().version, 1);
    assert.equal(item(h).status, "failed");
    assert.equal(h.audits().length, 0);
  }
});
test("retry transaction rolls back on audit, item or run write failure", async (t) => {
  for (const [table, event] of [
    ["audit_events", "INSERT"],
    ["drive_transfer_items", "UPDATE"],
    ["drive_transfer_runs", "UPDATE"],
  ]) {
    const h = await retryHarness(t);
    const before = h.run(),
      beforeItem = item(h);
    h.db.raw.exec(
      `CREATE TRIGGER reject_retry BEFORE ${event} ON ${table} BEGIN SELECT RAISE(ABORT,'fixture write failure'); END`,
    );
    assert.equal((await h.post({ action: "retry", expectedVersion: 1 })).status, 503);
    assert.deepEqual(h.run(), before);
    assert.deepEqual(item(h), beforeItem);
    assert.equal(h.audits().length, 0);
  }
});
test("retry preserves permanent failures and resumes eligible checkpoints with optional version", async (t) => {
  for (const runStatus of ["paused", "completed_with_errors"]) {
    const h = await retryHarness(t, { runStatus });
    const original = item(h);
    insert(h.db.raw, "official_channel_media", {
      ...h.db.raw.prepare("SELECT * FROM official_channel_media WHERE id='media_fixture'").get(),
      id: "permanent_media",
      source_file_id: "permanent-source",
    });
    insert(h.db.raw, "drive_transfer_items", {
      ...original,
      id: "permanent_fixture",
      media_id: "permanent_media",
      source_file_id: "permanent-source",
      retryable: 0,
      last_error_code: "DRIVE_SOURCE_NOT_FOUND",
    });
    const permanent = h.db.raw
      .prepare("SELECT * FROM drive_transfer_items WHERE id='permanent_fixture'")
      .get();
    h.db.raw.exec(
      "UPDATE drive_transfer_items SET source_snapshot_sha256='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',source_revision_id='revision',source_content_sha256='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',last_error_code='DRIVE_RATE_LIMITED',lease_token='old',lease_claimed_at='old' WHERE id='item_fixture'",
    );
    assert.equal((await h.post({ action: "retry" })).status, 200);
    assert.equal(item(h).status, "preflighted");
    assert.equal(item(h).last_error_code, null);
    assert.equal(item(h).lease_token, null);
    assert.equal(item(h).attempt_count, original.attempt_count);
    assert.equal(item(h).transferred_bytes, original.transferred_bytes);
    assert.deepEqual(
      h.db.raw.prepare("SELECT * FROM drive_transfer_items WHERE id='permanent_fixture'").get(),
      permanent,
    );
    assert.equal(h.run().status, "running");
    assert.equal(h.run().version, 2);
    assert.equal(h.audits().length, 1);
  }
});
test("retry token failure leaves persisted controls unchanged", async (t) => {
  const h = await retryHarness(t, {
    tokenCheck: async () => {
      throw new google.GoogleDriveTransferError(
        "DRIVE_REAUTHORIZATION_REQUIRED",
        "Reconnect Drive.",
        409,
      );
    },
  });
  const before = h.run(),
    beforeItem = item(h);
  assert.equal((await h.post({ action: "retry", expectedVersion: 1 })).status, 409);
  assert.deepEqual(h.run(), before);
  assert.deepEqual(item(h), beforeItem);
  assert.equal(h.audits().length, 0);
});

test("retry cannot bypass a disconnected snapshot action gate", async (t) => {
  const h = await retryHarness(t, { connectionStatus: "reauthorization_required" });
  const before = h.run();
  assert.equal((await (await h.get()).json()).run.actions.retry, false);
  assert.equal((await h.post({ action: "retry", expectedVersion: 1 })).status, 409);
  assert.deepEqual(h.run(), before);
  assert.equal(item(h).status, "failed");
  assert.equal(h.audits().length, 0);
});
test("retry preflight conflict returns to waiting even with a complete source snapshot", async (t) => {
  const h = await retryHarness(t);
  h.db.raw
    .prepare(
      "UPDATE drive_transfer_items SET source_snapshot_sha256=?,source_revision_id='revision',source_content_sha256=?,last_error_code='DRIVE_SOURCE_PREFLIGHT_CONFLICT'",
    )
    .run("a".repeat(64), "b".repeat(64));
  assert.equal((await h.post({ action: "retry", expectedVersion: 1 })).status, 200);
  assert.equal(item(h).status, "waiting");
  assert.equal(item(h).last_error_code, null);
  assert.equal(item(h).source_snapshot_sha256, "a".repeat(64));
});

const startedAudits = (h) =>
  h.db.raw.prepare("SELECT * FROM audit_events WHERE action='drive_transfer.started'").all();
const startHarness = (t, options = {}) =>
  harness(t, { runStatus: null, tokenCheck: async () => "fixture-token", ...options });
test("start initializes one private ledger and repeat requests are idempotent", async (t) => {
  const h = await startHarness(t);
  assert.equal((await h.post({ action: "start" })).status, 200);
  const run = h.run();
  assert.equal(run.status, "running");
  assert.equal(run.automatic_publish, 0);
  assert.equal(run.automatic_syndication, 0);
  const rows = h.db.raw.prepare("SELECT * FROM drive_transfer_items").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "waiting");
  assert.equal(rows[0].transferred_bytes, 0);
  assert.equal(startedAudits(h).length, 1);
  assert.equal(h.preflights(), 1);
  assert.equal((await h.post({ action: "start" })).status, 200);
  assert.deepEqual(h.run(), run);
  assert.deepEqual(h.db.raw.prepare("SELECT * FROM drive_transfer_items").all(), rows);
  assert.equal(startedAudits(h).length, 1);
  assert.equal(h.preflights(), 1);
});
test("concurrent starts leave one complete ledger and one audit", async (t) => {
  const h = await startHarness(t);
  const results = await Promise.all([h.post({ action: "start" }), h.post({ action: "start" })]);
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200],
  );
  assert.equal(h.run().version, 1);
  assert.equal(
    h.db.raw.prepare("SELECT COUNT(*) AS count FROM drive_transfer_items").get().count,
    1,
  );
  assert.equal(startedAudits(h).length, 1);
});
test("start configuration token and preflight failures never initialize a ledger", async (t) => {
  for (const options of [
    { configured: false },
    {
      tokenCheck: async () => {
        throw Error("fixture token failure");
      },
    },
    { preflightError: Error("fixture preflight failure") },
  ]) {
    const h = await startHarness(t, options);
    const response = await h.post({ action: "start" });
    assert.equal(response.status, 503);
    assert.equal(h.run(), undefined);
    assert.equal(startedAudits(h).length, 0);
    assert.doesNotMatch(await response.text(), /fixture (token|preflight) failure/);
  }
});
test("start audit and item failures roll back the entire ledger", async (t) => {
  for (const table of ["audit_events", "drive_transfer_items"]) {
    const h = await startHarness(t);
    h.db.raw.exec(
      `CREATE TRIGGER reject_start BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'fixture start failure'); END`,
    );
    assert.equal((await h.post({ action: "start" })).status, 503);
    assert.equal(h.run(), undefined);
    assert.equal(startedAudits(h).length, 0);
    assert.equal(
      h.db.raw.prepare("SELECT COUNT(*) AS count FROM drive_transfer_items").get().count,
      0,
    );
  }
});
test("start on an existing ready or paused run retains resume eligibility rules", async (t) => {
  for (const runStatus of ["ready", "paused"]) {
    const h = await startHarness(t, { runStatus });
    assert.equal((await h.post({ action: "start" })).status, 200);
    assert.equal(h.run().status, "running");
    assert.equal(h.run().version, 2);
    assert.equal(h.preflights(), 0);
    const failed = await startHarness(t, { runStatus, itemStatus: "failed" });
    assert.equal((await failed.post({ action: "start" })).status, 409);
    assert.equal(failed.run().status, runStatus);
  }
});
test("start leaves completed and cancelled ledgers unchanged", async (t) => {
  for (const runStatus of ["completed", "completed_with_errors", "cancelled"]) {
    const h = await startHarness(t, { runStatus });
    const before = h.run();
    assert.equal((await h.post({ action: "start" })).status, 200);
    assert.deepEqual(h.run(), before);
    assert.equal(h.preflights(), 0);
    assert.equal(startedAudits(h).length, 0);
  }
});

test("advance rejects missing runs and leaves non-running runs unchanged", async (t) => {
  for (const runStatus of [
    null,
    "ready",
    "paused",
    "completed",
    "completed_with_errors",
    "cancelled",
  ]) {
    const h = await harness(t, { runStatus });
    const before = h.run();
    assert.equal((await h.post({ action: "advance" })).status, runStatus ? 200 : 409);
    assert.deepEqual(h.run(), before);
  }
});
test("advance skips fresh leases and reclaims expired leases before recording a failure", async (t) => {
  for (const stale of [false, true]) {
    let calls = 0;
    const h = await harness(t, {
      tokenCheck: async () => {
        calls++;
        throw Error("fixture interruption");
      },
    });
    h.db.raw
      .prepare("UPDATE drive_transfer_items SET lease_token='previous',lease_claimed_at=?")
      .run(new Date(Date.now() - (stale ? 16 * 60 * 1000 : 0)).toISOString());
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(calls, stale ? 1 : 0);
    assert.equal(item(h).lease_token, stale ? null : "previous");
    assert.equal(item(h).status, stale ? "failed" : "waiting");
    assert.equal(h.run().status, stale ? "paused" : "running");
  }
});
test("advance failure from a superseded lease cannot mutate the run or newer claim", async (t) => {
  let h;
  h = await harness(t, {
    tokenCheck: async () => {
      h.db.raw.exec(
        "UPDATE drive_transfer_items SET lease_token='new-owner',lease_claimed_at='2099-01-01T00:00:00.000Z'",
      );
      throw Error("fixture old operation failure");
    },
  });
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.deepEqual(h.run(), before);
  assert.equal(item(h).status, "waiting");
  assert.equal(item(h).lease_token, "new-owner");
});
test("advance failure cannot overwrite a newer terminal run state", async (t) => {
  let h;
  h = await harness(t, {
    tokenCheck: async () => {
      h.db.raw.exec("UPDATE drive_transfer_runs SET status='cancelled',version=version+1");
      throw Error("fixture late failure");
    },
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "cancelled");
  assert.equal(h.run().version, 2);
  assert.equal(item(h).lease_token, null);
});
test("advance failure persistence rolls back together and releases its claim on DB failure", async (t) => {
  const h = await harness(t, {
    tokenCheck: async () => {
      throw Error("fixture failure");
    },
  });
  const before = h.run();
  h.db.raw.exec(
    "CREATE TRIGGER reject_failure BEFORE UPDATE ON drive_transfer_runs WHEN NEW.status='paused' BEGIN SELECT RAISE(ABORT,'fixture write failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 503);
  assert.deepEqual(h.run(), before);
  assert.equal(item(h).status, "waiting");
  assert.equal(item(h).last_error_code, null);
  assert.equal(item(h).lease_token, null);
});
test("advance claims are exclusive while the first operation is pending", async (t) => {
  let entered, release;
  const entry = new Promise((r) => (entered = r)),
    pending = new Promise((r) => (release = r));
  let calls = 0;
  const h = await harness(t, {
    tokenCheck: async () => {
      calls++;
      entered();
      await pending;
      throw Error("fixture pending failure");
    },
  });
  const first = h.post({ action: "advance" });
  await entry;
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(calls, 1);
  release();
  assert.equal((await first).status, 200);
  assert.equal(h.run().version, 2);
  assert.equal(item(h).lease_token, null);
});

const metadataFixture = (overrides = {}) => ({
  id: "fixture-private-source",
  name: "Film.mp4",
  mimeType: "video/mp4",
  size: 100,
  modifiedTime: "2026-01-01T00:00:00Z",
  version: "1",
  headRevisionId: "revision",
  md5Checksum: null,
  sha256Checksum: "b".repeat(64),
  canDownload: true,
  canReadRevisions: true,
  trashed: false,
  width: 1920,
  height: 1080,
  durationMillis: 1000,
  ...overrides,
});
const preflightHarness = (t, options = {}) =>
  harness(t, {
    tokenCheck: async () => "fixture-token",
    metadataRead: async () => metadataFixture(),
    ...options,
  });
const mediaRow = (h) =>
  h.db.raw.prepare("SELECT * FROM official_channel_media WHERE id='media_fixture'").get();
const sourceAudits = (h) =>
  h.db.raw
    .prepare("SELECT * FROM audit_events WHERE action='drive_transfer.source_preflighted'")
    .all();
test("source preflight pins real metadata hashes and dimensions without publishing or uploading", async (t) => {
  const h = await preflightHarness(t);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "preflighted");
  assert.equal(item(h).source_snapshot_sha256, await driveSourceSnapshotSha256(metadataFixture()));
  assert.equal(item(h).source_content_sha256, "b".repeat(64));
  assert.equal(item(h).source_revision_id, "revision");
  assert.equal(item(h).upload_id, null);
  assert.equal(item(h).lease_token, null);
  assert.equal(item(h).attempt_count, 2);
  assert.equal(mediaRow(h).width, 1920);
  assert.equal(mediaRow(h).height, 1080);
  assert.equal(mediaRow(h).orientation, "landscape");
  assert.equal(mediaRow(h).release_status, "draft_only");
  assert.equal(mediaRow(h).automatic_publish, 0);
  assert.equal(mediaRow(h).automatic_syndication, 0);
  assert.equal(sourceAudits(h).length, 1);
});
test("source preflight rejects identity checksum and permanently excluded metadata", async (t) => {
  for (const change of [
    { size: 101 },
    { sha256Checksum: null },
    { headRevisionId: null },
    { name: "Letter of Demand Edco Services (Pty) Ltd .pdf" },
  ]) {
    const h = await preflightHarness(t, { metadataRead: async () => metadataFixture(change) });
    const before = mediaRow(h);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).status, "failed");
    assert.equal(item(h).retryable, 0);
    assert.equal(item(h).source_snapshot_sha256, null);
    assert.deepEqual(mediaRow(h), before);
    assert.equal(sourceAudits(h).length, 0);
  }
});
test("source preflight with conflicting pinned evidence cannot rewrite media metadata", async (t) => {
  const h = await preflightHarness(t);
  h.db.raw.prepare("UPDATE drive_transfer_items SET source_snapshot_sha256=?").run("c".repeat(64));
  const before = mediaRow(h);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).source_snapshot_sha256, "c".repeat(64));
  assert.equal(item(h).last_error_code, "DRIVE_SOURCE_PREFLIGHT_CONFLICT");
  assert.deepEqual(mediaRow(h), before);
  assert.equal(sourceAudits(h).length, 0);
});
test("source preflight from a replaced lease cannot rewrite media metadata", async (t) => {
  let h;
  h = await preflightHarness(t, {
    metadataRead: async () => {
      h.db.raw.exec(
        "UPDATE drive_transfer_items SET lease_token='new-owner',lease_claimed_at='2099-01-01T00:00:00Z'",
      );
      return metadataFixture();
    },
  });
  const before = mediaRow(h),
    beforeRun = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.deepEqual(mediaRow(h), before);
  assert.deepEqual(h.run(), beforeRun);
  assert.equal(sourceAudits(h).length, 0);
  assert.equal(item(h).lease_token, "new-owner");
  assert.equal(item(h).source_snapshot_sha256, null);
});
test("source preflight audit failure rolls back source pins and media metadata", async (t) => {
  const h = await preflightHarness(t);
  const before = mediaRow(h);
  h.db.raw.exec(
    "CREATE TRIGGER reject_preflight_audit BEFORE INSERT ON audit_events WHEN NEW.action='drive_transfer.source_preflighted' BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).source_snapshot_sha256, null);
  assert.equal(item(h).attempt_count, 1);
  assert.deepEqual(mediaRow(h), before);
  assert.equal(sourceAudits(h).length, 0);
});
test("source preflight preserves dimensions when metadata provides none", async (t) => {
  const h = await preflightHarness(t, {
    metadataRead: async () => metadataFixture({ width: null, height: null, durationMillis: null }),
  });
  h.db.raw.exec(
    "UPDATE official_channel_media SET width=1080,height=1920,orientation='portrait',duration_ms=2000 WHERE id='media_fixture'",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "preflighted");
  assert.equal(mediaRow(h).orientation, "portrait");
  assert.equal(mediaRow(h).width, 1080);
  assert.equal(mediaRow(h).duration_ms, 2000);
});

async function pinFixture(h) {
  h.db.raw
    .prepare(
      "UPDATE drive_transfer_items SET status='preflighted',source_snapshot_sha256=?,source_revision_id='revision',source_content_sha256=?",
    )
    .run(await driveSourceSnapshotSha256(metadataFixture()), "b".repeat(64));
}
function insertUpload(h, overrides = {}) {
  insert(h.db.raw, "media_assets", {
    id: "asset_fixture",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "uploading",
    archive_provider: "r2_owned",
  });
  insert(h.db.raw, "media_uploads", {
    id: "upload_fixture",
    organization_id: "org_tngo",
    channel_id: item(h).channel_id,
    asset_id: "asset_fixture",
    target_media_id: "media_fixture",
    intake_source: "drive_cloud_migration",
    status: "initiated",
    byte_size: 100,
    part_size: 100,
    total_parts: 1,
    storage_key: "private/fixture",
    provider_upload_id: "fixture-upload",
    expires_at: "2099-01-01T00:00:00Z",
    ...overrides,
  });
}
const uploadRow = (h) =>
  h.db.raw.prepare("SELECT * FROM media_uploads WHERE id='upload_fixture'").get();
test("initialization passes private canonical upload instructions and stable idempotency", async (t) => {
  const requests = [];
  let h;
  h = await preflightHarness(t, {
    uploadCreate: async (request) => {
      requests.push({ headers: request.headers, body: await request.json() });
      if (!uploadRow(h)) insertUpload(h);
      return Response.json({ upload: { id: "upload_fixture" } });
    },
  });
  await pinFixture(h);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).upload_id, "upload_fixture");
  assert.equal(item(h).status, "transferring");
  assert.equal(item(h).attempt_count, 2);
  const body = requests[0].body;
  assert.equal(body.canonicalMode, "existing");
  assert.equal(body.targetMediaId, "media_fixture");
  assert.equal(body.rightsConfirmed, false);
  assert.equal(body.publicReleaseConfirmed, false);
  assert.equal(body.musicRightsStatus, "unconfirmed");
  assert.match(requests[0].headers.get("idempotency-key"), /^drive-v1-[a-f0-9]{64}$/);
  assert.equal(uploadRow(h).intake_source, "drive_cloud_migration");
  assert.equal(mediaRow(h).release_status, "draft_only");
});
test("initialization rejects changed pinned sources before upload adapter invocation", async (t) => {
  const h = await preflightHarness(t, {
    metadataRead: async () => metadataFixture({ version: "2" }),
  });
  await pinFixture(h);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).upload_id, null);
  assert.equal(item(h).last_error_code, "DRIVE_SOURCE_CHANGED");
  assert.equal(item(h).retryable, 0);
});
test("initialization losing its lease leaves returned upload metadata unchanged", async (t) => {
  let h;
  h = await preflightHarness(t, {
    uploadCreate: async () => {
      insertUpload(h);
      h.db.raw.exec(
        "UPDATE drive_transfer_items SET lease_token='new-owner',lease_claimed_at='2099-01-01T00:00:00Z'",
      );
      return Response.json({ upload: { id: "upload_fixture" } });
    },
  });
  await pinFixture(h);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).upload_id, null);
  assert.equal(item(h).lease_token, "new-owner");
  assert.equal(uploadRow(h).expires_at, "2099-01-01T00:00:00Z");
});
test("initialization adapter failures preserve source pins and do not link an upload", async (t) => {
  for (const response of [
    () => Response.json({ error: "UPLOAD_BUSY" }, { status: 409 }),
    () => Response.json({}),
    () => new Response("invalid-json"),
  ]) {
    const h = await preflightHarness(t, { uploadCreate: async () => response() });
    await pinFixture(h);
    const pin = item(h).source_snapshot_sha256;
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).status, "failed");
    assert.equal(item(h).upload_id, null);
    assert.equal(item(h).source_snapshot_sha256, pin);
  }
});
test("initialization item write failure rolls back upload lifetime changes", async (t) => {
  let h;
  h = await preflightHarness(t, {
    uploadCreate: async () => {
      insertUpload(h);
      return Response.json({ upload: { id: "upload_fixture" } });
    },
  });
  await pinFixture(h);
  h.db.raw.exec(
    "CREATE TRIGGER reject_upload_link BEFORE UPDATE OF upload_id ON drive_transfer_items WHEN NEW.upload_id IS NOT NULL BEGIN SELECT RAISE(ABORT,'fixture link failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).upload_id, null);
  assert.equal(uploadRow(h).expires_at, "2099-01-01T00:00:00Z");
});

test("initialization duplicate advances invoke the upload adapter once", async (t) => {
  let entered, release;
  const entry = new Promise((r) => (entered = r)),
    pending = new Promise((r) => (release = r));
  let calls = 0,
    h;
  h = await preflightHarness(t, {
    uploadCreate: async () => {
      calls++;
      entered();
      await pending;
      insertUpload(h);
      return Response.json({ upload: { id: "upload_fixture" } });
    },
  });
  await pinFixture(h);
  const first = h.post({ action: "advance" });
  await entry;
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(calls, 1);
  release();
  assert.equal((await first).status, 200);
  assert.equal(item(h).upload_id, "upload_fixture");
  assert.equal(item(h).attempt_count, 2);
});
test("initialization refuses work when its initial lease write loses", async (t) => {
  const h = await preflightHarness(t);
  await pinFixture(h);
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("SET status = 'initializing'"))
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner'");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).lease_token, "new-owner");
  assert.equal(item(h).upload_id, null);
});

test("pipeline rejects non-object JSON responses with a stable retryable error", async (t) => {
  for (const payload of [null, [], true, 123, "unexpected"]) {
    const h = await preflightHarness(t, { uploadCreate: async () => Response.json(payload) });
    await pinFixture(h);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).last_error_code, "DRIVE_PIPELINE_RESPONSE_INVALID");
    assert.equal(item(h).retryable, 1);
    assert.equal(item(h).upload_id, null);
  }
});
test("pipeline non-string error fields cannot escape the handled failure path", async (t) => {
  for (const error of [123, ["UPLOAD_BUSY"], { code: "UPLOAD_BUSY" }]) {
    const h = await preflightHarness(t, {
      uploadCreate: async () =>
        Response.json({ error, message: { private: "fixture" } }, { status: 503 }),
    });
    await pinFixture(h);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).last_error_code, "DRIVE_PIPELINE_STEP_FAILED");
    assert.equal(item(h).retryable, 1);
    assert.equal(item(h).lease_token, null);
  }
});
test("pipeline typed errors retain status-based retry policy", async (t) => {
  for (const status of [400, 403, 409, 429, 500]) {
    const h = await preflightHarness(t, {
      uploadCreate: async () =>
        Response.json({ error: "UPLOAD_BUSY", message: "Fixture pipeline error." }, { status }),
    });
    await pinFixture(h);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).last_error_code, "UPLOAD_BUSY");
    assert.equal(item(h).retryable, [409, 429, 500].includes(status) ? 1 : 0);
    assert.equal(item(h).upload_id, null);
  }
});

async function partHarness(t, options = {}, uploadOverrides = {}) {
  const h = await preflightHarness(t, {
    rangeRead: async ({ length }) => new Uint8Array(length).fill(7).buffer,
    partAccept: async () => Response.json({ uploadedBytes: 100 }),
    ...options,
  });
  await pinFixture(h);
  insertUpload(h, uploadOverrides);
  h.db.raw.exec(
    "UPDATE drive_transfer_items SET upload_id='upload_fixture',status='transferring',transferred_bytes=0",
  );
  return h;
}
test("part transfer forwards exact pinned range and bytes and records final progress", async (t) => {
  let range;
  const h = await partHarness(t, {
    rangeRead: async (input) => {
      range = input;
      return new Uint8Array(input.length).fill(7).buffer;
    },
    partAccept: async (request, context) => {
      assert.deepEqual(await context.params, { uploadId: "upload_fixture", partNumber: "1" });
      assert.equal(request.headers.get("content-type"), "application/octet-stream");
      assert.equal(request.headers.get("content-length"), "100");
      assert.deepEqual(new Uint8Array(await request.arrayBuffer()), new Uint8Array(100).fill(7));
      return Response.json({ uploadedBytes: 100 });
    },
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(range.revisionId, "revision");
  assert.equal(range.fileId, "fixture-private-source");
  assert.equal(range.offset, 0);
  assert.equal(range.length, 100);
  assert.equal(range.totalSize, 100);
  assert.equal(item(h).transferred_bytes, 100);
  assert.equal(item(h).status, "completing");
  assert.equal(item(h).lease_token, null);
});
test("part transfer uses next contiguous offset and supports omitted progress response", async (t) => {
  let range;
  const h = await partHarness(
    t,
    {
      rangeRead: async (input) => {
        range = input;
        return new ArrayBuffer(input.length);
      },
      partAccept: async () => Response.json({}),
    },
    { part_size: 60, total_parts: 2 },
  );
  insert(h.db.raw, "media_upload_parts", {
    id: "part_1",
    upload_id: "upload_fixture",
    part_number: 1,
    byte_size: 60,
    sha256: "a".repeat(64),
  });
  h.db.raw.exec("UPDATE drive_transfer_items SET transferred_bytes=60");
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(range.offset, 60);
  assert.equal(range.length, 40);
  assert.equal(item(h).transferred_bytes, 100);
  assert.equal(item(h).status, "completing");
});
test("part transfer records a partial checkpoint without completing", async (t) => {
  const h = await partHarness(
    t,
    { partAccept: async () => Response.json({ uploadedBytes: 60 }) },
    { part_size: 60, total_parts: 2 },
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).transferred_bytes, 60);
  assert.equal(item(h).status, "transferring");
});
test("part transfer rejects malformed or inconsistent adapter progress", async (t) => {
  for (const uploadedBytes of [0, 50.5, -1, 101, "100"]) {
    const h = await partHarness(t, { partAccept: async () => Response.json({ uploadedBytes }) });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).last_error_code, "DRIVE_PIPELINE_RESPONSE_INVALID");
    assert.equal(item(h).transferred_bytes, 0);
    assert.equal(item(h).retryable, 1);
  }
});
test("part transfer losing its lease cannot overwrite a newer checkpoint", async (t) => {
  let h;
  h = await partHarness(t, {
    partAccept: async () => {
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner',transferred_bytes=20");
      return Response.json({ uploadedBytes: 100 });
    },
  });
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).transferred_bytes, 20);
  assert.equal(item(h).lease_token, "new-owner");
  assert.deepEqual(h.run(), before);
});
test("part transfer refuses source drift and noncontiguous manifests before copying", async (t) => {
  for (const manifestGap of [false, true]) {
    const h = await partHarness(
      t,
      {
        metadataRead: async () => metadataFixture({ version: "2" }),
        rangeRead: async () => {
          assert.fail("invalid source or manifest must not copy");
        },
      },
      { part_size: 60, total_parts: 2 },
    );
    if (manifestGap)
      insert(h.db.raw, "media_upload_parts", {
        id: "part_2",
        upload_id: "upload_fixture",
        part_number: 2,
        byte_size: 40,
        sha256: "a".repeat(64),
      });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).transferred_bytes, 0);
    assert.equal(item(h).retryable, 0);
    assert.equal(
      item(h).last_error_code,
      manifestGap ? "DRIVE_UPLOAD_PART_MANIFEST_INVALID" : "DRIVE_SOURCE_CHANGED",
    );
  }
});
test("part adapter rejection preserves the previous byte checkpoint", async (t) => {
  const h = await partHarness(t, {
    partAccept: async () => Response.json({ error: "UPLOAD_BUSY" }, { status: 409 }),
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).transferred_bytes, 0);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).last_error_code, "UPLOAD_BUSY");
});

const completeHarness = (t, options = {}) =>
  partHarness(
    t,
    { uploadComplete: async () => Response.json({ ok: true }), ...options },
    { status: "completing" },
  );
test("completion adapter accepts the pinned source and advances only to verification", async (t) => {
  const h = await completeHarness(t, {
    uploadComplete: async (request, context) => {
      assert.equal(
        new URL(request.url).pathname,
        "/api/studio/media-uploads/upload_fixture/complete",
      );
      assert.equal(request.method, "POST");
      assert.deepEqual(await context.params, { uploadId: "upload_fixture" });
      return Response.json({ ok: true });
    },
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "verifying");
  assert.equal(item(h).transferred_bytes, 100);
  assert.equal(item(h).lease_token, null);
  assert.equal(mediaRow(h).archive_asset_id, null);
  assert.equal(mediaRow(h).release_status, "draft_only");
});
test("completion rejects changed pinned metadata before adapter work", async (t) => {
  const h = await completeHarness(t, {
    metadataRead: async () => metadataFixture({ version: "2" }),
    uploadComplete: async () => assert.fail("source drift must not complete"),
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).last_error_code, "DRIVE_SOURCE_CHANGED");
  assert.equal(item(h).transferred_bytes, 0);
});
test("completion adapter failures and invalid payloads preserve byte checkpoint", async (t) => {
  for (const response of [
    () => Response.json({ error: "UPLOAD_BUSY" }, { status: 409 }),
    () => Response.json(null),
    () => new Response("bad-json"),
  ]) {
    const h = await completeHarness(t, { uploadComplete: async () => response() });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).status, "failed");
    assert.equal(item(h).transferred_bytes, 0);
    assert.equal(item(h).retryable, 1);
  }
});
test("completion response from a superseded lease preserves newer progress", async (t) => {
  let h;
  h = await completeHarness(t, {
    uploadComplete: async () => {
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner',transferred_bytes=20");
      return Response.json({ ok: true });
    },
  });
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).lease_token, "new-owner");
  assert.equal(item(h).transferred_bytes, 20);
  assert.deepEqual(h.run(), before);
});
test("completion checkpoint failure records retryable failure without claiming verified bytes", async (t) => {
  const h = await completeHarness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_completion_checkpoint BEFORE UPDATE ON drive_transfer_items WHEN NEW.status='verifying' BEGIN SELECT RAISE(ABORT,'fixture checkpoint failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).transferred_bytes, 0);
  assert.equal(item(h).lease_token, null);
});

const verifyHarness = (t, options = {}) =>
  partHarness(
    t,
    { archiveVerify: async () => Response.json({ ok: true }), ...options },
    { status: "uploaded_unverified" },
  );
test("verification adapter is scoped to the private upload and records only a verification checkpoint", async (t) => {
  const h = await verifyHarness(t, {
    archiveVerify: async (request, context) => {
      assert.equal(
        new URL(request.url).pathname,
        "/api/studio/media-uploads/upload_fixture/verify-archive",
      );
      assert.deepEqual(await context.params, { uploadId: "upload_fixture" });
      return Response.json({ ok: true });
    },
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "verifying");
  assert.equal(item(h).sha256, null);
  assert.equal(item(h).hashed_bytes, 0);
  assert.equal(mediaRow(h).archive_asset_id, null);
});
test("verification response classification preserves quarantine and retry policy", async (t) => {
  for (const [error, status, retryable] of [
    ["ARCHIVE_INTEGRITY_QUARANTINED", 409, 0],
    ["UPLOAD_BUSY", 409, 1],
    ["UPLOAD_FORBIDDEN", 403, 0],
  ]) {
    const h = await verifyHarness(t, {
      archiveVerify: async () => Response.json({ error }, { status }),
    });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).status, "failed");
    assert.equal(item(h).last_error_code, error);
    assert.equal(item(h).retryable, retryable);
    assert.equal(item(h).sha256, null);
  }
});
test("verification malformed responses do not record archive identity", async (t) => {
  for (const response of [() => Response.json(null), () => new Response("bad-json")]) {
    const h = await verifyHarness(t, { archiveVerify: async () => response() });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).last_error_code, "DRIVE_PIPELINE_RESPONSE_INVALID");
    assert.equal(item(h).hashed_bytes, 0);
    assert.equal(item(h).lease_token, null);
  }
});
test("verification superseded lease leaves newer state and run unchanged", async (t) => {
  let h;
  h = await verifyHarness(t, {
    archiveVerify: async () => {
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner'");
      return Response.json({ ok: true });
    },
  });
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).lease_token, "new-owner");
  assert.equal(item(h).status, "transferring");
  assert.deepEqual(h.run(), before);
});
test("verification checkpoint DB failure remains a retryable unverified item", async (t) => {
  const h = await verifyHarness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_verify BEFORE UPDATE ON drive_transfer_items WHEN NEW.status='verifying' BEGIN SELECT RAISE(ABORT,'fixture checkpoint failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).retryable, 1);
  assert.equal(item(h).sha256, null);
  assert.equal(item(h).lease_token, null);
});

const assetRow = (h) =>
  h.db.raw.prepare("SELECT * FROM media_assets WHERE id='asset_fixture'").get();
const identityAudits = (h) =>
  h.db.raw
    .prepare("SELECT * FROM audit_events WHERE action='drive_transfer.archive_identity_recorded'")
    .all();
function headFixture(h, overrides = {}) {
  return {
    size: 100,
    etag: "etag-fixture",
    version: "object-fixture",
    httpMetadata: { contentType: "video/mp4" },
    customMetadata: {
      organization: "org_tngo",
      channel: item(h).channel_id,
      asset: "asset_fixture",
      targetMedia: "media_fixture",
    },
    ...overrides,
  };
}
async function identityHarness(t, options = {}, partOverrides = {}) {
  let h;
  h = await partHarness(
    t,
    { bucketHead: async () => headFixture(h), ...options },
    {
      status: "archive_validated",
      archive_verification_status: "verified",
      archive_etag: "etag-fixture",
    },
  );
  const manifest = await cryptoHelpers.sha256Hex(
    JSON.stringify([{ partNumber: 1, sha256: "a".repeat(64), byteSize: 100 }]),
  );
  h.db.raw.prepare("UPDATE media_uploads SET integrity_manifest_sha256=?").run(manifest);
  h.db.raw.exec(
    "UPDATE media_assets SET status='archive_validated'; UPDATE drive_transfer_items SET status='verifying',archive_object_version='object-fixture',transferred_bytes=100",
  );
  insert(h.db.raw, "media_upload_parts", {
    id: "verified_part",
    upload_id: "upload_fixture",
    part_number: 1,
    byte_size: 100,
    sha256: "a".repeat(64),
    archive_verified_at: "2026-01-01T00:00:00Z",
    ...partOverrides,
  });
  return h;
}
test("archive identity records pinned source hash across item asset upload and one audit", async (t) => {
  const h = await identityHarness(t);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).sha256, "b".repeat(64));
  assert.equal(item(h).hashed_bytes, 100);
  assert.equal(item(h).hashed_parts, 1);
  assert.equal(assetRow(h).sha256, "b".repeat(64));
  assert.equal(uploadRow(h).client_sha256, "b".repeat(64));
  assert.equal(identityAudits(h).length, 1);
  assert.equal(mediaRow(h).archive_asset_id, null);
  assert.equal(mediaRow(h).release_status, "draft_only");
});
test("archive identity rejects changed object generation without recording hashes", async (t) => {
  let h;
  h = await identityHarness(t, {
    bucketHead: async () => headFixture(h, { version: "different-object" }),
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).last_error_code, "ARCHIVE_FULL_HASH_MISMATCH");
  assert.equal(item(h).sha256, null);
  assert.equal(identityAudits(h).length, 0);
});
test("archive identity rejects unverified or changed ordered part manifests", async (t) => {
  for (const partOverrides of [
    { byte_size: 99 },
    { archive_verified_at: null },
    { sha256: "c".repeat(64) },
  ]) {
    const h = await identityHarness(t, {}, partOverrides);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).last_error_code, "ARCHIVE_FULL_HASH_MISMATCH");
    assert.equal(item(h).sha256, null);
    assert.equal(identityAudits(h).length, 0);
  }
});
test("archive identity asset conflicts leave all identity evidence unrecorded", async (t) => {
  for (const mutation of [
    "UPDATE media_assets SET status='failed'",
    "UPDATE media_assets SET sha256='" + "c".repeat(64) + "'",
  ]) {
    const h = await identityHarness(t);
    h.db.raw.exec(mutation);
    const beforeAsset = assetRow(h),
      beforeUpload = uploadRow(h);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).sha256, null);
    assert.equal(item(h).hashed_bytes, 0);
    assert.deepEqual(assetRow(h), beforeAsset);
    assert.deepEqual(uploadRow(h), beforeUpload);
    assert.equal(identityAudits(h).length, 0);
  }
});
test("archive identity rechecks upload eligibility before recording any evidence", async (t) => {
  let h;
  h = await identityHarness(t, {
    bucketHead: async () => {
      h.db.raw.exec("UPDATE media_uploads SET archive_verification_status='failed'");
      return headFixture(h);
    },
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).sha256, null);
  assert.equal(assetRow(h).sha256, null);
  assert.equal(uploadRow(h).client_sha256, null);
  assert.equal(identityAudits(h).length, 0);
});
test("archive identity audit failure rolls back all identity hashes", async (t) => {
  const h = await identityHarness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_identity_audit BEFORE INSERT ON audit_events WHEN NEW.action='drive_transfer.archive_identity_recorded' BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).sha256, null);
  assert.equal(assetRow(h).sha256, null);
  assert.equal(uploadRow(h).client_sha256, null);
  assert.equal(identityAudits(h).length, 0);
});
test("archive identity stale lease cannot update any identity evidence", async (t) => {
  let h;
  h = await identityHarness(t, {
    bucketHead: async () => {
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner'");
      return headFixture(h);
    },
  });
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).sha256, null);
  assert.equal(assetRow(h).sha256, null);
  assert.equal(uploadRow(h).client_sha256, null);
  assert.equal(identityAudits(h).length, 0);
  assert.deepEqual(h.run(), before);
});

async function attachHarness(t, options = {}) {
  const h = await identityHarness(t, {
    archiveAttach: async () => Response.json({ ok: true }),
    ...options,
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).sha256, "b".repeat(64));
  return h;
}
test("attachment adapter success records a rights hold without automatic publication", async (t) => {
  const h = await attachHarness(t, {
    archiveAttach: async (request, context) => {
      assert.deepEqual(await context.params, { mediaId: "media_fixture" });
      assert.deepEqual(await request.json(), { uploadId: "upload_fixture" });
      return Response.json({ ok: true });
    },
  });
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "rights_hold");
  assert.equal(item(h).retryable, 0);
  assert.equal(mediaRow(h).release_status, "draft_only");
  assert.equal(mediaRow(h).automatic_publish, 0);
  assert.equal(mediaRow(h).automatic_syndication, 0);
});
test("attachment adapter errors and malformed responses do not claim a rights hold", async (t) => {
  for (const response of [
    () => Response.json({ error: "UPLOAD_BUSY" }, { status: 409 }),
    () => Response.json(null),
  ]) {
    const h = await attachHarness(t, { archiveAttach: async () => response() });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).status, "failed");
    assert.equal(item(h).sha256, "b".repeat(64));
    assert.equal(item(h).hashed_bytes, 100);
  }
});
test("attachment stale lease preserves newer state and run decision", async (t) => {
  let h;
  h = await attachHarness(t, {
    archiveAttach: async () => {
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner'");
      return Response.json({ ok: true });
    },
  });
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "verifying");
  assert.equal(item(h).lease_token, "new-owner");
  assert.deepEqual(h.run(), before);
});
test("attachment checkpoint requires full verified-byte evidence", async (t) => {
  const h = await attachHarness(t);
  h.db.raw.exec("UPDATE drive_transfer_items SET hashed_bytes=0");
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).last_error_code, "DRIVE_ARCHIVE_STATE_INVALID");
  assert.equal(item(h).hashed_bytes, 0);
});
test("attachment checkpoint write failure preserves recorded identity for recovery", async (t) => {
  const h = await attachHarness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_attachment BEFORE UPDATE ON drive_transfer_items WHEN NEW.status='rights_hold' BEGIN SELECT RAISE(ABORT,'fixture checkpoint failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).sha256, "b".repeat(64));
  assert.equal(item(h).hashed_bytes, 100);
  assert.equal(item(h).lease_token, null);
});

async function finalRunHarness(t, full = true) {
  const h = await identityHarness(t);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  h.db.raw.exec("UPDATE drive_transfer_items SET status='rights_hold',retryable=0");
  if (full) {
    const originalItem = item(h),
      originalMedia = mediaRow(h);
    for (let n = 1; n < domain.FOUNDING_DRIVE_PENDING_COUNT; n++) {
      const mediaId = `final_media_${n}`,
        sourceId = `final_source_${n}`;
      insert(h.db.raw, "official_channel_media", {
        ...originalMedia,
        id: mediaId,
        source_file_id: sourceId,
      });
      insert(h.db.raw, "drive_transfer_items", {
        ...originalItem,
        id: `final_item_${n}`,
        media_id: mediaId,
        source_file_id: sourceId,
        upload_id: null,
      });
    }
    h.db.raw
      .prepare("UPDATE drive_transfer_runs SET total_items=?,total_bytes=?")
      .run(domain.FOUNDING_DRIVE_PENDING_COUNT, domain.FOUNDING_DRIVE_PENDING_COUNT * 100);
  }
  return h;
}
test("finalization completes only a full canonical-count archive ledger and remains idempotent", async (t) => {
  const h = await finalRunHarness(t);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "completed");
  assert.ok(h.run().completed_at);
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.deepEqual(h.run(), before);
  assert.equal(mediaRow(h).release_status, "draft_only");
});
test("finalization does not complete an undersized archived ledger", async (t) => {
  const h = await finalRunHarness(t, false);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "running");
  assert.equal(h.run().completed_at, null);
});
test("finalization records completed-with-errors only when no active items remain", async (t) => {
  const h = await partHarness(t);
  h.db.raw.exec("UPDATE drive_transfer_items SET status='failed'");
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "completed_with_errors");
  assert.ok(h.run().completed_at);
  const before = h.run();
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.deepEqual(h.run(), before);
});
test("finalization cannot use stale failure totals after an item becomes active", async (t) => {
  const h = await partHarness(t);
  h.db.raw.exec("UPDATE drive_transfer_items SET status='failed'");
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("SET status = 'completed_with_errors'"))
      h.db.raw.exec("UPDATE drive_transfer_items SET status='waiting'");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "running");
  assert.equal(h.run().completed_at, null);
});
test("finalization cannot use stale archive totals after an item fails", async (t) => {
  const h = await finalRunHarness(t);
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("SET status = 'completed',"))
      h.db.raw.exec("UPDATE drive_transfer_items SET status='failed' WHERE id='item_fixture'");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "running");
  assert.equal(h.run().completed_at, null);
});
test("finalization preserves a pause issued before its terminal write", async (t) => {
  const h = await finalRunHarness(t);
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("SET status = 'completed',"))
      h.db.raw.exec("UPDATE drive_transfer_runs SET status='paused',version=version+1");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "paused");
  assert.equal(h.run().completed_at, null);
  assert.equal(h.run().version, 2);
});

async function archivedHarness(t, processingStatus = "queued") {
  const h = await identityHarness(t);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  h.db.raw.exec(
    "UPDATE official_channel_media SET archive_asset_id='asset_fixture' WHERE id='media_fixture'",
  );
  insert(h.db.raw, "media_processing_jobs", {
    id: "processing_fixture",
    organization_id: "org_tngo",
    asset_id: "asset_fixture",
    job_type: "adaptive_package",
    status: processingStatus,
  });
  return h;
}
test("attached archive reconciliation preserves blocked rights and private archival states", async (t) => {
  for (const processingStatus of ["blocked_rights", "queued"]) {
    const h = await archivedHarness(t, processingStatus);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(
      item(h).status,
      processingStatus === "blocked_rights" ? "rights_hold" : "archived_private",
    );
    assert.equal(item(h).retryable, 0);
    assert.equal(item(h).hashed_bytes, 100);
    assert.equal(mediaRow(h).release_status, "draft_only");
    assert.equal(mediaRow(h).automatic_publish, 0);
  }
});
test("attached archive reconciliation rejects missing or conflicting asset hashes", async (t) => {
  for (const digest of [null, "c".repeat(64)]) {
    const h = await archivedHarness(t);
    h.db.raw.prepare("UPDATE media_assets SET sha256=?").run(digest);
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(item(h).status, "failed");
    assert.equal(item(h).last_error_code, "ARCHIVE_FULL_HASH_MISMATCH");
  }
});
test("attached archive must be the same asset as the verified upload", async (t) => {
  const h = await archivedHarness(t);
  insert(h.db.raw, "media_assets", {
    id: "other_asset",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "archive_validated",
    archive_provider: "r2_owned",
    sha256: "c".repeat(64),
  });
  h.db.raw.exec(
    "UPDATE official_channel_media SET archive_asset_id='other_asset' WHERE id='media_fixture'",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).retryable, 0);
});
test("attached archive rechecks asset identity at checkpoint write", async (t) => {
  const h = await archivedHarness(t);
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("hashed_parts = COALESCE"))
      h.db.raw.prepare("UPDATE media_assets SET sha256=?").run("c".repeat(64));
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
});
test("attached archive losing its lease preserves the newer claim", async (t) => {
  const h = await archivedHarness(t);
  const prepare = h.db.prepare.bind(h.db),
    before = h.run();
  h.db.prepare = (sql) => {
    if (sql.includes("hashed_parts = COALESCE"))
      h.db.raw.exec("UPDATE drive_transfer_items SET lease_token='new-owner'");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "verifying");
  assert.equal(item(h).lease_token, "new-owner");
  assert.deepEqual(h.run(), before);
});
test("attached archive checkpoint write failure retains evidence for retry", async (t) => {
  const h = await archivedHarness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_archived BEFORE UPDATE ON drive_transfer_items WHEN NEW.status='archived_private' BEGIN SELECT RAISE(ABORT,'fixture write failure'); END",
  );
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(item(h).status, "failed");
  assert.equal(item(h).sha256, "b".repeat(64));
  assert.equal(item(h).hashed_bytes, 100);
});

test("advance preflight barrier refuses unpinned or failed-before-upload items", async (t) => {
  for (const itemStatus of ["preflighted", "failed"]) {
    const h = await harness(t, { itemStatus });
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.equal(h.run().status, "completed_with_errors");
    assert.equal(h.run().version, 2);
    assert.equal(item(h).upload_id, null);
    assert.equal(item(h).lease_token, null);
    const before = h.run();
    assert.equal((await h.post({ action: "advance" })).status, 200);
    assert.deepEqual(h.run(), before);
  }
});
test("advance preflight barrier allows pending metadata checks without initializing uploads", async (t) => {
  const h = await preflightHarness(t);
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "running");
  assert.equal(item(h).status, "preflighted");
  assert.equal(item(h).upload_id, null);
});
test("advance preflight barrier rechecks pending items at the terminal write", async (t) => {
  const h = await harness(t, { itemStatus: "failed" });
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("SET status = 'completed_with_errors'"))
      h.db.raw.exec("UPDATE drive_transfer_items SET status='waiting'");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "running");
  assert.equal(h.run().version, 1);
  assert.equal(h.run().completed_at, null);
});
test("advance preflight barrier respects a concurrent pause", async (t) => {
  const h = await harness(t, { itemStatus: "failed" });
  const prepare = h.db.prepare.bind(h.db);
  h.db.prepare = (sql) => {
    if (sql.includes("SET status = 'completed_with_errors'"))
      h.db.raw.exec("UPDATE drive_transfer_runs SET status='paused',version=version+1");
    return prepare(sql);
  };
  assert.equal((await h.post({ action: "advance" })).status, 200);
  assert.equal(h.run().status, "paused");
  assert.equal(h.run().version, 2);
  assert.equal(h.run().completed_at, null);
});
