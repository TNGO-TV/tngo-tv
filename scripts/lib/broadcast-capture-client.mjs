import { createHash } from "node:crypto";
import { createPrivateBroadcastSpoolReader } from "./broadcast-capture-spool.mjs";
const canonical = (value) =>
  Array.isArray(value)
    ? "[" + value.map(canonical).join(",") + "]"
    : value && typeof value === "object"
      ? "{" +
        Object.entries(value)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, v]) => JSON.stringify(k) + ":" + canonical(v))
          .join(",") +
        "}"
      : JSON.stringify(value);
/** Outbound-only client. No listener, provider request, automatic retry or
 * credential file installation. A lost response stops forwarding; custody stays. */
export function createBroadcastCaptureClient({
  token,
  claim,
  spoolRoot,
  fetcher = fetch,
  timeoutMs = 15000,
  startOnFirstSegment = false,
}) {
  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    !claim?.context ||
    claim.context.sourceSessionId !== claim.sessionId ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 50 ||
    timeoutMs > 20000
  )
    throw Error("CAPTURE_CLIENT_INVALID");
  const storage = createPrivateBroadcastSpoolReader(spoolRoot),
    context = claim.context;
  const session = {
    id: claim.sessionId,
    organization_id: context.organizationId,
    channel_id: context.channelId,
    event_id: context.eventId,
    source_event_version: context.eventVersion,
    provider_input_id: context.providerInputId,
    container: context.container,
    context_sha256: createHash("sha256").update(canonical(context)).digest("hex"),
  };
  async function call(action, input) {
    if (input.sessionId !== claim.sessionId) throw Error("CAPTURE_CLIENT_BINDING_INVALID");
    try {
      const response = await fetcher("https://tngo.tv/api/internal/broadcast-capture", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify({ action, ...input }),
      });
      if (!response.ok || response.redirected || !response.body) throw Error();
      const reader = response.body.getReader();
      let length = 0;
      const chunks = [];
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.length;
          if (length > 65536) {
            await reader.cancel();
            throw Error();
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (result.sessionId !== claim.sessionId || result.eventId !== claim.eventId) throw Error();
      return result;
    } catch {
      throw Error("CAPTURE_CLIENT_UNAVAILABLE");
    }
  }
  let startAttempted = false;
  async function receipt(input, recovery = false) {
    const bytes = await storage.readReceipt(session, input.receiptIndex),
      row = JSON.parse(bytes.toString("utf8"));
    const segment =
      row.kind === "original_segment" ? await storage.readSegment(session, row.file) : undefined;
    const accepted = await call(recovery ? "recoverReceipt" : "receipt", {
      ...input,
      receipt: bytes.toString("base64"),
      ...(segment ? { segment: segment.toString("base64") } : {}),
    });
    if (!recovery && startOnFirstSegment && segment && !startAttempted) {
      startAttempted = true;
      return call("ready", { sessionId: input.sessionId, eventVersion: accepted.eventVersion });
    }
    return accepted;
  }
  async function recoverAvailablePrefix(input) {
    if (input.sessionId !== claim.sessionId) throw Error("CAPTURE_CLIENT_BINDING_INVALID");
    const boundary = await storage.readJournalBoundary(session);
    let latest = await call("inspect", { sessionId: claim.sessionId });
    for (let index = 1; index <= boundary.completeReceipts; index++)
      latest = await receipt(
        {
          sessionId: claim.sessionId,
          version: latest.version,
          eventVersion: latest.eventVersion,
          receiptIndex: index,
        },
        true,
      );
    return {
      ...latest,
      ...boundary,
      verificationScope: "committed_prefix_only",
      forwardingAuthorized: false,
    };
  }
  async function readSecret(descriptor) {
    if (
      descriptor?.channelId !== context.channelId ||
      descriptor.expectedSubjectId !== context.eventId ||
      descriptor.provider !== "cloudflare_stream" ||
      descriptor.expectedSubjectType !== "live_event" ||
      descriptor.expectedPurpose !== "live_ingest_key"
    )
      throw Error("CAPTURE_CLIENT_BINDING_INVALID");
    const current = await call("inspect", { sessionId: claim.sessionId });
    const binding = await call("executionBinding", {
      sessionId: claim.sessionId,
      eventVersion: current.eventVersion,
    });
    if (descriptor.secretId !== binding.secretId) throw Error("CAPTURE_CLIENT_BINDING_INVALID");
    return (
      await call("secret", { sessionId: claim.sessionId, eventVersion: current.eventVersion })
    ).secret;
  }
  return {
    stop: () => call("stop", { sessionId: claim.sessionId }),
    readSecret,
    recoverAvailablePrefix,
    inspect: (id) => call("inspect", { sessionId: id }),
    heartbeat: (input) => call("heartbeat", input),
    validateCurrent: (input) => call("validateCurrent", input),
    executionBinding: (input) => call("executionBinding", input),
    ready: (input) => call("ready", input),
    interrupt: (input) => call("interrupt", input),
    acceptReceipt: (input) => receipt(input),
    recoverReceipt: (input) => receipt(input, true),
  };
}
