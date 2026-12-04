import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { writeFile, readFile, readdir, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomBytes, createHash } from "node:crypto";
import {
  capturedBroadcastBackup,
  verifyCapturedBroadcastBackup,
} from "../../tests/support/broadcast-backup-fixture.mjs";
import { dispatchNextBroadcastCapture } from "../lib/broadcast-capture-dispatcher.mjs";
import { createBroadcastCaptureRuntime } from "../lib/broadcast-capture-runtime.mjs";
import { captureBridgeFixture } from "../../tests/support/broadcast-capture-bridge-fixture.mjs";
import { broadcastCaptureFixture } from "../../tests/support/broadcast-capture-fixture.mjs";
import {
  createBroadcastIngressAuthority,
  broadcastIngressConfiguration,
} from "../lib/broadcast-ingress-authority.mjs";
import { createBroadcastIngressReader } from "../lib/broadcast-ingress-process.mjs";
import { createCloudflareBroadcastSinkFactory } from "../lib/broadcast-cloudflare-sink.mjs";
import { executeSupervisedBroadcastCapture } from "../lib/broadcast-capture-executor.mjs";
if (process.env.TNGO_NATIVE_CAPTURE_CONTAINER !== "1")
  throw Error("Run only in the isolated no-network capture fixture image.");
const cleanups = [],
  children = [];
const ownerStop = process.argv.includes("--owner-stop");
const revoke = process.argv.includes("--revoke") || ownerStop;
const provider = process.argv.includes("--provider");
const badHost = process.argv.includes("--provider-bad-host");
const dispatchMode = process.argv.includes("--dispatch");
const bridgeMode = process.argv.includes("--bridge") || dispatchMode;
const t = { after: (fn) => cleanups.push(fn) };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (fn, milliseconds = 6000) => {
  const end = Date.now() + milliseconds;
  while (Date.now() < end) {
    if (await fn()) return;
    await wait(25);
  }
  throw Error("NATIVE_FIXTURE_TIMEOUT");
};
function processCommand(executable, args) {
  const child = spawn(executable, args, { stdio: ["ignore", "pipe", "pipe", "pipe"] });
  const progress = { frames: 0 };
  let progressText = "";
  child.stdio[3].on("data", (data) => {
    progressText += data.toString();
    if (progressText.length > 8192) progressText = progressText.slice(-8192);
    for (const line of progressText.split("\n"))
      if (/^frame=\d+$/.test(line))
        progress.frames = Math.max(progress.frames, Number(line.slice(6)));
  });
  children.push(child);
  let stderr = "";
  child.stdout.on("data", (x) => {
    stderr = (stderr + x.toString()).slice(-65536);
  });
  child.stderr.on("data", (x) => {
    stderr += x.toString();
    if (stderr.length > 65536) stderr = stderr.slice(-65536);
  });
  const closed = new Promise((resolve) => {
    child.once("close", (code) => resolve(code));
    child.once("error", () => resolve(-1));
  });
  return { child, closed, progress, error: () => stderr };
}
try {
  const f = bridgeMode
    ? await captureBridgeFixture(t, { control: true })
    : await broadcastCaptureFixture(t);
  const claim = bridgeMode ? f.claim : await f.claim();
  const runtime = bridgeMode
    ? createBroadcastCaptureRuntime({
        token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
        claim,
        spoolRoot: f.directory,
        fetcher: (url, init) => f.route.POST(new Request(url, init)),
      })
    : null;
  if (runtime) f.coordinator = runtime.coordinator;
  const publisherPassword = randomBytes(32).toString("hex"),
    readerPassword = randomBytes(32).toString("hex");
  const authority = createBroadcastIngressAuthority({
    claim,
    coordinator: f.coordinator,
    readerPassword,
    verifyPublisherCredential: async (value) => value === publisherPassword,
  });
  let authCallbacks = 0;
  const server = createServer((req, res) => {
    authCallbacks++;
    return authority.handle(req, res);
  });
  await new Promise((resolve) => server.listen(18080, "127.0.0.1", resolve));
  cleanups.push(() => new Promise((resolve) => server.close(resolve)));
  const key = path.join(f.directory, "server.key"),
    cert = path.join(f.directory, "server.crt");
  const tls = spawnSync(
    "openssl",
    [
      "req",
      "-new",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  assert.equal(tls.status, 0);
  const config = broadcastIngressConfiguration({
    sessionId: claim.sessionId,
    authPort: 18080,
    rtmpsPort: 19360,
    rtspPort: 18554,
    keyFile: key,
    certificateFile: cert,
  });
  config.logLevel = "info";
  const configPath = path.join(f.directory, "mediamtx.yml");
  await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
  await authority.current();
  const listener = processCommand("/mediamtx", [configPath]);
  await until(
    () =>
      new Promise((resolve) => {
        const s = connect(19360, "127.0.0.1");
        s.once("connect", () => {
          s.destroy();
          resolve(true);
        });
        s.once("error", () => resolve(false));
      }),
  );
  let providerListener, providerFactory, providerClosed, providerRecordings;
  const providerKey = randomBytes(32).toString("hex");
  if (bridgeMode)
    f.provider.secret = { url: "rtmps://live.cloudflare.com:443/live/", streamKey: providerKey };
  if (provider) {
    const providerCert = path.join(f.directory, "provider.crt"),
      providerKeyFile = path.join(f.directory, "provider.key");
    assert.equal(
      spawnSync(
        "openssl",
        [
          "req",
          "-new",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          providerKeyFile,
          "-out",
          providerCert,
          "-days",
          "1",
          "-subj",
          "/CN=" + (badHost ? "wrong.fixture.test" : "live.cloudflare.com"),
          "-addext",
          "subjectAltName=DNS:" + (badHost ? "wrong.fixture.test" : "live.cloudflare.com"),
        ],
        { stdio: "ignore" },
      ).status,
      0,
    );
    providerRecordings = path.join(f.directory, "provider-recordings");
    await mkdir(providerRecordings, { mode: 0o700 });
    const providerConfig = {
      logLevel: "debug",
      rtsp: false,
      rtmp: true,
      rtmpEncryption: "strict",
      rtmpsAddress: "127.0.0.1:443",
      rtmpServerKey: providerKeyFile,
      rtmpServerCert: providerCert,
      hls: false,
      webrtc: false,
      srt: false,
      moq: false,
      api: false,
      metrics: false,
      pprof: false,
      playback: false,
      authMethod: "internal",
      authInternalUsers: [
        {
          user: "any",
          ips: ["127.0.0.1"],
          permissions: [{ action: "publish", path: "live/" + providerKey }],
        },
      ],
      paths: {
        ["live/" + providerKey]: {
          source: "publisher",
          overridePublisher: false,
          record: true,
          recordPath: providerRecordings + "/%path/%Y-%m-%d_%H-%M-%S-%f",
          recordFormat: "fmp4",
          recordPartDuration: "100ms",
          recordSegmentDuration: "1s",
          recordDeleteAfter: "0s",
        },
      },
    };
    const providerConfigPath = path.join(f.directory, "provider.yml");
    await writeFile(providerConfigPath, JSON.stringify(providerConfig), { mode: 0o600 });
    providerListener = processCommand("/mediamtx", [providerConfigPath]);
    try {
      await until(
        () =>
          new Promise((resolve) => {
            const socket = connect(443, "127.0.0.1");
            socket.once("connect", () => {
              socket.destroy();
              resolve(true);
            });
            socket.once("error", () => resolve(false));
          }),
      );
    } catch (error) {
      console.log(providerListener.error().replaceAll(providerKey, "[redacted]"));
      throw error;
    }
    providerFactory = createCloudflareBroadcastSinkFactory({
      coordinator: f.coordinator,
      claim,
      caFile: providerCert,
      watchdogMs: 20,
      readSecret: bridgeMode
        ? f.coordinator.readSecret
        : async () => ({ url: "rtmps://live.cloudflare.com:443/live/", streamKey: providerKey }),
      spawnProcess: (command, args, options) => {
        assert.equal(
          JSON.stringify({ args, options }).includes(providerKey),
          false,
          "Native arguments/environment never contain the provider credential",
        );
        const child = spawn(command, args, options);
        children.push(child);
        child.stderr.on("data", (data) => {
          readerDiagnostics = (readerDiagnostics + data.toString()).slice(-8192);
        });
        return child;
      },
    });
  }
  const input = "/app/public/tngo-system-test.mp4";
  const probe = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,codec_type,width,height",
      "-of",
      "json",
      input,
    ],
    { encoding: "utf8" },
  );
  assert.equal(probe.status, 0);
  const publishUrl = (password) =>
    "rtmps://localhost:19360/" + claim.sessionId + "?user=encoder&pass=" + password;
  const publish = (password) =>
    processCommand("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-threads",
      "1",
      "-progress",
      "pipe:3",
      "-stats_period",
      "0.1",
      "-re",
      "-stream_loop",
      "-1",
      "-i",
      input,
      "-t",
      "15",
      "-map",
      "0:v:0",
      "-map",
      "0:a:0",
      "-vf",
      "scale=320:180",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-tune",
      "zerolatency",
      "-g",
      "30",
      "-keyint_min",
      "30",
      "-sc_threshold",
      "0",
      "-threads",
      "1",
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      "-tls_verify",
      "1",
      "-ca_file",
      cert,
      "-f",
      "flv",
      publishUrl(password),
    ]);
  const denied = publish("invalid");
  assert.notEqual(await denied.closed, 0);
  assert.equal(authority.snapshot().publisherConnectionId, null);
  const publisher = publish(publisherPassword);
  try {
    await until(() => authority.snapshot().publisherConnectionId !== null);
  } catch (error) {
    console.log(
      publisher
        .error()
        .replaceAll(publisherPassword, "[redacted]")
        .replaceAll(providerKey, "[redacted]")
        .replaceAll(readerPassword, "[redacted]"),
    );
    throw error;
  }
  await until(() => publisher.progress.frames >= 3);
  await until(() => listener.error().includes("is publishing to path"), 10000);
  const second = publish(publisherPassword);
  assert.notEqual(await second.closed, 0);
  const controller = new AbortController();
  let readerDiagnostics = "";
  const decoder = createBroadcastIngressReader({
    sessionId: claim.sessionId,
    readerPassword,
    rtspPort: 18554,
    spawnProcess: (command, args, options) => {
      const process = spawn(command, args, options);
      children.push(process);
      process.stderr.on("data", (bytes) => {
        readerDiagnostics = (readerDiagnostics + bytes.toString()).slice(-8192);
      });
      return process;
    },
    signal: controller.signal,
    captureDurationSeconds: revoke ? 6 : 3,
  });
  cleanups.push(() => decoder.stop());
  const received = [];
  let beforeEveryWrite = true,
    ownerRevoked = false,
    forwardedAtRevocation = 0;
  if (revoke) {
    const stop = authority.watch(
      () => {
        controller.abort();
        decoder.stop();
        publisher.child.kill("SIGTERM");
        listener.child.kill("SIGTERM");
      },
      { intervalMs: 20 },
    );
    cleanups.push(stop);
  }
  const captureOptions = {
    coordinator: f.coordinator,
    claim,
    spoolRoot: f.directory,
    source: decoder.source,
    signal: controller.signal,
    openSink: async (context, options) => {
      const native = provider ? await providerFactory(context, options) : null;
      if (native) providerClosed = native.closed;
      return {
        write: async (bytes) => {
          const row = f.raw
            .prepare(
              "SELECT * FROM broadcast_capture_receipts WHERE session_id=? ORDER BY receipt_index DESC LIMIT 1",
            )
            .get(claim.sessionId);
          const segment = JSON.parse(row.body_json);
          beforeEveryWrite &&=
            row.kind === "original_segment" &&
            segment.sha256 === createHash("sha256").update(bytes).digest("hex");
          assert.equal(ownerRevoked, false, "No sink bytes after current owner loss");
          if (native) await native.write(bytes);
          received.push(Buffer.from(bytes));
          if (revoke && received.reduce((sum, x) => sum + x.length, 0) > 512) {
            ownerRevoked = true;
            forwardedAtRevocation = received.reduce((sum, x) => sum + x.length, 0);
            if (ownerStop) {
              const version = f.raw
                .prepare("SELECT version FROM broadcast_events WHERE id=?")
                .get(claim.eventId).version;
              const stopped = await f.ownerRoute.POST(
                new Request("https://tngo.tv/api/studio/broadcasts/" + claim.eventId, {
                  method: "POST",
                  headers: { origin: "https://tngo.tv", "content-type": "application/json" },
                  body: JSON.stringify({
                    action: "stop",
                    version,
                    idempotencyKey: "native_owner_stop_key",
                  }),
                }),
                { params: Promise.resolve({ eventId: claim.eventId }) },
              );
              assert.equal(stopped.status, 200);
              assert.equal((await stopped.json()).event.status, "stopped");
            } else
              f.raw.exec(
                "UPDATE organization_memberships SET status='revoked' WHERE id='capture-owner-membership'",
              );
          }
        },
        close: async () => {
          if (native) await native.close();
        },
        abort: async () => {
          if (native) await native.abort();
        },
      };
    },
  };
  const capture = dispatchMode
    ? dispatchNextBroadcastCapture({
        token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
        spoolRoot: f.directory,
        signal: controller.signal,
        fetcher: (url, init) => f.route.POST(new Request(url, init)),
        openIngress: async ({ claim: pending }) => {
          assert.equal(pending.sessionId, claim.sessionId);
          return { source: decoder.source, close: async () => decoder.stop() };
        },
        createSinkFactory: () => captureOptions.openSink,
      })
    : (runtime ? (options) => runtime.run(options) : executeSupervisedBroadcastCapture)(
        captureOptions,
      );
  if (badHost) {
    await assert.rejects(
      capture,
      /CAPTURE_(?:EXECUTOR_INTERRUPTED|DISPATCH_INTERRUPTED_CLEANUP_UNCONFIRMED)/,
    );
    assert.equal((await providerClosed).success, false);
    await wait(100);
    assert.equal((await readdir(providerRecordings)).length, 0);
    await writeFile(
      "/work/native-provider-bad-host.json",
      JSON.stringify(
        {
          passed: true,
          certificateTrustedButHostnameWrong: true,
          nativeSinkRejected: true,
          noRemoteRecording: true,
          realProviderDelivery: false,
          containerNetwork: "none",
        },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify({ passed: true, scenario: "provider-certificate-hostname-rejected" }),
    );
  } else if (revoke) {
    await assert.rejects(
      capture,
      /CAPTURE_(?:EXECUTOR_INTERRUPTED|DISPATCH_INTERRUPTED_CLEANUP_UNCONFIRMED)/,
    );
    assert.equal((await decoder.closed).success, false);
    await until(() => authority.snapshot().closed);
    assert.equal(ownerRevoked, true);
    assert.equal(controller.signal.aborted, true);
    assert.equal(
      received.reduce((sum, x) => sum + x.length, 0),
      forwardedAtRevocation,
    );
    f.raw.exec(
      "UPDATE organization_memberships SET status='active' WHERE id='capture-owner-membership'",
    );
    const state = await f.coordinator.inspect(claim.sessionId);
    const recovery = await f.coordinator.recoverAvailablePrefix({
      sessionId: state.sessionId,
      version: state.version,
      eventVersion: state.eventVersion,
    });
    assert.equal(recovery.forwardingAuthorized, false);
    const backup = bridgeMode ? await capturedBroadcastBackup(f) : null;
    const backupCustody = backup ? verifyCapturedBroadcastBackup(backup.directory) : null;
    if (backupCustody) assert.equal(backupCustody.broadcast_verified_bytes, recovery.retainedBytes);
    const report = {
      backupCustody,
      outboundPendingDispatcher: dispatchMode,
      protectedWorkerRoute: bridgeMode,
      simulatedR2: bridgeMode,
      actualNativeRtmpsFixture: true,
      currentDatabaseOwnerRevoked: !ownerStop,
      actualOwnerStopRoute: ownerStop,
      nativeListenerAndReaderStopped: true,
      executorRejected: true,
      noSinkWritesAfterRevocation: true,
      forwardedAtRevocation,
      recovery,
      currentOwnerRecoveryOnly: true,
      realProviderDelivery: false,
      wholeEventCoverage: false,
      containerNetwork: "none",
      noHostPorts: true,
    };
    await writeFile(
      ownerStop
        ? "/work/native-owner-stop.json"
        : provider
          ? "/work/native-provider-revocation.json"
          : "/work/native-ingress-revocation.json",
      JSON.stringify(report, null, 2),
    );
    console.log(
      JSON.stringify({
        passed: true,
        scenario: "current-owner-revocation",
        forwardedAtRevocation,
        recoveredBytes: recovery.retainedBytes,
      }),
    );
  } else {
    let result;
    try {
      result = await capture;
    } catch (error) {
      console.log(
        JSON.stringify({
          reader: await decoder.closed,
          providerListener: providerListener?.error().replaceAll(providerKey, "[redacted]"),
          publisher: publisher
            .error()
            .replaceAll(publisherPassword, "[redacted]")
            .replaceAll(providerKey, "[redacted]"),
          listener: listener
            .error()
            .replaceAll(readerPassword, "[redacted]")
            .replaceAll(publisherPassword, "[redacted]"),
          diagnostics: readerDiagnostics
            .replaceAll(readerPassword, "[redacted]")
            .replaceAll(publisherPassword, "[redacted]")
            .replaceAll(providerKey, "[redacted]"),
        }),
      );
      throw error;
    }
    assert.equal((await decoder.closed).success, true);
    assert.equal(result.status, "source_eof");
    assert.equal(beforeEveryWrite, true);
    const output = Buffer.concat(received),
      outputPath = path.join(f.directory, "retained.flv");
    await writeFile(outputPath, output, { mode: 0o600 });
    const segments = await readdir(path.join(f.directory, claim.sessionId, "segments"));
    const retained = Buffer.concat(
      await Promise.all(
        segments
          .sort()
          .map((name) => readFile(path.join(f.directory, claim.sessionId, "segments", name))),
      ),
    );
    assert.deepEqual(retained, output);
    const decoded = spawnSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-threads",
        "1",
        "-filter_threads",
        "1",
        "-i",
        outputPath,
        "-map",
        "0:v:0",
        "-threads",
        "1",
        "-f",
        "framemd5",
        "-",
      ],
      { encoding: "utf8", maxBuffer: 1024 * 1024 },
    );
    assert.equal(decoded.status, 0, decoded.stderr);
    const frames = decoded.stdout.split("\n").filter((line) => line && !line.startsWith("#"));
    assert.ok(frames.length > 5);
    const audio = spawnSync(
      "ffmpeg",
      ["-v", "error", "-threads", "1", "-i", outputPath, "-map", "0:a:0", "-f", "framemd5", "-"],
      { encoding: "utf8", maxBuffer: 1024 * 1024 },
    );
    assert.equal(audio.status, 0, audio.stderr);
    const audioFrames = audio.stdout
      .split("\n")
      .filter((line) => line && !line.startsWith("#")).length;
    assert.ok(audioFrames > 5);
    authority.close();
    const deniedAfter = await authority.authenticate({
      user: "encoder",
      password: publisherPassword,
      token: "",
      ip: "127.0.0.1",
      action: "publish",
      path: claim.sessionId,
      protocol: "rtmp",
      id: authority.snapshot().publisherConnectionId,
      query: "",
      userAgent: "fixture",
    });
    assert.equal(deniedAfter, false);
    let remoteVideoFrames = 0,
      remoteAudioFrames = 0,
      nativeProviderReceipt = null;
    if (provider) {
      nativeProviderReceipt = await providerClosed;
      assert.equal(nativeProviderReceipt.success, true);
      await wait(300);
      providerListener.child.kill("SIGTERM");
      await providerListener.closed;
      const recordingDirectory = path.join(providerRecordings, "live", providerKey);
      const files = (await readdir(recordingDirectory))
        .filter((name) => name.endsWith(".mp4"))
        .sort();
      assert.ok(files.length > 0);
      for (const file of files) {
        const decoded = spawnSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-count_frames",
            "-show_entries",
            "stream=codec_type,nb_read_frames",
            "-of",
            "json",
            path.join(recordingDirectory, file),
          ],
          { encoding: "utf8" },
        );
        assert.equal(decoded.status, 0, decoded.stderr);
        for (const stream of JSON.parse(decoded.stdout).streams) {
          if (stream.codec_type === "video") remoteVideoFrames += Number(stream.nb_read_frames);
          if (stream.codec_type === "audio") remoteAudioFrames += Number(stream.nb_read_frames);
        }
      }
      assert.ok(
        remoteVideoFrames > 5,
        JSON.stringify({ remoteVideoFrames, remoteAudioFrames, nativeProviderReceipt }),
      );
      assert.ok(remoteAudioFrames > 5);
    }
    const backup = bridgeMode ? await capturedBroadcastBackup(f) : null;
    const backupCustody = backup ? verifyCapturedBroadcastBackup(backup.directory) : null;
    if (backupCustody) {
      assert.equal(backupCustody.broadcast_verified_bytes, retained.length);
      assert.equal(
        backupCustody.broadcast_receipts[0].restored_file_sha256,
        createHash("sha256").update(retained).digest("hex"),
      );
    }
    const report = {
      backupCustody,
      outboundPendingDispatcher: dispatchMode,
      protectedWorkerRoute: bridgeMode,
      simulatedR2: bridgeMode,
      selectedCloudflareNativeAdapter: provider,
      nativeProviderReceipt,
      remoteVideoFrames,
      remoteAudioFrames,
      actualRtmpsListener: true,
      actualTlsVerifiedPublisher: true,
      actualMediaMtxHttpAuthentication: true,
      authCallbacks,
      invalidPublisherRejected: true,
      duplicatePublisherRejected: true,
      closedSessionRejected: true,
      source:
        "existing tngo-system-test.mp4 encoded as inert320x180 H264/AAC with one-second keyframes; synthetic3-second capture window after publisher authentication",
      originalDefinition:
        "retained copy-only FLV of authenticated native source; not original MP4 container bytes or RTMP wire bytes",
      actualPythonSpool: true,
      actualSQLiteCoordinator: true,
      everySinkWriteAfterExactDurableReceipt: beforeEveryWrite,
      forwardedBytes: output.length,
      sha256: createHash("sha256").update(output).digest("hex"),
      retainedSegments: segments.length,
      decodedVideoFrames: frames.length,
      decodedAudioFrames: audioFrames,
      inputProbe: JSON.parse(probe.stdout),
      receipt: result,
      realProviderDelivery: false,
      wholeEventCoverage: false,
      noHostPorts: true,
      containerNetwork: "none",
    };
    await writeFile(
      provider ? "/work/native-provider-result.json" : "/work/native-ingress-result.json",
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(
      JSON.stringify({
        passed: true,
        retainedBytes: output.length,
        segments: segments.length,
        decodedVideoFrames: frames.length,
        decodedAudioFrames: audioFrames,
        remoteVideoFrames,
        remoteAudioFrames,
      }),
    );
    publisher.child.kill("SIGTERM");
    listener.child.kill("SIGTERM");
  }
} finally {
  for (const child of children) {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
  for (const fn of cleanups.reverse()) await fn();
}
