import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { broadcastCaptureFixture } from "./support/broadcast-capture-fixture.mjs";
import {
  createBroadcastIngressAuthority,
  broadcastIngressConfiguration,
} from "../scripts/lib/broadcast-ingress-authority.mjs";
async function setup(t, options = {}) {
  const f = await broadcastCaptureFixture(t, options),
    claim = await f.claim();
  const secret = "synthetic-publisher-" + "a".repeat(40),
    readerPassword = "synthetic-reader-" + "b".repeat(40);
  let beforeVerify = null;
  const auth = createBroadcastIngressAuthority({
    claim,
    coordinator: f.coordinator,
    readerPassword,
    verifyPublisherCredential: async (value) => {
      if (beforeVerify) {
        const fn = beforeVerify;
        beforeVerify = null;
        await fn();
      }
      return value === secret;
    },
  });
  const publisher = {
    user: "encoder",
    password: secret,
    token: secret,
    ip: "127.0.0.1",
    action: "publish",
    path: claim.sessionId,
    protocol: "rtmp",
    id: randomUUID(),
    query: "",
    userAgent: "synthetic fixture",
  };
  const reader = {
    ...publisher,
    user: "capture",
    password: readerPassword,
    token: readerPassword,
    action: "read",
    protocol: "rtsp",
    id: randomUUID(),
  };
  return {
    ...f,
    claim,
    secret,
    readerPassword,
    auth,
    publisher,
    reader,
    beforeVerify: (fn) => {
      beforeVerify = fn;
    },
  };
}
test("actual binding authorizes exact RTMPS identity and native password/token fallback without DB mutation", async (t) => {
  const f = await setup(t),
    before = await f.coordinator.inspect(f.claim.sessionId);
  assert.equal(await f.auth.authenticate(f.publisher), true);
  assert.equal(await f.auth.authenticate({ ...f.publisher, token: "" }), true);
  assert.deepEqual(await f.coordinator.inspect(f.claim.sessionId), before);
  assert.doesNotMatch(JSON.stringify(f.auth.snapshot()), /synthetic-publisher|synthetic-reader/);
});
for (const [name, change] of [
  ["wrong path", { path: randomUUID() }],
  ["foreign action", { action: "api" }],
  ["read via publisher", { action: "read" }],
  ["wrong protocol", { protocol: "rtsp" }],
  ["invalid credential", { password: "bad", token: "bad" }],
  ["contradictory token", { token: "different" }],
  ["invalid IP", { ip: "untrusted" }],
  ["malformed ID", { id: "not-a-native-id" }],
  ["unknown authority field", { organizationId: "org_tngo" }],
])
  test("ingress rejects " + name + " without consuming publisher identity", async (t) => {
    const f = await setup(t);
    assert.equal(await f.auth.authenticate({ ...f.publisher, ...change }), false);
    assert.equal(f.auth.snapshot().publisherConnectionId, null);
    assert.equal(await f.auth.authenticate(f.publisher), true);
  });
test("simultaneous valid distinct publishers have exactly one winner and cannot replace it", async (t) => {
  const f = await setup(t),
    values = [f.publisher, { ...f.publisher, id: randomUUID() }];
  const results = await Promise.all(values.map((x) => f.auth.authenticate(x)));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await f.auth.authenticate(values[results.indexOf(false)]), false);
});
test("native RTSP describe and setup IDs use one exact private credential with single-reader listener guard", async (t) => {
  const f = await setup(t);
  assert.equal(await f.auth.authenticate(f.reader), true);
  assert.equal(await f.auth.authenticate({ ...f.reader, id: randomUUID() }), true);
  for (const change of [
    { ip: "203.0.113.4" },
    { password: f.secret, token: f.secret },
    { path: randomUUID() },
    { protocol: "rtmp" },
  ])
    assert.equal(await f.auth.authenticate({ ...f.reader, ...change }), false);
  const config = broadcastIngressConfiguration({
    sessionId: f.claim.sessionId,
    authPort: 18080,
    rtmpsPort: 19360,
    rtspPort: 18554,
    keyFile: "/private/key",
    certificateFile: "/private/cert",
  });
  assert.equal(config.rtmpEncryption, "strict");
  assert.equal(config.pathDefaults.maxReaders, 1);
  assert.equal(config.pathDefaults.overridePublisher, false);
  assert.equal(config.pathDefaults.record, false);
  assert.deepEqual(Object.keys(config.paths), [f.claim.sessionId]);
  assert.equal(config.api, false);
  assert.equal(config.hls, false);
  assert.equal(config.srt, false);
});
test("identity loss during secret verification never grants native ingress", async (t) => {
  const f = await setup(t);
  f.beforeVerify(() => {
    f.controls.allowed = false;
  });
  assert.equal(await f.auth.authenticate(f.publisher), false);
  assert.equal(f.auth.snapshot().publisherConnectionId, null);
});
for (const [name, change] of [
  [
    "owner revocation",
    (f) =>
      f.raw.exec(
        "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
      ),
  ],
  [
    "stopped event",
    (f) => f.changeEvent("status='stopped',active_operation_key=NULL,active_operation_action=NULL"),
  ],
  [
    "expired secret",
    (f) => {
      f.controls.now += 11000;
    },
  ],
  [
    "expired lease",
    (f) => {
      f.controls.now += 60001;
    },
  ],
])
  test("ingress rejects " + name + " for both publisher and private reader", async (t) => {
    const f = await setup(
      t,
      name === "expired secret"
        ? { secretExpiresAt: new Date(Date.now() + 10000).toISOString() }
        : {},
    );
    change(f);
    assert.equal(await f.auth.authenticate(f.publisher), false);
    assert.equal(await f.auth.authenticate(f.reader), false);
  });
test("watchdog observes revoked authority exactly once and closes all future authentication", async (t) => {
  const f = await setup(t);
  let lost = 0;
  const stop = f.auth.watch(
    () => {
      lost++;
    },
    { intervalMs: 10 },
  );
  t.after(stop);
  assert.equal(await f.auth.authenticate(f.publisher), true);
  f.controls.allowed = false;
  const deadline = Date.now() + 1000;
  while (!lost && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(lost, 1);
  assert.equal(f.auth.snapshot().closed, true);
  f.controls.allowed = true;
  assert.equal(await f.auth.authenticate(f.publisher), false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(lost, 1);
});
test("read-only authority tolerates a concurrently completed heartbeat but rejects supplied extra versions", async (t) => {
  const f = await setup(t);
  for (let i = 0; i < 5; i++) {
    const latest = await f.coordinator.inspect(f.claim.sessionId);
    await Promise.all([
      f.coordinator.heartbeat({
        sessionId: latest.sessionId,
        version: latest.version,
        eventVersion: latest.eventVersion,
      }),
      f.auth.current(),
    ]);
  }
  await assert.rejects(
    f.coordinator.validateCurrent({ ...f.mutation(f.claim) }),
    /CAPTURE_VERSION_INVALID/,
  );
});
test("actual private HTTP handler rejects malformed/browser requests and returns no credential diagnostics", async (t) => {
  const f = await setup(t),
    server = createServer(f.auth.handle);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = "http://127.0.0.1:" + server.address().port + "/auth";
  const send = (body, headers = {}, suffix = "") =>
    fetch(url + suffix, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body,
    });
  for (const [body, headers, suffix] of [
    [JSON.stringify(f.publisher), { origin: "https://untrusted.test" }, ""],
    ["{", {}, ""],
    ["x".repeat(4097), {}, ""],
    [JSON.stringify(f.publisher), {}, "?path=foreign"],
    [JSON.stringify(f.publisher), { "content-encoding": "gzip" }, ""],
  ]) {
    const response = await send(body, headers, suffix);
    assert.equal(response.status, 401);
    assert.equal(await response.text(), "");
  }
  const response = await send(JSON.stringify(f.publisher));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
});
