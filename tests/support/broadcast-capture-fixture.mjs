import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { load, insert } from "../helpers/studios-fixture.mjs";
import { createPrivateBroadcastSpoolReader } from "../../scripts/lib/broadcast-capture-spool.mjs";

export async function broadcastCaptureFixture(
  t,
  { deferCaptureMigration = false, secretExpiresAt = null, controlDestination = false } = {},
) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  // The capture migration and the later ones that rebuild its tables run last when deferred.
  const capture = /^(0062|0065|0216)_/;
  const files = (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort();
  for (const file of files) {
    if (deferCaptureMigration && capture.test(file)) continue;
    raw.exec(await readFile(path.join("drizzle", file), "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGo",
        kind: "platform",
      });
  }
  const directory = await mkdtemp(path.join(tmpdir(), "tngo-capture-coordinator-"));
  t.after(async () => {
    raw.close();
    await rm(directory, { recursive: true, force: true });
  });
  const owner = "capture-owner@fixture.test",
    eventId = "broadcast_capture_fixture",
    claimId = "broadcast_claim_fixture",
    secretId = "capture-secret-fixture";
  insert(raw, "organization_memberships", {
    id: "capture-owner-membership",
    organization_id: "org_tngo",
    user_email: owner,
    role: "platform_owner",
    status: "active",
  });
  insert(raw, "channels", {
    id: "channel_tngo_originals",
    organization_id: "org_tngo",
    slug: "tngo-originals",
    name: "TNGo Originals",
    channel_type: "platform",
    publishing_status: "active",
  });
  const destinationId = "broadcast_destination_12345678-1234-4234-8234-123456789012",
    destinationSecret = "destination-secret-fixture";
  if (controlDestination) {
    insert(raw, "broadcast_secret_subjects", {
      id: destinationId,
      organization_id: "org_tngo",
      channel_id: "channel_tngo_originals",
      subject_type: "distribution_destination",
      purpose: "rtmp_stream_key",
      created_by: owner,
    });
    insert(raw, "channel_secret_versions", {
      id: destinationSecret,
      organization_id: "org_tngo",
      channel_id: "channel_tngo_originals",
      subject_type: "distribution_destination",
      subject_id: destinationId,
      purpose: "rtmp_stream_key",
      secret_version: 1,
      algorithm: "AES-256-GCM",
      kdf: "HKDF-SHA-256",
      key_version: 1,
      kdf_salt: "inert",
      iv: "inert",
      aad_sha256: "b".repeat(64),
      ciphertext: "SYNTHETIC",
      created_by: owner,
    });
    insert(raw, "broadcast_destinations", {
      id: destinationId,
      organization_id: "org_tngo",
      channel_id: "channel_tngo_originals",
      provider: "youtube",
      name: "Synthetic destination",
      rtmps_url_redacted: "rtmps://fixture.invalid",
      secret_id: destinationSecret,
      secret_version: 1,
      status: "prepared",
      policy_acknowledged: 1,
      active_event_id: eventId,
      active_operation_key: "capture_start_fixture",
      created_by: owner,
      updated_by: owner,
    });
  }
  insert(raw, "broadcast_events", {
    id: eventId,
    organization_id: "org_tngo",
    channel_id: "channel_tngo_originals",
    title: "Inert capture fixture",
    source_type: "live_encoder",
    destination_ids_json: JSON.stringify(controlDestination ? [destinationId] : []),
    content_policy: "general",
    create_idempotency_key: "capture_fixture_event",
    create_request_sha256: "a".repeat(64),
    created_by: owner,
    updated_by: owner,
  });
  if (controlDestination)
    insert(raw, "broadcast_event_destinations", {
      event_id: eventId,
      destination_id: destinationId,
      destination_version: 1,
      secret_id: destinationSecret,
      secret_version: 1,
      provider_output_id: "fixture_output",
      status: "prepared",
    });
  insert(raw, "channel_secret_versions", {
    id: secretId,
    organization_id: "org_tngo",
    channel_id: "channel_tngo_originals",
    subject_type: "live_event",
    subject_id: eventId,
    purpose: "live_ingest_key",
    secret_version: 1,
    algorithm: "AES-256-GCM",
    kdf: "HKDF-SHA-256",
    key_version: 1,
    kdf_salt: "inert",
    iv: "inert",
    aad_sha256: "b".repeat(64),
    ciphertext: "SYNTHETIC_PRIVATE_KEY_NEVER_EXPOSE",
    expires_at: secretExpiresAt,
    created_by: owner,
  });
  raw
    .prepare(
      "UPDATE broadcast_events SET status='starting'," +
        (deferCaptureMigration ? "cloudflare_input_id" : "provider_input_id") +
        "=?,ingest_secret_id=?,ingest_secret_version=1,active_operation_key='capture_start_fixture',active_operation_action='start',active_operation_from_version=1,version=2 WHERE id=?",
    )
    .run("a".repeat(32), secretId, eventId);
  insert(raw, "broadcast_operation_claims", {
    id: claimId,
    idempotency_key: "capture_start_fixture",
    organization_id: "org_tngo",
    event_id: eventId,
    action: "start",
    expected_event_version: 1,
    request_sha256: createHash("sha256")
      .update(JSON.stringify({ eventId, action: "start", expectedVersion: 1 }))
      .digest("hex"),
    outcome_status: "claimed",
    created_by: owner,
  });
  const preserved = () =>
    Object.fromEntries(
      [
        "broadcast_events",
        "broadcast_operation_claims",
        "channel_secret_versions",
        "channels",
        "organization_memberships",
      ].map((table) => [
        table,
        {
          schema: raw
            .prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name=?")
            .get(table).sql,
          rows: raw.prepare("SELECT * FROM " + table + " ORDER BY rowid").all(),
        },
      ]),
    );
  const before = preserved();
  // 0062 and 0065 are additive and must leave every existing row and table untouched;
  // 0216 then renames the provider columns and rebuilds the capture tables for Mux ids.
  const deferred = deferCaptureMigration ? files.filter((f) => capture.test(f)) : [];
  for (const file of deferred.filter((f) => !f.startsWith("0216_")))
    raw.exec(await readFile(path.join("drizzle", file), "utf8"));
  const upgrade = { before, after: preserved() };
  for (const file of deferred.filter((f) => f.startsWith("0216_")))
    raw.exec(await readFile(path.join("drizzle", file), "utf8"));
  const controls = {
    actor: owner,
    allowed: true,
    organizationId: "org_tngo",
    now: Date.now(),
    beforeRun: null,
    onReceipt: null,
    onSegment: null,
    lostAcknowledgement: false,
  };
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      if (controls.beforeRun) {
        const fn = controls.beforeRun;
        controls.beforeRun = null;
        fn(this.sql);
      }
      const result = {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
      if (
        controls.lostAcknowledgement &&
        this.sql.startsWith("INSERT INTO broadcast_capture_receipts")
      ) {
        controls.lostAcknowledgement = false;
        throw Error("SYNTHETIC_LOST_ACK");
      }
      return result;
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const studio = await load("lib/server/studio.ts", {
    getD1: () => db,
    ownerIdentityAllowed: () => controls.allowed,
    requireActor: () =>
      controls.actor
        ? { actor: controls.actor, response: null }
        : { response: Response.json({}, { status: 401 }) },
    requireSameOrigin: (request) =>
      request.headers.get("origin") === new URL(request.url).origin
        ? null
        : Response.json({}, { status: 403 }),
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
  });
  const helper = await load("lib/server/broadcast-original-capture.ts", {
    getD1: () => db,
    ...cryptoHelpers,
    ...studio,
  });
  const request = new Request("https://tngo.tv/internal-fixture-only", {
    method: "POST",
    headers: { origin: "https://tngo.tv" },
  });
  const actualStorage = createPrivateBroadcastSpoolReader(directory);
  const storage = {
    readJournalBoundary: (session) => actualStorage.readJournalBoundary(session),
    readReceipt: async (session, index) => {
      const data = await actualStorage.readReceipt(session, index);
      if (controls.onReceipt) {
        const fn = controls.onReceipt;
        controls.onReceipt = null;
        await fn();
      }
      return data;
    },
    readSegment: async (session, relative) => {
      assert.match(relative, /^segments\/\d{8}\.bin$/);
      const data = await actualStorage.readSegment(session, relative);
      if (controls.onSegment) {
        const fn = controls.onSegment;
        controls.onSegment = null;
        await fn();
      }
      return data;
    },
  };
  const coordinator = helper.createBroadcastCaptureCoordinator({
    db,
    ...storage,
    now: () => new Date(controls.now),
    authorize: async () => {
      const auth = await studio.requireStudioOwner(request, { sameOrigin: true });
      if (auth.response) throw Error("CAPTURE_OWNER_REQUIRED");
      return { actor: auth.actor, organizationId: controls.organizationId };
    },
  });
  const input = {
    eventId,
    eventVersion: 2,
    startClaimId: claimId,
    container: "video/x-flv",
    idempotencyKey: "capture_claim_fixture_key",
  };
  const claim = () => coordinator.claim({ ...input });
  async function spool(
    session,
    { forward = true, data = Buffer.alloc(1024 * 1024 + 17, 0x5a) } = {},
  ) {
    const contextPath = path.join(directory, session.sessionId + ".context.json");
    await writeFile(contextPath, JSON.stringify(session.context));
    const args = [
      "-B",
      "scripts/capture-broadcast-original.py",
      "capture",
      "--directory",
      path.join(directory, session.sessionId),
      "--context",
      contextPath,
      ...(forward ? ["--forward-stdout"] : []),
    ];
    const result = spawnSync("python3", args, {
      input: data,
      maxBuffer: 4 * 1024 * 1024,
      timeout: 15_000,
    });
    assert.equal(result.status, 0, String(result.stderr));
    assert.deepEqual(result.stdout, forward ? data : Buffer.alloc(0));
    const receipt = JSON.parse(result.stderr.toString());
    return {
      receipt,
      data,
      rows: (await readFile(path.join(directory, session.sessionId, "receipts.jsonl"), "utf8"))
        .trim()
        .split("\n")
        .map(JSON.parse),
    };
  }
  const mutation = (session) => ({
    sessionId: session.sessionId,
    version: session.version,
    eventVersion: session.eventVersion,
  });
  const accept = (session, index, recovery = false) =>
    coordinator[recovery ? "recoverReceipt" : "acceptReceipt"]({
      ...mutation(session),
      receiptIndex: index,
    });
  async function all(session, recovery = false) {
    const lines = (
      await readFile(path.join(directory, session.sessionId, "receipts.jsonl"), "utf8")
    )
      .trim()
      .split("\n");
    let latest = session;
    for (let index = latest.receiptIndex + 1; index <= lines.length; index++)
      latest = await accept(latest, index, recovery);
    return latest;
  }
  const changeEvent = (sql) =>
    raw.exec(
      "UPDATE broadcast_events SET " + sql + ",version=version+1 WHERE id='" + eventId + "'",
    );
  const count = () => raw.prepare("SELECT count(*) AS n FROM broadcast_capture_receipts").get().n;
  return {
    raw,
    db,
    owner,
    eventId,
    claimId,
    secretId,
    controls,
    helper,
    storage,
    request,
    coordinator,
    input,
    claim,
    spool,
    mutation,
    accept,
    all,
    changeEvent,
    count,
    directory,
    upgrade,
  };
}
