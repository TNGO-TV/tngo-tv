import assert from "node:assert/strict";
import test from "node:test";
import { captureBridgeFixture } from "./support/broadcast-capture-bridge-fixture.mjs";

async function readyFixture(t) {
  const f = await captureBridgeFixture(t, { control: true });
  await f.spool(f.claim, { data: Buffer.from("exact retained original before start") });
  let state = await f.client.acceptReceipt({ ...f.mutation(f.claim), receiptIndex: 1 });
  // Upload via actual endpoint without automatically invoking client ready.
  const session = f.raw
    .prepare("SELECT * FROM broadcast_capture_sessions WHERE id=?")
    .get(f.claim.sessionId);
  const receipt = await f.storage.readReceipt(session, 2),
    body = JSON.parse(receipt),
    segment = await f.storage.readSegment(session, body.file);
  const response = await f.post({
    action: "receipt",
    ...f.mutation(state),
    receiptIndex: 2,
    receipt: receipt.toString("base64"),
    segment: segment.toString("base64"),
  });
  assert.equal(response.status, 200);
  state = await response.json();
  return {
    ...f,
    state,
    ready: () =>
      f.post({ action: "ready", sessionId: f.claim.sessionId, eventVersion: state.eventVersion }),
  };
}
test("concurrent ready, completed replay and lost-response retry enable provider exactly once", async (t) => {
  const f = await readyFixture(t);
  let release, entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  f.provider.beforeStart = () => {
    entered();
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const first = f.ready();
  await started;
  const racing = await f.ready();
  assert.equal(racing.status, 409);
  assert.deepEqual(f.providerCalls, ["start"]);
  release();
  const response = await first;
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_control_attempts").get().status,
    "completed",
  );
  // Original old-event retry is stale and cannot start again.
  assert.equal((await f.ready()).status, 409);
  assert.equal(
    (
      await f.post({
        action: "ready",
        sessionId: f.claim.sessionId,
        eventVersion: state.eventVersion,
      })
    ).status,
    200,
  );
  assert.deepEqual(f.providerCalls, ["start"]);
});
for (const failure of ["revocation", "changed-event", "secret-destroyed", "provider-failed"]) {
  test(`start ${failure} after durable attempt disables provider and records uncertainty`, async (t) => {
    const f = await readyFixture(t);
    f.provider.beforeStart = async () => {
      if (failure === "revocation")
        f.raw.exec("UPDATE organization_memberships SET status='revoked'");
      if (failure === "changed-event") f.changeEvent("status='error'");
      if (failure === "secret-destroyed")
        f.raw
          .prepare("UPDATE channel_secret_versions SET destroyed_at='now' WHERE id=?")
          .run(f.secretId);
    };
    f.provider.failStart = failure === "provider-failed";
    assert.equal((await f.ready()).status, 409);
    assert.deepEqual(f.providerCalls, ["start", "stop"]);
    assert.equal(
      f.raw.prepare("SELECT status FROM broadcast_capture_control_attempts").get().status,
      "uncertain",
    );
    assert.equal((await f.ready()).status, 409);
    assert.deepEqual(f.providerCalls, ["start", "stop"]);
    assert.ok([...f.objects.keys()].some((k) => k.endsWith("segments/00000001.bin")));
    if (failure === "provider-failed") {
      assert.equal(
        f.raw.prepare("SELECT active_operation_key FROM broadcast_destinations").get()
          .active_operation_key,
        null,
      );
      const { version } = f.raw.prepare("SELECT version FROM broadcast_events").get();
      const response = await f.ownerRoute.POST(
        new Request("https://tngo.tv/api/studio/broadcasts/" + f.eventId, {
          method: "POST",
          headers: { origin: "https://tngo.tv", "content-type": "application/json" },
          body: JSON.stringify({
            action: "reconcile",
            version,
            idempotencyKey: "failed_start_reconcile",
          }),
        }),
        { params: Promise.resolve({ eventId: f.eventId }) },
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).event.status, "stopped");
    }
  });
}
test("pending crash marker cannot be replayed and current owner can stop before input", async (t) => {
  const f = await captureBridgeFixture(t, { control: true });
  const listed = await f.collection.GET(new Request("https://tngo.tv/api/studio/broadcasts"));
  const projection = await listed.json();
  assert.equal(projection.events[0].captureQueued, 1);
  assert.doesNotMatch(
    JSON.stringify(projection),
    /SYNTHETIC_PRIVATE_KEY|ciphertext|capture-secret-fixture/,
  );
  const stopped = await f.controlHelpers.stopQueuedBroadcastCapture(
    { db: f.db, bucket: f.env.BUCKET, actor: f.owner },
    { eventId: f.eventId, version: 2, key: "stop_before_input_key", digest: "f".repeat(64) },
  );
  assert.equal(stopped.event.status, "stopped");
  assert.deepEqual(f.providerCalls, ["stop"]);
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_sessions").get().status,
    "interrupted",
  );
  assert.equal(f.raw.prepare("SELECT status FROM broadcast_events").get().status, "stopped");
  assert.equal(
    (
      await f.controlHelpers.pendingBroadcastCapture({
        db: f.db,
        bucket: f.env.BUCKET,
        actor: f.owner,
      })
    ).reservation,
    null,
  );
  await assert.rejects(
    f.controlHelpers.stopQueuedBroadcastCapture(
      { db: f.db, bucket: f.env.BUCKET, actor: f.owner },
      { eventId: f.eventId, version: 2, key: "late_stop_before_input", digest: "e".repeat(64) },
    ),
  );
});
test("durable pending attempt blocks a restart after an unknown provider outcome", async (t) => {
  const f = await readyFixture(t),
    session = f.raw.prepare("SELECT * FROM broadcast_capture_sessions").get();
  f.raw
    .prepare(
      "INSERT INTO broadcast_capture_control_attempts (session_id,event_id,start_claim_id,event_version,receipt_index,receipt_sha256,initiated_by,status,created_at) VALUES (?,?,?,?,?,?,?,'pending',?)",
    )
    .run(
      session.id,
      session.event_id,
      session.start_claim_id,
      2,
      session.last_receipt_index,
      session.receipt_head_sha256,
      f.owner,
      new Date().toISOString(),
    );
  assert.equal((await f.ready()).status, 409);
  assert.deepEqual(f.providerCalls, []);
  assert.throws(() => f.raw.exec("DELETE FROM broadcast_capture_control_attempts"), /retained/);
});

test("provider credential is unavailable before custody and rechecks authority after secret read", async (t) => {
  const f = await readyFixture(t);
  const value = { action: "secret", sessionId: f.claim.sessionId, eventVersion: 2 };
  const allowed = await f.post(value);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("cache-control"), "private, no-store");
  assert.equal((await allowed.json()).secret.streamKey, "synthetic_private_key_only");
  f.provider.beforeSecret = async () =>
    f.raw.exec("UPDATE organization_memberships SET status='revoked'");
  assert.equal((await f.post(value)).status, 409);
  const before = await captureBridgeFixture(t, { control: true });
  assert.equal(
    (await before.post({ action: "secret", sessionId: before.claim.sessionId, eventVersion: 2 }))
      .status,
    409,
  );
});

test("failed uncertainty journal write still compensates provider and keeps pending attempt non-replayable", async (t) => {
  const f = await readyFixture(t);
  f.provider.failStart = true;
  const prepare = f.db.prepare;
  f.db.prepare = (sql) => {
    if (sql.startsWith("UPDATE broadcast_capture_control_attempts SET status='uncertain'"))
      return {
        bind: () => ({
          run: async () => {
            throw Error("synthetic journal outage");
          },
        }),
      };
    return prepare(sql);
  };
  assert.equal((await f.ready()).status, 409);
  assert.deepEqual(f.providerCalls, ["start", "stop"]);
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_control_attempts").get().status,
    "pending",
  );
  assert.equal(f.raw.prepare("SELECT status FROM broadcast_events").get().status, "stop_pending");
});

test("recovery rechecks every original across the start version transition and never re-enables delivery", async (t) => {
  const f = await readyFixture(t);
  assert.equal((await f.ready()).status, 200);
  const current = await f.client.inspect(f.claim.sessionId);
  await f.client.interrupt(f.mutation(current));
  const recovered = await f.client.recoverAvailablePrefix(
    f.mutation(await f.client.inspect(f.claim.sessionId)),
  );
  assert.equal(recovered.forwardingAuthorized, false);
  assert.deepEqual(f.providerCalls, ["start"]);
  const key = [...f.objects.keys()].find((k) => k.endsWith("segments/00000001.bin"));
  f.objects.set(key, Buffer.from("corruption"));
  await assert.rejects(
    f.client.recoverAvailablePrefix(f.mutation(recovered)),
    /CAPTURE_CLIENT_UNAVAILABLE/,
  );
  assert.deepEqual(f.providerCalls, ["start"]);
});
