import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, unlink, mkdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { broadcastCaptureFixture } from "./support/broadcast-capture-fixture.mjs";

test("actual spool bytes reconcile into immutable current-event receipts without provider claims", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim(),
    spool = await f.spool(claim);
  assert.equal(claim.forwardingAuthorized, false);
  const final = await f.all(claim);
  assert.equal(final.status, "source_eof");
  assert.equal(final.retainedBytes, spool.data.length);
  assert.equal(final.localSinkAcknowledgedBytes, spool.data.length);
  assert.equal(final.receiptHeadSha256, spool.receipt.receiptHeadSha256);
  assert.equal(f.count(), spool.rows.length);
  assert.equal(final.providerDeliveryVerified, false);
  assert.equal(final.broadcastCoverage, "unverified");
  if (process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE) {
    await mkdir(process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE, { recursive: true });
    await writeFile(
      path.join(process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE, "actual-spool-ledger.json"),
      JSON.stringify(
        {
          syntheticFixture: true,
          actualPythonSpool: true,
          actualPrivateFilesystemAdapter: true,
          actualMigratedSQLite: true,
          inputBytes: spool.data.length,
          pythonReceipt: spool.receipt,
          coordinatorReceipt: final,
          immutableReceiptRows: f.count(),
          realRtmpsIngress: false,
          realProviderDelivery: false,
        },
        null,
        2,
      ) + "\n",
    );
  }
  assert.ok(!JSON.stringify(final).includes("SYNTHETIC_PRIVATE_KEY"));
  for (const sql of [
    "UPDATE broadcast_capture_receipts SET body_json='{}'",
    "DELETE FROM broadcast_capture_receipts",
    "UPDATE broadcast_capture_sessions SET provider_input_id='" +
      "b".repeat(32) +
      "',version=version+1",
    "DELETE FROM broadcast_capture_sessions",
  ])
    assert.throws(() => f.raw.exec(sql), /immutable|retained|mismatch/);
});

test("claim replay and concurrent attempts retain one session with no implicit forwarding or renewed lease", async (t) => {
  const f = await broadcastCaptureFixture(t);
  const [a, b] = await Promise.all([f.claim(), f.claim()]);
  assert.equal(a.sessionId, b.sessionId);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM broadcast_capture_sessions").get().n, 1);
  const old = a.leaseUntil;
  f.controls.now += 30_000;
  assert.equal((await f.claim()).leaseUntil, old);
  await assert.rejects(
    f.coordinator.claim({ ...f.input, idempotencyKey: "capture_second_attempt" }),
    /CAPTURE_CLAIM_CONFLICT/,
  );
  await assert.rejects(
    f.coordinator.claim({ ...f.input, container: "video/mp2t" }),
    /CAPTURE_IDEMPOTENCY_CONFLICT/,
  );
});

test("live heartbeat requires exact version and advances legitimate start-to-forwarding event transition", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  f.raw.exec(
    "UPDATE broadcast_operation_claims SET outcome_status='completed' WHERE id='" + f.claimId + "'",
  );
  f.changeEvent(
    "status='forwarding',active_operation_key=NULL,active_operation_action=NULL,active_operation_from_version=NULL",
  );
  await assert.rejects(f.coordinator.heartbeat(f.mutation(claim)), /CAPTURE_CURRENT_BINDING_LOST/);
  f.controls.now += 10_000;
  const next = await f.coordinator.heartbeat({ ...f.mutation(claim), eventVersion: 3 });
  assert.equal(next.version, 2);
  assert.equal(next.eventVersion, 3);
  assert.ok(next.leaseUntil > claim.leaseUntil);
  await assert.rejects(
    f.coordinator.heartbeat({ ...f.mutation(claim), eventVersion: 3 }),
    /CAPTURE_SESSION_STALE/,
  );
});

test("expired leases never silently reacquire or authorize new receipts", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  f.controls.now += 60_001;
  await assert.rejects(f.coordinator.heartbeat(f.mutation(claim)), /CAPTURE_CURRENT_BINDING_LOST/);
  await assert.rejects(f.accept(claim, 1), /CAPTURE_CURRENT_BINDING_LOST/);
  assert.equal(f.count(), 0);
  assert.equal((await f.claim()).forwardingAuthorized, false);
  const recovery = await f.all(claim, true);
  assert.equal(recovery.status, "source_eof");
  assert.equal(recovery.forwardingAuthorized, false);
});

for (const [name, mutate] of [
  [
    "stopped event",
    (f) => f.changeEvent("status='stopped',active_operation_key=NULL,active_operation_action=NULL"),
  ],
  ["provider input change", (f) => f.changeEvent("cloudflare_input_id='" + "b".repeat(32) + "'")],
  [
    "revoked secret",
    (f) =>
      f.raw
        .prepare(
          "UPDATE channel_secret_versions SET destroyed_at='now',destroyed_by='fixture',destruction_reason='fixture revoke',ciphertext=NULL,kdf_salt=NULL,iv=NULL WHERE id=?",
        )
        .run(f.secretId),
  ],
  [
    "changed start claim",
    (f) =>
      f.raw
        .prepare("UPDATE broadcast_operation_claims SET request_sha256=? WHERE id=?")
        .run("d".repeat(64), f.claimId),
  ],
  [
    "inactive channel",
    (f) =>
      f.raw.exec("UPDATE channels SET publishing_status='draft' WHERE id='channel_tngo_originals'"),
  ],
  [
    "owner revoked",
    (f) =>
      f.raw.exec(
        "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
      ),
  ],
]) {
  test("live capture rejects " + name + " before storage acceptance", async (t) => {
    const f = await broadcastCaptureFixture(t),
      claim = await f.claim();
    await f.spool(claim);
    mutate(f);
    await assert.rejects(f.accept(claim, 1), /CAPTURE_CURRENT_BINDING_LOST|CAPTURE_OWNER_REQUIRED/);
    assert.equal(f.count(), 0);
  });
}

test("post-read current-event and owner races leave no new receipt or counters", async (t) => {
  for (const scenario of ["event", "owner", "identity"]) {
    const f = await broadcastCaptureFixture(t),
      claim = await f.claim();
    await f.spool(claim);
    const first = await f.accept(claim, 1);
    f.controls.onSegment = () => {
      if (scenario === "event")
        f.changeEvent("status='stopped',active_operation_key=NULL,active_operation_action=NULL");
      else if (scenario === "owner")
        f.raw.exec(
          "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
        );
      else f.controls.actor = null;
    };
    await assert.rejects(f.accept(first, 2), /CAPTURE_SESSION_STALE|CAPTURE_OWNER_REQUIRED/);
    assert.equal(f.count(), 1);
    assert.equal(
      f.raw.prepare("SELECT retained_bytes FROM broadcast_capture_sessions").get().retained_bytes,
      0,
    );
  }
});

test("missing or substituted retained bytes cannot satisfy an original receipt", async (t) => {
  for (const missing of [false, true]) {
    const f = await broadcastCaptureFixture(t),
      claim = await f.claim();
    await f.spool(claim);
    const first = await f.accept(claim, 1);
    const file = path.join(f.directory, claim.sessionId, "segments/00000001.bin");
    if (missing) await unlink(file);
    else await writeFile(file, Buffer.alloc(1024 * 1024, 0x77));
    await assert.rejects(f.accept(first, 2), /CHECKSUM_MISMATCH|SEGMENT_UNAVAILABLE/);
    assert.equal(f.count(), 1);
  }
});

test("lost acknowledgement and concurrent receipt races never duplicate progress", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  f.controls.lostAcknowledgement = true;
  await assert.rejects(f.accept(claim, 1), /CAPTURE_RECEIPT_NOT_COMMITTED/);
  assert.equal(f.count(), 1);
  const replay = await f.accept(claim, 1);
  assert.equal(replay.replayed, true);
  assert.equal(replay.forwardingAuthorized, false);
  const race = await Promise.allSettled([f.accept(replay, 2), f.accept(replay, 2)]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.count(), 2);
  const current = await f.coordinator.inspect(claim.sessionId);
  const secondReplay = await f.accept(current, 2);
  assert.equal(secondReplay.replayed, true);
  const final = await f.all(current);
  const footer = f.raw
    .prepare("SELECT * FROM broadcast_capture_receipts ORDER BY receipt_index DESC LIMIT 1")
    .get();
  const terminalReplay = await f.coordinator.acceptReceipt({
    sessionId: claim.sessionId,
    version: footer.session_version,
    eventVersion: footer.event_version,
    receiptIndex: footer.receipt_index,
  });
  assert.equal(terminalReplay.status, final.status);
  assert.equal(terminalReplay.replayed, true);
});

test("trigger failure atomically rolls back receipt and session advancement", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  f.raw.exec(
    "CREATE TRIGGER fail_capture_progress BEFORE UPDATE ON broadcast_capture_sessions BEGIN SELECT RAISE(ABORT,'inert fault'); END;",
  );
  await assert.rejects(f.accept(claim, 1), /CAPTURE_RECEIPT_NOT_COMMITTED/);
  assert.equal(f.count(), 0);
  assert.equal((await f.coordinator.inspect(claim.sessionId)).version, 1);
  f.raw.exec("DROP TRIGGER fail_capture_progress");
  assert.equal((await f.accept(claim, 1)).receiptIndex, 1);
});

test("recovering a stopped event stores only verified prefix and cannot restore live authority", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim(),
    spool = await f.spool(claim);
  f.changeEvent("status='stopped',active_operation_key=NULL,active_operation_action=NULL");
  let current = await f.accept(claim, 1, true);
  assert.equal(current.status, "interrupted");
  current = await f.accept(current, 2, true);
  assert.equal(current.retainedBytes, 1024 * 1024);
  assert.equal(current.localSinkAcknowledgedBytes, 0);
  assert.equal(current.status, "interrupted");
  assert.equal(current.forwardingAuthorized, false);
  await assert.rejects(
    f.coordinator.heartbeat(f.mutation(current)),
    /CAPTURE_CURRENT_BINDING_LOST/,
  );
  current = await f.all(current, true);
  assert.equal(current.receiptHeadSha256, spool.receipt.receiptHeadSha256);
  assert.equal(current.broadcastCoverage, "unverified");
});

test("actual owner request guard rejects signed-out, cross-origin, nonowner and foreign organization", async (t) => {
  const f = await broadcastCaptureFixture(t);
  const bad = f.helper.broadcastCaptureForRequest(
    new Request("https://tngo.tv/fixture", {
      method: "POST",
      headers: { origin: "https://foreign.test" },
    }),
    f.storage,
  );
  await assert.rejects(bad.claim(f.input), /CAPTURE_OWNER_REQUIRED/);
  for (const change of [
    () => (f.controls.actor = null),
    () => {
      f.controls.actor = f.owner;
      f.controls.allowed = false;
    },
    () => {
      f.controls.allowed = true;
      f.controls.organizationId = "org_other";
    },
  ]) {
    change();
    await assert.rejects(f.claim(), /CAPTURE_OWNER_REQUIRED/);
  }
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM broadcast_capture_sessions").get().n, 0);
});

test("receipt chain mismatch, reordering and contradictory same-index replay fail", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  await assert.rejects(f.accept(claim, 2), /CAPTURE_RECEIPT_CONFLICT/);
  const current = await f.accept(claim, 1);
  const file = path.join(f.directory, claim.sessionId, "receipts.jsonl");
  const original = await readFile(file, "utf8");
  await writeFile(file, original.replace("capture_started", "capture_invalid"));
  await assert.rejects(f.accept(current, 1), /CAPTURE_RECEIPT_INVALID/);
  assert.equal(f.count(), 1);
});

test("recovery retains interrupted history and arbitrary direct counter changes reject", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  const interrupted = await f.coordinator.interrupt(f.mutation(claim));
  assert.equal(interrupted.status, "interrupted");
  assert.throws(
    () => f.raw.exec("UPDATE broadcast_capture_sessions SET retained_bytes=123,version=version+1"),
    /progress or version/,
  );
  await assert.rejects(f.accept(interrupted, 1), /CAPTURE_CURRENT_BINDING_LOST/);
  assert.equal((await f.accept(interrupted, 1, true)).status, "interrupted");
});

test("actual private spool recovery accepts a truncated final line only as an ambiguous verified prefix", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  const file = path.join(f.directory, claim.sessionId, "receipts.jsonl"),
    lines = (await readFile(file, "utf8")).split(/(?<=\n)/);
  await writeFile(file, lines.slice(0, 2).join("") + lines[2].slice(0, 47));
  f.changeEvent("status='stopped',active_operation_key=NULL,active_operation_action=NULL");
  const result = await f.coordinator.recoverAvailablePrefix(f.mutation(claim));
  assert.equal(result.receiptIndex, 2);
  assert.equal(result.retainedBytes, 1024 * 1024);
  assert.equal(result.localSinkAcknowledgedBytes, 0);
  assert.equal(result.status, "interrupted");
  assert.equal(result.uncommittedJournalTail, true);
  assert.equal(result.forwardingOutcome, "ambiguous");
  assert.equal(result.forwardingAuthorized, false);
  assert.equal(result.broadcastCoverage, "unverified");
  assert.equal(f.count(), 2);
  if (process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE) {
    await mkdir(process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE, { recursive: true });
    await writeFile(
      path.join(process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE, "truncated-journal-recovery.json"),
      JSON.stringify(
        {
          syntheticFixture: true,
          actualPrivateFilesystemAdapter: true,
          result,
          immutableReceiptRows: f.count(),
        },
        null,
        2,
      ) + "\n",
    );
  }
});

test("recovery never hides complete corrupt entries or trailing data after an EOF footer", async (t) => {
  for (const kind of ["complete-corruption", "tail-after-footer"]) {
    const f = await broadcastCaptureFixture(t),
      claim = await f.claim();
    await f.spool(claim);
    const file = path.join(f.directory, claim.sessionId, "receipts.jsonl"),
      original = await readFile(file, "utf8");
    const lines = original.split(/(?<=\n)/);
    await writeFile(
      file,
      kind === "complete-corruption"
        ? lines.slice(0, 2).join("") + "{}\n"
        : original + "unfinished",
    );
    await assert.rejects(
      f.coordinator.recoverAvailablePrefix(f.mutation(claim)),
      /CAPTURE_RECEIPT_INVALID|CAPTURE_RECEIPT_CLOSED/,
    );
    assert.equal(f.count(), kind === "complete-corruption" ? 2 : 0);
  }
});

test("exact receipt replay rehashes retained data instead of trusting prior successful verification", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  const first = await f.accept(claim, 1),
    second = await f.accept(first, 2);
  await writeFile(
    path.join(f.directory, claim.sessionId, "segments/00000001.bin"),
    Buffer.alloc(1024 * 1024, 0x44),
  );
  await assert.rejects(f.accept(second, 2), /CAPTURE_SEGMENT_CHECKSUM_MISMATCH/);
  assert.equal(f.count(), 2);
  assert.equal((await f.coordinator.inspect(claim.sessionId)).version, second.version);
});

test("actual spool reader rejects symlinks and substituted session context without exporting paths", async (t) => {
  for (const kind of ["context", "symlink"]) {
    const f = await broadcastCaptureFixture(t),
      claim = await f.claim();
    await f.spool(claim);
    const context = path.join(f.directory, claim.sessionId, "context.json");
    if (kind === "context")
      await writeFile(context, JSON.stringify({ ...claim.context, eventId: "foreign_event" }));
    else {
      const { rename, symlink } = await import("node:fs/promises");
      await rename(context, context + ".saved");
      await symlink(context + ".saved", context);
    }
    await assert.rejects(
      f.accept(claim, 1),
      (error) => error.message === "CAPTURE_RECEIPT_UNAVAILABLE",
    );
    assert.equal(f.count(), 0);
  }
});

test("lease expiry after byte read and membership revocation at final SQL both fail atomically", async (t) => {
  for (const kind of ["expiry", "sql-owner"]) {
    const f = await broadcastCaptureFixture(t),
      claim = await f.claim();
    await f.spool(claim);
    const first = await f.accept(claim, 1);
    if (kind === "expiry")
      f.controls.onSegment = () => {
        f.controls.now += 60_001;
      };
    else
      f.controls.beforeRun = () =>
        f.raw.exec(
          "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
        );
    await assert.rejects(f.accept(first, 2), /CAPTURE_SESSION_STALE|CAPTURE_RECEIPT_NOT_COMMITTED/);
    assert.equal(f.count(), 1);
  }
});

test("changed claim version and forged digest cannot be substituted for the exact start operation", async (t) => {
  const f = await broadcastCaptureFixture(t);
  f.raw
    .prepare("UPDATE broadcast_operation_claims SET request_sha256=? WHERE id=?")
    .run("f".repeat(64), f.claimId);
  await assert.rejects(f.claim(), /CAPTURE_START_CLAIM_INVALID/);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM broadcast_capture_sessions").get().n, 0);
  const g = await broadcastCaptureFixture(t),
    claim = await g.claim();
  await g.spool(claim);
  g.raw
    .prepare("UPDATE broadcast_operation_claims SET expected_event_version=2 WHERE id=?")
    .run(g.claimId);
  await assert.rejects(g.accept(claim, 1), /CAPTURE_CURRENT_BINDING_LOST/);
  assert.equal(g.count(), 0);
});

test("recovery can reverify a mixed event-version journal after a valid live transition", async (t) => {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  await f.spool(claim);
  const first = await f.accept(claim, 1);
  f.raw
    .prepare("UPDATE broadcast_operation_claims SET outcome_status='completed' WHERE id=?")
    .run(f.claimId);
  f.changeEvent("status='forwarding',active_operation_key=NULL,active_operation_action=NULL");
  const moved = await f.coordinator.heartbeat({ ...f.mutation(first), eventVersion: 3 });
  const second = await f.accept(moved, 2);
  f.changeEvent("status='stopped'");
  const result = await f.coordinator.recoverAvailablePrefix(f.mutation(second));
  assert.equal(result.status, "source_eof");
  assert.equal(result.receiptIndex, 6);
  assert.equal(result.forwardingAuthorized, false);
});

test("0062 additive migration preserves existing broadcast rows, secrets, schema and foreign keys", async (t) => {
  const f = await broadcastCaptureFixture(t, { deferCaptureMigration: true });
  assert.deepEqual(f.upgrade.after, f.upgrade.before);
  if (process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE) {
    await mkdir(process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE, { recursive: true });
    await writeFile(
      path.join(process.env.TNGO_CAPTURE_COORDINATOR_EVIDENCE, "upgrade-preservation.json"),
      JSON.stringify(
        {
          beforeAfterExact: true,
          tables: Object.keys(f.upgrade.before),
          rows: Object.values(f.upgrade.before).reduce((n, t) => n + t.rows.length, 0),
          foreignKeyViolations: 0,
          integrity: "ok",
          liveMigrationApplied: false,
        },
        null,
        2,
      ) + "\n",
    );
  }
  assert.deepEqual(f.raw.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(f.raw.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  const result = await f.claim();
  assert.equal(result.version, 1);
});

test("ingest secret expiry rejects both new reservations and an otherwise live lease", async (t) => {
  const expired = await broadcastCaptureFixture(t, {
    secretExpiresAt: new Date(Date.now() - 1000).toISOString(),
  });
  await assert.rejects(expired.claim(), /CAPTURE_CLAIM_CONFLICT/);
  const f = await broadcastCaptureFixture(t, {
    secretExpiresAt: new Date(Date.now() + 10_000).toISOString(),
  });
  const claim = await f.claim();
  await f.spool(claim);
  f.controls.now += 11_000;
  await assert.rejects(f.accept(claim, 1), /CAPTURE_CURRENT_BINDING_LOST/);
  assert.equal(f.count(), 0);
});

test("claim mutation-time owner revocation and client-selected scope fields never create a session", async (t) => {
  const f = await broadcastCaptureFixture(t);
  await assert.rejects(
    f.coordinator.claim({ ...f.input, organizationId: "foreign" }),
    /CAPTURE_CLAIM_INVALID/,
  );
  f.controls.beforeRun = () =>
    f.raw.exec(
      "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
    );
  await assert.rejects(f.claim(), /CAPTURE_CLAIM_CONFLICT/);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM broadcast_capture_sessions").get().n, 0);
});

test("a new start operation cannot acquire a second active capture until the old attempt is explicitly interrupted", async (t) => {
  const f = await broadcastCaptureFixture(t),
    old = await f.claim();
  const nextClaim = "broadcast_claim_next_fixture",
    key = "capture_start_next_fixture";
  f.raw
    .prepare(
      "INSERT INTO broadcast_operation_claims(id,idempotency_key,organization_id,event_id,action,expected_event_version,request_sha256,outcome_status,created_by,created_at) VALUES (?,?,'org_tngo',?,'start',2,?,'claimed',?,'now')",
    )
    .run(
      nextClaim,
      key,
      f.eventId,
      createHash("sha256")
        .update(JSON.stringify({ eventId: f.eventId, action: "start", expectedVersion: 2 }))
        .digest("hex"),
      f.owner,
    );
  f.changeEvent("active_operation_key='" + key + "',active_operation_from_version=2");
  const input = {
    ...f.input,
    eventVersion: 3,
    startClaimId: nextClaim,
    idempotencyKey: "capture_claim_next_fixture",
  };
  await assert.rejects(f.coordinator.claim(input), /CAPTURE_CLAIM_CONFLICT/);
  await f.coordinator.interrupt(f.mutation(old));
  const next = await f.coordinator.claim(input);
  assert.notEqual(next.sessionId, old.sessionId);
  assert.equal(next.forwardingAuthorized, false);
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) AS n FROM broadcast_capture_sessions WHERE status IN ('reserved','capturing')",
      )
      .get().n,
    1,
  );
});
