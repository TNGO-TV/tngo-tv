import { env } from "cloudflare:workers";
import {
  pendingBroadcastCapture,
  completeBroadcastCaptureStart,
  stopDispatchedBroadcastCapture,
} from "../../../../lib/server/broadcast-capture-control";
import { readChannelSecret } from "../../../../lib/server/channel-secret-store";
import { getD1 } from "../../../../db";
import { createBroadcastCaptureBridge } from "../../../../lib/server/broadcast-capture-bridge";
import { validRecoveryAuthorization } from "../../../../lib/server/media-recovery-auth";
import { readJsonBody } from "../../../../lib/server/json-body";
import { MUX_RTMPS_INGEST_URL } from "../../../../lib/server/mux-api";

const headers = { "cache-control": "private, no-store", pragma: "no-cache" };
function bytes(value: unknown, maximum: number) {
  if (
    typeof value !== "string" ||
    value.length > Math.ceil(maximum / 3) * 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  )
    throw Error("CAPTURE_BODY_INVALID");
  const decoded = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  if (!decoded.length || decoded.length > maximum) throw Error("CAPTURE_BODY_INVALID");
  return decoded;
}
export async function POST(request: Request) {
  if (
    request.headers.has("origin") ||
    request.headers.has("cookie") ||
    request.headers.has("content-encoding") ||
    !validRecoveryAuthorization(request, env.TNGO_BROADCAST_CAPTURE_TOKEN)
  )
    return Response.json({ code: "CAPTURE_UNAUTHORIZED" }, { status: 401, headers });
  if (
    env.TNGO_BROADCAST_CAPTURE_ENABLED !== "true" ||
    !env.TNGO_BROADCAST_CAPTURE_OWNER_EMAIL ||
    !env.BUCKET
  )
    return Response.json({ code: "CAPTURE_UNAVAILABLE" }, { status: 503, headers });
  try {
    const value = await readJsonBody(request, 1_420_000);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw Error("CAPTURE_BODY_INVALID");
    const input = value as Record<string, unknown>;
    const shapes: Record<string, string> = {
      pending: "action",
      stop: "action,sessionId",
      ready: "action,eventVersion,sessionId",
      secret: "action,eventVersion,sessionId",
      claim: "action,container,eventId,eventVersion,idempotencyKey,startClaimId",
      inspect: "action,sessionId",
      validateCurrent: "action,eventVersion,sessionId",
      executionBinding: "action,eventVersion,sessionId",
      heartbeat: "action,eventVersion,sessionId,version",
      interrupt: "action,eventVersion,sessionId,version",
      receipt: "action,eventVersion,receipt,receiptIndex,sessionId,version",
      recoverReceipt: "action,eventVersion,receipt,receiptIndex,sessionId,version",
    };
    const action = String(input.action),
      expected = shapes[action];
    if (
      !expected ||
      Object.keys(input)
        .filter((k) => k !== "segment" || !["receipt", "recoverReceipt"].includes(action))
        .sort()
        .join(",") !== expected
    )
      throw Error("CAPTURE_BODY_INVALID");
    const bridge = createBroadcastCaptureBridge({
      db: getD1(),
      bucket: env.BUCKET,
      actor: env.TNGO_BROADCAST_CAPTURE_OWNER_EMAIL,
    });
    const mutation = {
      sessionId: input.sessionId as string,
      version: input.version as number,
      eventVersion: input.eventVersion as number,
    };
    let result;
    if (action === "pending")
      result = await pendingBroadcastCapture({
        db: getD1(),
        bucket: env.BUCKET,
        actor: env.TNGO_BROADCAST_CAPTURE_OWNER_EMAIL,
      });
    else if (action === "stop")
      result = await stopDispatchedBroadcastCapture(
        { db: getD1(), bucket: env.BUCKET, actor: env.TNGO_BROADCAST_CAPTURE_OWNER_EMAIL },
        mutation.sessionId,
      );
    else if (action === "ready")
      result = await completeBroadcastCaptureStart(
        { db: getD1(), bucket: env.BUCKET, actor: env.TNGO_BROADCAST_CAPTURE_OWNER_EMAIL },
        { sessionId: mutation.sessionId, eventVersion: mutation.eventVersion },
      );
    else if (action === "secret") {
      const binding = await bridge.executionBinding({
        sessionId: mutation.sessionId,
        eventVersion: mutation.eventVersion,
      });
      const secret = await readChannelSecret<{ url: string; streamKey: string }>({
        channelId: binding.channelId,
        secretId: binding.secretId,
        provider: "mux",
        expectedSubjectType: "live_event",
        expectedSubjectId: binding.eventId,
        expectedPurpose: "live_ingest_key",
      });
      const url = new URL(secret.url);
      if (
        url.protocol !== "rtmps:" ||
        url.hostname !== "global-live.mux.com" ||
        !["", "443"].includes(url.port) ||
        !["/app", "/app/"].includes(url.pathname) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw Error("CAPTURE_PROVIDER_INVALID");
      const current = await bridge.executionBinding({
        sessionId: mutation.sessionId,
        eventVersion: mutation.eventVersion,
      });
      if (JSON.stringify(current) !== JSON.stringify(binding))
        throw Error("CAPTURE_BINDING_CHANGED");
      result = {
        sessionId: binding.sessionId,
        eventId: binding.eventId,
        secret: { url: MUX_RTMPS_INGEST_URL, streamKey: secret.streamKey },
      };
    } else if (action === "claim")
      result = await bridge.claim({
        eventId: input.eventId as string,
        eventVersion: input.eventVersion as number,
        startClaimId: input.startClaimId as string,
        container: input.container as string,
        idempotencyKey: input.idempotencyKey as string,
      });
    else if (action === "inspect") result = await bridge.inspect(mutation.sessionId);
    else if (action === "validateCurrent" || action === "executionBinding")
      result = await bridge[action]({
        sessionId: mutation.sessionId,
        eventVersion: mutation.eventVersion,
      });
    else if (action === "receipt" || action === "recoverReceipt")
      result = await bridge[action === "receipt" ? "receipt" : "recoverStoredReceipt"]({
        ...mutation,
        receiptIndex: input.receiptIndex as number,
        receipt: bytes(input.receipt, 8192),
        ...(input.segment === undefined ? {} : { segment: bytes(input.segment, 1024 * 1024) }),
      });
    else result = await bridge[action as "heartbeat" | "interrupt"](mutation);
    return Response.json(result, { headers });
  } catch {
    return Response.json({ code: "CAPTURE_OPERATION_REJECTED" }, { status: 409, headers });
  }
}
