import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createBroadcastIngressReader } from "../scripts/lib/broadcast-ingress-process.mjs";
const sessionId = "5bd9f599-2619-4798-8ed3-5a74017e6614",
  readerPassword = "a".repeat(64);
const tick = () => new Promise((resolve) => setImmediate(resolve));
function fixture(options = {}) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const kills = [];
  child.kill = (signal) => {
    kills.push(signal);
    return true;
  };
  let invocation;
  const reader = createBroadcastIngressReader({
    sessionId,
    readerPassword,
    rtspPort: 18554,
    spawnProcess: (...args) => {
      invocation = args;
      return child;
    },
    ...options,
  });
  const data = [];
  let error;
  reader.source.on("data", (x) => data.push(Buffer.from(x)));
  reader.source.on("error", (x) => {
    error = x;
  });
  return { child, reader, kills, data, error: () => error, invocation };
}
test("native copy-only reader pins private source and waits for successful process close after stdout EOF", async () => {
  const f = fixture();
  const [command, args, config] = f.invocation;
  assert.equal(command, "ffmpeg");
  assert.equal(config.shell, undefined);
  assert.ok(args.includes("rtsp://capture:" + readerPassword + "@127.0.0.1:18554/" + sessionId));
  assert.deepEqual(args.slice(args.indexOf("-c:v"), args.indexOf("-c:v") + 2), ["-c:v", "copy"]);
  assert.equal(args.includes("-t"), false);
  assert.equal(args.includes("-an"), false);
  assert.ok(args.includes("0:a:0?"));
  assert.deepEqual(args.slice(args.indexOf("-c:a"), args.indexOf("-c:a") + 2), ["-c:a", "copy"]);
  f.child.stdout.end(Buffer.from("exact retained source"));
  await tick();
  assert.equal(f.reader.source.readableEnded, false);
  f.child.emit("close", 0);
  assert.deepEqual(await f.reader.closed, { success: true, bytes: 21 });
  await tick();
  assert.equal(f.reader.source.readableEnded, true);
  assert.equal(Buffer.concat(f.data).toString(), "exact retained source");
  assert.deepEqual(f.kills, []);
});
for (const partial of [false, true])
  test(
    "reader rejects native nonzero exit without clean EOF" + (partial ? " after bytes" : ""),
    async () => {
      const f = fixture();
      if (partial) f.child.stdout.write("partial fixture");
      f.child.stdout.end();
      await tick();
      assert.equal(f.reader.source.readableEnded, false);
      f.child.stderr.write("private native error with " + readerPassword);
      f.child.emit("close", 1);
      assert.equal((await f.reader.closed).success, false);
      await tick();
      assert.equal(f.error().message, "CAPTURE_READER_FAILED");
      assert.equal(f.reader.source.readableEnded, false);
    },
  );
test("successful native process with no captured bytes fails closed", async () => {
  const f = fixture();
  f.child.stdout.end();
  f.child.emit("close", 0);
  assert.deepEqual(await f.reader.closed, { success: false, bytes: 0 });
  await tick();
  assert.equal(f.error().message, "CAPTURE_READER_FAILED");
});
test("abort stops native process and prevents success even after zero exit", async () => {
  const controller = new AbortController(),
    f = fixture({ signal: controller.signal });
  f.child.stdout.write("bytes");
  controller.abort();
  f.child.emit("close", 0);
  assert.deepEqual(await f.reader.closed, { success: false, bytes: 5 });
  await tick();
  assert.deepEqual(f.kills, ["SIGTERM"]);
  assert.equal(f.error().message, "CAPTURE_READER_FAILED");
});
test("downstream destroy stops the native source", async () => {
  const f = fixture();
  f.reader.source.destroy();
  await tick();
  assert.deepEqual(f.kills, ["SIGTERM"]);
  f.child.emit("close", 0);
  assert.equal((await f.reader.closed).success, false);
});
test("native diagnostics are bounded and never returned", async () => {
  const f = fixture();
  f.child.stderr.write(Buffer.alloc(16385, 97));
  f.child.emit("close", 1);
  assert.equal((await f.reader.closed).success, false);
  await tick();
  assert.deepEqual(f.kills, ["SIGTERM"]);
  assert.equal(f.error().message, "CAPTURE_READER_FAILED");
});
test("native spawn error has a fixed public result", async () => {
  const f = fixture();
  f.child.emit("error", Error("secret fixture native URL " + readerPassword));
  assert.deepEqual(await f.reader.closed, { success: false, bytes: 0 });
  await tick();
  assert.equal(f.error().message, "CAPTURE_READER_FAILED");
});
for (const mutation of [
  { sessionId: "../foreign" },
  { readerPassword: "short" },
  { readerPassword: "?".repeat(64) },
  { rtspPort: 0 },
  { rtspPort: 65536 },
  { captureDurationSeconds: 0 },
  { captureDurationSeconds: 61 },
  { signal: AbortSignal.abort() },
  { spawnProcess: null },
])
  test("reject invalid trusted reader input " + Object.keys(mutation).join(","), () => {
    assert.throws(() => fixture(mutation), /CAPTURE_READER_INVALID/);
  });
