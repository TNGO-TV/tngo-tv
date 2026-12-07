import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import path from "node:path";

const execFileAsync = promisify(execFile);
// Mux global RTMPS ingest as stored with the live event key (lib/server/mux-api.ts).
const ENDPOINT = "rtmps://global-live.mux.com:443/app";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const identity = ({
  sessionId,
  eventId,
  eventVersion,
  organizationId,
  channelId,
  providerInputId,
  secretId,
  secretVersion,
  contextSha256,
}) =>
  JSON.stringify({
    sessionId,
    eventId,
    eventVersion,
    organizationId,
    channelId,
    providerInputId,
    secretId,
    secretVersion,
    contextSha256,
  });
const failure = () => Error("CAPTURE_PROVIDER_SINK_FAILED");
async function inspectNative(executable) {
  const { stdout } = await execFileAsync(executable, ["--version"], {
    timeout: 5000,
    maxBuffer: 8192,
    env: { PATH: process.env.PATH, LANG: "C.UTF-8" },
  });
  // This validated runtime checks TLS hostnames and supports private option
  // descriptors. Older OpenSSL builds must not silently weaken peer identity.
  if (stdout.trim() !== "TNGO-MUX-REMUX/1 ffmpeg=8.1.2") throw failure();
}

/** Trusted executor adapter. No caller-selected provider URL or reconnect.
 * A write acknowledges native stdin only, not durable provider acceptance.
 * The existing recorder verifies/fsyncs each exact segment before this adapter
 * independently matches its accepted coordinator receipt.
 */
export function createMuxBroadcastSinkFactory({
  coordinator,
  claim,
  readSecret,
  nativeExecutable = "tngo-mux-remux",
  caFile = "/etc/ssl/cert.pem",
  spawnProcess = spawn,
  inspectRuntime = inspectNative,
  watchdogMs = 1000,
  closeTimeoutMs = 15000,
}) {
  if (
    !coordinator ||
    typeof coordinator.executionBinding !== "function" ||
    !claim?.context ||
    claim.replayed !== false ||
    typeof readSecret !== "function" ||
    typeof spawnProcess !== "function" ||
    typeof inspectRuntime !== "function" ||
    typeof nativeExecutable !== "string" ||
    !nativeExecutable ||
    typeof caFile !== "string" ||
    !path.isAbsolute(caFile) ||
    caFile.includes("\0") ||
    !Number.isSafeInteger(watchdogMs) ||
    watchdogMs < 10 ||
    watchdogMs > 5000 ||
    !Number.isSafeInteger(closeTimeoutMs) ||
    closeTimeoutMs < 50 ||
    closeTimeoutMs > 20000
  )
    throw failure();
  let opened = false;
  return async (context, { signal } = {}) => {
    if (opened || signal?.aborted || JSON.stringify(context) !== JSON.stringify(claim.context))
      throw failure();
    opened = true;
    const readBinding = async () => {
      const state = await coordinator.inspect(claim.sessionId);
      return coordinator.executionBinding({
        sessionId: claim.sessionId,
        eventVersion: state.eventVersion,
      });
    };
    let initial, secret;
    try {
      initial = await readBinding();
      if (
        initial.status !== "capturing" ||
        !initial.segment ||
        initial.sessionId !== context.sourceSessionId ||
        initial.eventId !== context.eventId ||
        initial.organizationId !== context.organizationId ||
        initial.channelId !== context.channelId ||
        initial.providerInputId !== context.providerInputId ||
        initial.sourceEventVersion !== context.eventVersion
      )
        throw failure();
      await inspectRuntime(nativeExecutable);
      secret = await readSecret({
        channelId: initial.channelId,
        secretId: initial.secretId,
        provider: "mux",
        expectedSubjectType: "live_event",
        expectedSubjectId: initial.eventId,
        expectedPurpose: "live_ingest_key",
      });
      if (
        !secret ||
        Object.keys(secret).sort().join(",") !== "streamKey,url" ||
        secret.url !== ENDPOINT ||
        typeof secret.streamKey !== "string" ||
        !/^[A-Za-z0-9_-]{16,512}$/.test(secret.streamKey) ||
        identity(await readBinding()) !== identity(initial) ||
        signal?.aborted
      )
        throw failure();
    } catch {
      throw failure();
    }
    const pinned = identity(initial);
    let child,
      failed = false,
      settled = false,
      closing = false,
      writing = false,
      watching = false;
    let writtenBytes = 0,
      lastReceiptIndex = 0,
      stderrBytes = 0,
      nativeReport = "",
      killTimer,
      timer,
      closeTimer,
      resolveClosed;
    const closed = new Promise((resolve) => {
      resolveClosed = resolve;
    });
    const stop = () => {
      if (failed) return;
      failed = true;
      clearInterval(timer);
      child?.stdin.destroy();
      child?.stdio[3]?.destroy();
      if (child && !settled) {
        child.kill("SIGTERM");
        killTimer = setTimeout(() => child.kill("SIGKILL"), 1000);
        killTimer.unref();
      }
    };
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      clearTimeout(killTimer);
      clearTimeout(closeTimer);
      signal?.removeEventListener("abort", stop);
      let report;
      try {
        report = JSON.parse(nativeReport);
      } catch {
        report = null;
      }
      const exact =
        report &&
        Object.keys(report).sort().join(",") ===
          "audioPackets,providerDeliveryVerified,version,videoPackets" &&
        report.version === 1 &&
        Number.isSafeInteger(report.videoPackets) &&
        report.videoPackets > 0 &&
        Number.isSafeInteger(report.audioPackets) &&
        report.audioPackets >= 0 &&
        report.providerDeliveryVerified === false;
      const success =
        code === 0 && closing && !failed && !signal?.aborted && writtenBytes > 0 && Boolean(exact);
      if (!success) stop();
      resolveClosed({
        success,
        nativeAcceptedBytes: writtenBytes,
        videoPackets: success ? report.videoPackets : 0,
        audioPackets: success ? report.audioPackets : 0,
        providerDeliveryVerified: false,
      });
    };
    const current = async () => {
      const result = await readBinding();
      if (identity(result) !== pinned || failed || signal?.aborted) throw failure();
      return result;
    };
    try {
      child = spawnProcess(nativeExecutable, [caFile], {
        stdio: ["pipe", "pipe", "pipe", "pipe"],
        env: { PATH: process.env.PATH, LANG: "C.UTF-8" },
      });
      child.once("error", () => {
        stop();
        finish(null);
      });
      child.once("close", finish);
      child.stdin.on("error", stop);
      child.stdio[3].on("error", stop);
      child.stdout.on("error", stop);
      child.stdout.on("data", (data) => {
        nativeReport += data.toString();
        if (nativeReport.length > 512) stop();
      });
      child.stderr.on("error", stop);
      child.stderr.on("data", (bytes) => {
        stderrBytes += bytes.length;
        if (stderrBytes > 16384) stop();
      });
      // The credential never appears in argv, the environment, public receipts or
      // diagnostics. Do not reconnect/replay after an uncertain native outcome.
      child.stdio[3].end(secret.streamKey);
      secret = null;
      signal?.addEventListener("abort", stop, { once: true });
      if (signal?.aborted) stop();
      timer = setInterval(async () => {
        if (watching || failed || settled) return;
        watching = true;
        try {
          await current();
        } catch {
          stop();
        } finally {
          watching = false;
        }
      }, watchdogMs);
      timer.unref();
    } catch {
      stop();
      finish(null);
      throw failure();
    }
    return {
      closed,
      async write(value) {
        if (
          writing ||
          closing ||
          settled ||
          failed ||
          !Buffer.isBuffer(value) ||
          value.length < 1 ||
          value.length > 1024 ** 2
        ) {
          stop();
          throw failure();
        }
        writing = true;
        // Copy before awaits: an upstream mutable view cannot replace verified bytes.
        const bytes = Buffer.from(value);
        try {
          const binding = await current();
          if (
            binding.status !== "capturing" ||
            !binding.segment ||
            binding.receiptIndex <= lastReceiptIndex ||
            binding.segment.byteSize !== bytes.length ||
            binding.segment.sha256 !== digest(bytes)
          )
            throw failure();
          if (failed || settled || signal?.aborted) throw failure();
          await new Promise((resolve, reject) =>
            child.stdin.write(bytes, (error) => (error ? reject(failure()) : resolve())),
          );
          if (failed || settled || signal?.aborted) throw failure();
          writtenBytes += bytes.length;
          lastReceiptIndex = binding.receiptIndex;
        } catch {
          stop();
          throw failure();
        } finally {
          writing = false;
        }
      },
      async close() {
        if (closing || writing || settled || failed) {
          stop();
          throw failure();
        }
        closing = true;
        try {
          const binding = await current();
          if (binding.status !== "source_eof" || binding.retainedBytes !== writtenBytes)
            throw failure();
          child.stdin.end();
          closeTimer = setTimeout(stop, closeTimeoutMs);
          closeTimer.unref();
          const result = await closed;
          if (!result.success) throw failure();
          await current();
          return {
            ...result,
            provider: "mux",
            transport: "rtmps_copy",
            remoteDurableReceipt: false,
          };
        } catch {
          stop();
          throw failure();
        }
      },
      async abort() {
        stop();
        await closed;
      },
    };
  };
}
