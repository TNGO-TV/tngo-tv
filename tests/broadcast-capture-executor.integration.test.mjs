import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, unlink, mkdir } from "node:fs/promises";
import { Readable, PassThrough } from "node:stream";
import path from "node:path";
import test from "node:test";
import { broadcastCaptureFixture } from "./support/broadcast-capture-fixture.mjs";
import { executeSupervisedBroadcastCapture } from "../scripts/lib/broadcast-capture-executor.mjs";

const hash = (data) => createHash("sha256").update(data).digest("hex");
async function setup(t) {
  const f = await broadcastCaptureFixture(t),
    claim = await f.claim(),
    chunks = [];
  const state = { opened: 0, closed: 0, aborted: 0, onOpen: null, onWrite: null };
  const run = (options = {}) =>
    executeSupervisedBroadcastCapture({
      coordinator: f.coordinator,
      claim,
      spoolRoot: f.directory,
      source: Readable.from([Buffer.alloc(1024 * 1024 + 31, 0x4a)]),
      openSink: async (context) => {
        state.opened++;
        assert.deepEqual(context, claim.context);
        if (state.onOpen) await state.onOpen();
        return {
          write: async (bytes) => {
            const row = f.raw
              .prepare("SELECT * FROM broadcast_capture_sessions WHERE id=?")
              .get(claim.sessionId);
            const receipt = f.raw
              .prepare(
                "SELECT * FROM broadcast_capture_receipts WHERE session_id=? ORDER BY receipt_index DESC LIMIT 1",
              )
              .get(claim.sessionId);
            assert.equal(receipt.kind, "original_segment");
            const body = JSON.parse(receipt.body_json);
            assert.equal(hash(bytes), body.sha256);
            assert.deepEqual(
              await readFile(path.join(f.directory, claim.sessionId, body.file)),
              bytes,
            );
            assert.equal(row.retained_bytes, body.offset + bytes.length);
            assert.equal(row.acknowledged_bytes, body.offset);
            if (state.onWrite) await state.onWrite(bytes);
            chunks.push(Buffer.from(bytes));
          },
          close: async () => {
            state.closed++;
          },
          abort: async () => {
            state.aborted++;
          },
        };
      },
      ...options,
    });
  return { ...f, claim, run, state, chunks };
}
test("supervised actual Python spool verifies and commits each exact segment before any sink byte", async (t) => {
  const f = await setup(t),
    result = await f.run();
  const bytes = Buffer.concat(f.chunks);
  assert.equal(bytes.length, 1024 * 1024 + 31);
  assert.ok(bytes.every((x) => x === 0x4a));
  assert.equal(result.status, "source_eof");
  assert.equal(result.retainedBytes, bytes.length);
  assert.equal(result.localSinkAcknowledgedBytes, bytes.length);
  assert.equal(f.state.opened, 1);
  assert.equal(f.state.closed, 1);
  assert.equal(result.providerDeliveryVerified, false);
  assert.equal(result.broadcastCoverage, "unverified");
  assert.equal(result.secondCloudCopyVerified, false);
  assert.equal(f.count(), 6);
  if (process.env.TNGO_CAPTURE_EXECUTOR_EVIDENCE) {
    await mkdir(process.env.TNGO_CAPTURE_EXECUTOR_EVIDENCE, { recursive: true });
    await writeFile(
      path.join(process.env.TNGO_CAPTURE_EXECUTOR_EVIDENCE, "actual-executor-roundtrip.json"),
      JSON.stringify(
        {
          sourceIngress: "synthetic inert Readable",
          providerSink: "synthetic in-memory sink",
          actualPythonChild: true,
          actualDurableFilesystem: true,
          actualMigratedSQLite: true,
          inputBytes: bytes.length,
          outputSha256: hash(bytes),
          receipt: result,
          everySinkWriteObservedExactPriorCommittedReceipt: true,
          actualRtmpsIngress: false,
          actualProviderDelivery: false,
        },
        null,
        2,
      ) + "\n",
    );
  }
});
for (const [name, mutate] of [
  [
    "owner revoked",
    (f) =>
      f.raw.exec(
        "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
      ),
  ],
  [
    "event stopped",
    (f) => f.changeEvent("status='stopped',active_operation_key=NULL,active_operation_action=NULL"),
  ],
  [
    "secret destroyed",
    (f) =>
      f.raw
        .prepare(
          "UPDATE channel_secret_versions SET ciphertext=NULL,kdf_salt=NULL,iv=NULL,destroyed_at='now',destroyed_by='fixture',destruction_reason='fixture' WHERE id=?",
        )
        .run(f.secretId),
  ],
  [
    "expired lease",
    (f) => {
      f.controls.now += 60001;
    },
  ],
  [
    "changed principal",
    (f) => {
      f.controls.actor = "other@fixture.test";
    },
  ],
]) {
  test("executor rejects " + name + " before spawning/forwarding", async (t) => {
    const f = await setup(t);
    mutate(f);
    await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
    assert.equal(f.count(), 0);
    assert.equal(f.state.opened, 0);
    assert.equal(f.chunks.length, 0);
  });
}
test("native sink opening race rechecks current owner and emits no bytes", async (t) => {
  const f = await setup(t);
  f.state.onOpen = () => {
    f.controls.allowed = false;
  };
  await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(f.chunks.length, 0);
  assert.equal(f.state.opened, 1);
  assert.equal(f.state.aborted, 1);
  assert.ok(
    f.raw.prepare("SELECT retained_bytes FROM broadcast_capture_sessions").get().retained_bytes > 0,
  );
  assert.equal(
    f.raw.prepare("SELECT acknowledged_bytes FROM broadcast_capture_sessions").get()
      .acknowledged_bytes,
    0,
  );
});
test("revocation between segments ends the child and retains the exact prefix without replay", async (t) => {
  const f = await setup(t);
  f.state.onWrite = () => {
    f.controls.allowed = false;
  };
  await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(f.chunks.length, 1);
  assert.equal(f.state.aborted, 1);
  const row = f.raw.prepare("SELECT * FROM broadcast_capture_sessions").get();
  assert.equal(row.retained_bytes, 1024 * 1024);
  assert.equal(row.acknowledged_bytes, 0);
  f.controls.allowed = true;
  const recovered = await f.coordinator.recoverAvailablePrefix({
    sessionId: row.id,
    version: row.version,
    eventVersion: row.bound_event_version,
  });
  assert.equal(recovered.retainedBytes, 1024 * 1024);
  assert.equal(recovered.forwardingAuthorized, false);
  assert.equal(recovered.providerDeliveryVerified, false);
  await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(f.chunks.length, 1);
});
test("missing durable original is rejected before sink creation", async (t) => {
  const f = await setup(t);
  let calls = 0;
  const original = f.coordinator.acceptReceipt;
  f.coordinator.acceptReceipt = async (input) => {
    const result = await original(input);
    if (++calls === 2)
      await unlink(path.join(f.directory, f.claim.sessionId, "segments/00000001.bin"));
    return result;
  };
  await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(f.state.opened, 0);
  assert.equal(f.chunks.length, 0);
});
test("lost database acknowledgement never forwards or retries the original", async (t) => {
  const f = await setup(t);
  f.controls.lostAcknowledgement = true;
  await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(f.state.opened, 0);
  assert.equal(f.count(), 1);
  const row = f.raw.prepare("SELECT * FROM broadcast_capture_sessions").get();
  assert.equal(row.status, "interrupted");
});
test("partial sink failure preserves ambiguity and aborts without another write", async (t) => {
  const f = await setup(t);
  let observed = 0;
  f.state.onWrite = (bytes) => {
    observed += 17;
    assert.ok(bytes.length > 17);
    throw Error("PRIVATE_TRANSPORT_DIAGNOSTIC");
  };
  await assert.rejects(f.run(), (error) => error.message === "CAPTURE_EXECUTOR_INTERRUPTED");
  assert.equal(observed, 17);
  assert.equal(f.state.aborted, 1);
  assert.equal(f.state.closed, 0);
  const row = f.raw.prepare("SELECT * FROM broadcast_capture_sessions").get();
  assert.equal(row.status, "interrupted");
  assert.equal(row.acknowledged_bytes, 0);
  assert.equal(row.retained_bytes, 1024 * 1024);
});
test("external abort stops idle ingress and closes its child without sink activation", async (t) => {
  const f = await setup(t),
    source = new PassThrough(),
    controller = new AbortController();
  const run = f.run({ source, signal: controller.signal, heartbeatMs: 20 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  controller.abort();
  await assert.rejects(run, /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(source.destroyed, true);
  assert.equal(f.state.opened, 0);
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_sessions").get().status,
    "interrupted",
  );
});
test("idle ingress detects current owner revocation through its heartbeat", async (t) => {
  const f = await setup(t),
    source = new PassThrough();
  const run = f.run({ source, heartbeatMs: 20 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  f.controls.allowed = false;
  await assert.rejects(run, /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(source.destroyed, true);
  assert.equal(f.state.opened, 0);
});
test("replayed and foreign claimed contexts cannot open a recorder", async (t) => {
  const f = await setup(t);
  for (const claim of [
    { ...f.claim, replayed: true },
    { ...f.claim, context: { ...f.claim.context, organizationId: "foreign" } },
    { ...f.claim, sessionId: "../other" },
  ]) {
    await assert.rejects(f.run({ claim }), /CAPTURE_EXECUTOR_INVALID/);
  }
  assert.equal(f.count(), 0);
  assert.equal(f.state.opened, 0);
});
test("simultaneous duplicate executor cannot replay a reserved stream", async (t) => {
  const f = await setup(t),
    results = await Promise.allSettled([f.run(), f.run()]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(results.filter((x) => x.status === "rejected").length, 1);
  assert.equal(Buffer.concat(f.chunks).length, 1024 * 1024 + 31);
  assert.equal(f.state.opened, 1);
});
test(
  "sink timeout aborts and leaves unacknowledged retained bytes",
  { timeout: 10000 },
  async (t) => {
    const f = await setup(t);
    let notifyWrite;
    const writing = new Promise((resolve) => {
      notifyWrite = resolve;
    });
    f.state.onWrite = () => {
      notifyWrite();
      return new Promise(() => {});
    };
    // Exercise the sink-write deadline, not an earlier filesystem/receipt timeout
    // selected by runner load. Preserve real Python, spool and ledger operations.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const rejected = assert.rejects(
      f.run({ operationTimeoutMs: 100 }),
      /CAPTURE_EXECUTOR_INTERRUPTED/,
    );
    await writing;
    assert.equal(f.state.opened, 1);
    t.mock.timers.tick(101);
    await rejected;
    assert.equal(f.state.aborted, 1);
    assert.ok(
      f.raw.prepare("SELECT retained_bytes FROM broadcast_capture_sessions").get().retained_bytes >
        0,
    );
    assert.equal(
      f.raw.prepare("SELECT acknowledged_bytes FROM broadcast_capture_sessions").get()
        .acknowledged_bytes,
      0,
    );
  },
);

test("substituted segment after ledger commit is never sent", async (t) => {
  const f = await setup(t),
    original = f.coordinator.acceptReceipt;
  f.coordinator.acceptReceipt = async (input) => {
    const result = await original(input);
    if (input.receiptIndex === 2)
      await writeFile(
        path.join(f.directory, f.claim.sessionId, "segments/00000001.bin"),
        Buffer.alloc(1024 * 1024, 0x99),
      );
    return result;
  };
  await assert.rejects(f.run(), /CAPTURE_EXECUTOR_INTERRUPTED/);
  assert.equal(f.state.opened, 0);
  assert.equal(f.chunks.length, 0);
});
test(
  "late transport open after timeout is aborted and writes no bytes",
  { timeout: 10000 },
  async (t) => {
    const f = await setup(t);
    let aborted = 0,
      writes = 0,
      observedSignal,
      notifyOpen,
      releaseOpen,
      notifyAbort;
    const opened = new Promise((resolve) => {
      notifyOpen = resolve;
    });
    const lateOpen = new Promise((resolve) => {
      releaseOpen = resolve;
    });
    const cleaned = new Promise((resolve) => {
      notifyAbort = resolve;
    });
    // Keep the operation deadline paused until the actual sink-opening phase.
    // Real filesystem/Python startup latency must not select an earlier timeout.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const rejected = assert.rejects(
      f.run({
        operationTimeoutMs: 60,
        openSink: async (_context, { signal }) => {
          observedSignal = signal;
          notifyOpen();
          await lateOpen;
          return {
            write: async () => {
              writes++;
            },
            close: async () => {},
            abort: async () => {
              aborted++;
              notifyAbort();
            },
          };
        },
      }),
      /CAPTURE_EXECUTOR_INTERRUPTED/,
    );
    await opened;
    t.mock.timers.tick(61);
    await rejected;
    assert.equal(observedSignal.aborted, true);
    releaseOpen();
    await cleaned;
    assert.equal(aborted, 1);
    assert.equal(writes, 0);
  },
);
test("empty input produces verified EOF without opening downstream transport", async (t) => {
  const f = await setup(t),
    result = await f.run({ source: Readable.from([]), heartbeatMs: 10 });
  assert.equal(result.status, "source_eof");
  assert.equal(result.retainedBytes, 0);
  assert.equal(f.state.opened, 0);
  assert.equal(f.count(), 2);
});
test("source error tears down idle recorder and leaves recoverable prefix", async (t) => {
  const f = await setup(t),
    source = new PassThrough(),
    original = f.coordinator.acceptReceipt;
  // Fail the source only once the Python recorder is actually running and idle:
  // its capture_started receipt has been committed and no input has arrived.
  let notifyStarted;
  const started = new Promise((resolve) => {
    notifyStarted = resolve;
  });
  f.coordinator.acceptReceipt = async (input) => {
    const result = await original(input);
    if (input.receiptIndex === 1) notifyStarted();
    return result;
  };
  const pending = f.run({ source, heartbeatMs: 20 });
  await started;
  source.destroy(Error("PRIVATE_SOURCE_DIAGNOSTIC"));
  await assert.rejects(pending, (error) => error.message === "CAPTURE_EXECUTOR_INTERRUPTED");
  assert.equal(f.state.opened, 0);
  assert.equal(source.destroyed, true);
  assert.equal(f.count(), 1);
  assert.equal(
    f.raw.prepare("SELECT status FROM broadcast_capture_sessions").get().status,
    "interrupted",
  );
});
test("source error during recorder startup is contained and interrupts the attempt", async (t) => {
  const f = await setup(t),
    source = new PassThrough();
  let fail = null;
  // Fail the source while the supervisor is inside its startup heartbeat, before
  // the recorder process exists. This must not escape as an uncaught exception.
  const heartbeat = f.coordinator.heartbeat;
  f.coordinator.heartbeat = async (input) => {
    const result = await heartbeat(input);
    if (fail) {
      const now = fail;
      fail = null;
      now();
    }
    return result;
  };
  fail = () => source.destroy(Error("PRIVATE_SOURCE_DIAGNOSTIC"));
  await assert.rejects(
    f.run({ source, heartbeatMs: 20 }),
    (error) => error.message === "CAPTURE_EXECUTOR_INTERRUPTED",
  );
  assert.equal(f.state.opened, 0);
  assert.equal(source.destroyed, true);
  assert.equal(f.count(), 0);
});
test("actual loopback TCP sink receives the exact retained stream through supervised writes", async (t) => {
  const { createServer, createConnection } = await import("node:net");
  const f = await setup(t),
    received = [];
  let resolveEnded;
  const ended = new Promise((resolve) => {
    resolveEnded = resolve;
  });
  const server = createServer((socket) => {
    socket.on("data", (bytes) => received.push(Buffer.from(bytes)));
    socket.on("end", () => {
      socket.end();
      resolveEnded();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const bytes = Buffer.from("synthetic local transport bytes only".repeat(50_000));
  const result = await f.run({
    source: Readable.from([bytes]),
    openSink: async (_context, { signal }) => {
      const socket = createConnection({ host: "127.0.0.1", port: server.address().port, signal });
      socket.on("error", () => {});
      await new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("error", reject);
      });
      return {
        write: (data) =>
          new Promise((resolve, reject) =>
            socket.write(data, (error) => (error ? reject(error) : resolve())),
          ),
        close: () => new Promise((resolve) => socket.end(resolve)),
        abort: async () => {
          socket.destroy();
        },
      };
    },
  });
  await ended;
  assert.deepEqual(Buffer.concat(received), bytes);
  assert.equal(result.retainedBytes, bytes.length);
  assert.equal(result.providerDeliveryVerified, false);
});

test("low-bitrate live input is retained and forwarded before source EOF", async (t) => {
  const f = await setup(t),
    source = new PassThrough();
  const pending = f.run({ source });
  source.write(Buffer.alloc(512, 0x2a));
  const limit = Date.now() + 3000;
  while (f.chunks.length === 0 && Date.now() < limit)
    await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(f.chunks.length, 1);
  assert.equal(source.writableEnded, false);
  assert.equal(f.chunks[0].length, 512);
  source.end();
  const final = await pending;
  assert.equal(final.retainedBytes, 512);
  assert.equal(final.status, "source_eof");
});
