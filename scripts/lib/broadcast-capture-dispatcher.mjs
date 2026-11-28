import { createBroadcastCaptureRuntime } from "./broadcast-capture-runtime.mjs";
import { createCloudflareBroadcastSinkFactory } from "./broadcast-cloudflare-sink.mjs";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

/** One outbound dispatch pass on the established VPS. Scheduling and trusted
 * native ingress lifecycle stay explicit; this installs no daemon or listener.
 * No automatic retry after an ambiguous request or native result. */
export async function dispatchNextBroadcastCapture({
  token,
  spoolRoot,
  openIngress,
  fetcher = fetch,
  signal,
  createSinkFactory = ({ coordinator, claim }) =>
    createCloudflareBroadcastSinkFactory({
      coordinator,
      claim,
      readSecret: coordinator.readSecret,
    }),
}) {
  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    typeof openIngress !== "function" ||
    typeof createSinkFactory !== "function" ||
    signal?.aborted
  )
    throw Error("CAPTURE_DISPATCH_INVALID");
  const combined = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
    : AbortSignal.timeout(15000);
  let claim;
  try {
    const response = await fetcher("https://tngo.tv/api/internal/broadcast-capture", {
      method: "POST",
      redirect: "error",
      signal: combined,
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ action: "pending" }),
    });
    if (!response.ok || response.redirected || !response.body) throw Error();
    const reader = response.body.getReader(),
      chunks = [];
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 32768) {
          await reader.cancel();
          throw Error();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || Object.keys(body).join(",") !== "reservation") throw Error();
    if (body.reservation === null) return { dispatched: false };
    claim = body.reservation;
    if (
      !UUID.test(claim.sessionId) ||
      claim.replayed !== false ||
      claim.status !== "reserved" ||
      claim.receiptIndex !== 0 ||
      claim.retainedBytes !== 0 ||
      !Number.isSafeInteger(claim.version) ||
      claim.version < 1 ||
      !Number.isSafeInteger(claim.eventVersion) ||
      claim.eventVersion < 1 ||
      claim.context?.sourceSessionId !== claim.sessionId ||
      claim.context.eventId !== claim.eventId ||
      claim.context.eventVersion !== claim.eventVersion ||
      claim.context.organizationId !== "org_tngo" ||
      claim.context.channelId !== "channel_tngo_originals" ||
      claim.context.container !== "video/x-flv" ||
      claim.context.sourceKind !== "encoder_ingress" ||
      !/^[a-f0-9]{32}$/.test(claim.context.providerInputId)
    )
      throw Error();
  } catch {
    throw Error("CAPTURE_DISPATCH_UNAVAILABLE");
  }
  const runtime = createBroadcastCaptureRuntime({ token, claim, spoolRoot, fetcher });
  let ingress;
  try {
    await runtime.coordinator.validateCurrent({
      sessionId: claim.sessionId,
      eventVersion: claim.eventVersion,
    });
    if (signal?.aborted) throw Error("CAPTURE_DISPATCH_ABORTED");
    ingress = await openIngress({ claim, coordinator: runtime.coordinator, signal });
    if (!ingress || typeof ingress.close !== "function" || !ingress.source)
      throw Error("CAPTURE_DISPATCH_INVALID");
    await runtime.coordinator.validateCurrent({
      sessionId: claim.sessionId,
      eventVersion: claim.eventVersion,
    });
    const result = await runtime.run({
      source: ingress.source,
      openSink: createSinkFactory({ coordinator: runtime.coordinator, claim }),
      signal,
    });
    await runtime.coordinator.stop();
    return { dispatched: true, ...result, transportStopped: true };
  } catch (error) {
    try {
      await runtime.coordinator.stop();
    } catch {
      throw Error("CAPTURE_DISPATCH_INTERRUPTED_CLEANUP_UNCONFIRMED");
    }
    throw error;
  } finally {
    runtime.stop();
    ingress?.source?.destroy?.();
    if (typeof ingress?.close === "function")
      try {
        await ingress.close();
      } catch {
        throw Error("CAPTURE_DISPATCH_INGRESS_CLOSE_UNCONFIRMED");
      }
  }
}
