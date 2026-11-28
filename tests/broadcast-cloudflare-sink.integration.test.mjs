import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Writable, PassThrough } from "node:stream";
import { broadcastCaptureFixture } from "./support/broadcast-capture-fixture.mjs";
import { createCloudflareBroadcastSinkFactory } from "../scripts/lib/broadcast-cloudflare-sink.mjs";

const key = "synthetic_provider_key_123456789",
  url = "rtmps://live.cloudflare.com:443/live/";
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function setup(
  t,
  {
    beforeSecret,
    secret = { url, streamKey: key },
    watchdogMs = 1000,
    inspectRuntime = async () => {},
  } = {},
) {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim();
  const bytes = Buffer.from("inert fixture bytes retained before provider");
  await f.spool(claim, { data: bytes });
  let state = await f.accept(claim, 1);
  state = await f.accept(state, 2);
  const invocations = [],
    writes = [],
    secrets = [],
    kills = [];
  const child = new EventEmitter();
  child.exitCode = null;
  const exit = (code) => {
    if (child.exitCode !== null) return;
    child.exitCode = code;
    if (code === 0)
      child.stdout.end(
        JSON.stringify({
          version: 1,
          videoPackets: 1,
          audioPackets: 1,
          providerDeliveryVerified: false,
        }),
      );
    child.emit("close", code);
  };
  child.stdin = new Writable({
    write(chunk, encoding, cb) {
      writes.push(Buffer.from(chunk));
      cb();
    },
  });
  child.stdin.once("finish", () => queueMicrotask(() => exit(0)));
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.stdio = [
    child.stdin,
    child.stdout,
    child.stderr,
    new Writable({
      write(chunk, encoding, cb) {
        secrets.push(Buffer.from(chunk));
        cb();
      },
    }),
  ];
  child.kill = (signal) => {
    kills.push(signal);
    queueMicrotask(() => exit(1));
    return true;
  };
  t.after(() => exit(1));
  const factory = createCloudflareBroadcastSinkFactory({
    coordinator: f.coordinator,
    claim,
    watchdogMs,
    inspectRuntime,
    readSecret: async (input) => {
      assert.deepEqual(input, {
        channelId: "channel_tngo_originals",
        secretId: f.secretId,
        provider: "cloudflare_stream",
        expectedSubjectType: "live_event",
        expectedSubjectId: f.eventId,
        expectedPurpose: "live_ingest_key",
      });
      await beforeSecret?.(f);
      return secret;
    },
    spawnProcess: (...args) => {
      invocations.push(args);
      return child;
    },
  });
  const open = (options) => factory(claim.context, options);
  const finish = async () => {
    state = await f.accept(state, 3);
    state = await f.accept(state, 4);
  };
  return {
    ...f,
    claim,
    bytes,
    state: () => state,
    child,
    open,
    finish,
    exit,
    invocations,
    writes,
    secrets,
    kills,
  };
}
test("exact immutable segment, current source binding, private credential pipe and successful native EOF", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  const [command, args, options] = f.invocations[0];
  assert.equal(command, "tngo-cloudflare-remux");
  assert.equal(options.shell, undefined);
  assert.equal(JSON.stringify(f.invocations).includes(key), false);
  assert.equal(Buffer.concat(f.secrets).toString(), key);
  assert.deepEqual(args, ["/etc/ssl/cert.pem"]);
  await sink.write(f.bytes);
  assert.deepEqual(f.writes, [f.bytes]);
  await f.finish();
  const receipt = await sink.close();
  assert.equal(receipt.nativeAcceptedBytes, f.bytes.length);
  assert.equal(receipt.providerDeliveryVerified, false);
  assert.equal(receipt.remoteDurableReceipt, false);
  assert.equal(receipt.transport, "rtmps_copy");
  assert.equal(
    JSON.stringify(await f.coordinator.inspect(f.claim.sessionId)).includes(f.secretId),
    false,
  );
});
for (const [label, mutate] of [
  ["owner revoked", (f) => f.raw.exec("UPDATE organization_memberships SET status='revoked'")],
  [
    "different account",
    (f) => {
      f.controls.actor = "different@fixture.test";
    },
  ],
  [
    "different organization",
    (f) => {
      f.controls.organizationId = "foreign";
    },
  ],
  ["event stopped", (f) => f.changeEvent("status='stopped'")],
  ["provider input replaced", (f) => f.changeEvent("cloudflare_input_id='" + "b".repeat(32) + "'")],
  ["secret rotated", (f) => f.changeEvent("ingest_secret_version=2")],
  [
    "secret destroyed",
    (f) =>
      f.raw.exec(
        "UPDATE channel_secret_versions SET ciphertext=NULL,kdf_salt=NULL,iv=NULL,destroyed_at='now',destroyed_by='fixture',destruction_reason='fixture revoke'",
      ),
  ],
  [
    "lease expired",
    (f) => {
      f.controls.now += 61000;
    },
  ],
])
  test("no sink bytes after " + label, async (t) => {
    const f = await setup(t),
      sink = await f.open();
    mutate(f);
    await assert.rejects(sink.write(f.bytes), /CAPTURE_PROVIDER_SINK_FAILED/);
    await sink.abort();
    assert.equal(f.writes.length, 0);
    assert.equal((await sink.closed).success, false);
  });
test("authority changed while secret is resolved prevents native spawn", async (t) => {
  const f = await setup(t, { beforeSecret: async (f) => f.changeEvent("status='stopped'") });
  await assert.rejects(f.open(), /CAPTURE_PROVIDER_SINK_FAILED/);
  assert.equal(f.invocations.length, 0);
});
for (const secret of [
  { url: "rtmp://live.cloudflare.com/live/", streamKey: key },
  { url: "https://attacker.test/", streamKey: key },
  { url, streamKey: "../escape" },
  { url, streamKey: key, providerInputId: "foreign" },
])
  test("reject substituted private destination descriptor " + JSON.stringify(secret), async (t) => {
    const f = await setup(t, { secret });
    await assert.rejects(f.open(), /CAPTURE_PROVIDER_SINK_FAILED/);
    assert.equal(f.invocations.length, 0);
  });
test("runtime verification failure does not read a credential or launch forwarding", async (t) => {
  const f = await setup(t, {
    inspectRuntime: async () => {
      throw Error("unsupported private diagnostic");
    },
  });
  await assert.rejects(f.open(), /CAPTURE_PROVIDER_SINK_FAILED/);
  assert.equal(f.invocations.length, 0);
  assert.deepEqual(f.secrets, []);
});
test("substituted bytes fail before the native write", async (t) => {
  const f = await setup(t),
    sink = await f.open(),
    changed = Buffer.from(f.bytes);
  changed[0] ^= 1;
  await assert.rejects(sink.write(changed), /CAPTURE_PROVIDER_SINK_FAILED/);
  await sink.abort();
  assert.deepEqual(f.writes, []);
});
test("same accepted segment cannot be replayed to the open transport", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  await sink.write(f.bytes);
  await assert.rejects(sink.write(f.bytes), /CAPTURE_PROVIDER_SINK_FAILED/);
  await sink.abort();
  assert.equal(f.writes.length, 1);
});
test("prefix retained bytes never permit successful provider close before source EOF", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  await sink.write(f.bytes);
  await assert.rejects(sink.close(), /CAPTURE_PROVIDER_SINK_FAILED/);
  assert.equal((await sink.closed).success, false);
});
test("premature native zero exit and native error are not successful provider delivery", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  await sink.write(f.bytes);
  f.exit(0);
  assert.equal((await sink.closed).success, false);
  await assert.rejects(sink.close(), /CAPTURE_PROVIDER_SINK_FAILED/);
});
test("bounded native stderr never exposes its credential diagnostic", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  f.child.stderr.write(key + "a".repeat(16385));
  assert.equal((await sink.closed).success, false);
  await assert.rejects(sink.write(f.bytes), /CAPTURE_PROVIDER_SINK_FAILED/);
});
test("closed instance cannot launch another ambiguous provider attempt", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  await sink.abort();
  await assert.rejects(f.open(), /CAPTURE_PROVIDER_SINK_FAILED/);
  assert.equal(f.invocations.length, 1);
});
test("watchdog stops a stalled native sink on current owner loss", async (t) => {
  const f = await setup(t, { watchdogMs: 10 }),
    sink = await f.open();
  f.raw.exec("UPDATE organization_memberships SET status='revoked'");
  const result = await Promise.race([
    sink.closed,
    new Promise((_, reject) => setTimeout(() => reject(Error("watchdog timeout")), 1000)),
  ]);
  assert.equal(result.success, false);
  assert.equal(f.writes.length, 0);
  assert.deepEqual(f.kills, ["SIGTERM"]);
});
test("external abort stops the native transport", async (t) => {
  const f = await setup(t),
    controller = new AbortController(),
    sink = await f.open({ signal: controller.signal });
  controller.abort();
  assert.equal((await sink.closed).success, false);
  await tick();
  assert.deepEqual(f.kills, ["SIGTERM"]);
});
test("foreign context and replayed session reject before native work", async (t) => {
  const f = await setup(t);
  const factory = createCloudflareBroadcastSinkFactory({
    coordinator: f.coordinator,
    claim: f.claim,
    readSecret: async () => {
      throw Error("must not read");
    },
  });
  await assert.rejects(
    factory({ ...f.claim.context, eventId: "foreign" }),
    /CAPTURE_PROVIDER_SINK_FAILED/,
  );
  assert.throws(
    () =>
      createCloudflareBroadcastSinkFactory({
        coordinator: f.coordinator,
        claim: { ...f.claim, replayed: true },
        readSecret: async () => ({}),
      }),
    /CAPTURE_PROVIDER_SINK_FAILED/,
  );
});

test("event drift during receipt observation rejects a stale private descriptor", async (t) => {
  const f = await setup(t);
  const coordinator = f.helper.createBroadcastCaptureCoordinator({
    db: {
      prepare(sql) {
        return {
          bind(...args) {
            const statement = f.db.prepare(sql).bind(...args);
            return {
              first: async () => {
                const result = await statement.first();
                if (sql.startsWith("SELECT body_json")) f.changeEvent("status='stopped'");
                return result;
              },
            };
          },
        };
      },
    },
    ...f.storage,
    now: () => new Date(f.controls.now),
    authorize: async () => ({ actor: f.owner, organizationId: "org_tngo" }),
  });
  await assert.rejects(
    coordinator.executionBinding({ sessionId: f.claim.sessionId, eventVersion: 2 }),
    /CAPTURE_CURRENT_BINDING_LOST/,
  );
});

test("native zero exit without a single exact completion report fails closed", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  await sink.write(f.bytes);
  await f.finish();
  f.child.stdout.write('{"version":999}');
  await assert.rejects(sink.close(), /CAPTURE_PROVIDER_SINK_FAILED/);
  assert.equal((await sink.closed).success, false);
});
test("authority revoked after native completion denies close receipt", async (t) => {
  const f = await setup(t),
    sink = await f.open();
  await sink.write(f.bytes);
  await f.finish();
  f.child.once("close", () => f.raw.exec("UPDATE organization_memberships SET status='revoked'"));
  await assert.rejects(sink.close(), /CAPTURE_PROVIDER_SINK_FAILED/);
});
