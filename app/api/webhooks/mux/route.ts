import { env } from "cloudflare:workers";
import { logError, logEvent } from "../../../../lib/server/log";
import { apiError } from "../../../../lib/server/request";
import {
  parseMuxWebhookEvent,
  readWebhookBody,
  verifyMuxWebhook,
} from "../../../../lib/server/mux-webhook";
import { MUX_ID } from "../../../../lib/server/mux-api";
import { getD1 } from "../../../../db";
import { muxProcessingApi, refreshMuxProcessingForAsset } from "../../../../lib/server/mux-processing";
import { createStudioMux } from "../../../../lib/server/studio-mux";
import { refreshStudioMuxUploadForAsset } from "../../../../lib/server/studio-mux-uploads";

const MAX_BODY_BYTES = 256 * 1024;
const ASSET_EVENTS = new Set(["video.asset.ready", "video.asset.errored"]);

/**
 * Mux webhooks. Every request must carry a valid `mux-signature`. Asset events refresh the TNGO
 * upload or Studio processing job that owns the asset from Mux's own record; other events are
 * acknowledged and logged.
 * Live broadcasts are driven and verified through the Mux API, never from webhook payloads.
 */
export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES)
    return apiError("MUX_WEBHOOK_TOO_LARGE", "The webhook body is too large.", 413);
  let body: string;
  try {
    body = await readWebhookBody(request, MAX_BODY_BYTES);
  } catch {
    return apiError("MUX_WEBHOOK_TOO_LARGE", "The webhook body is too large.", 413);
  }
  if (!(await verifyMuxWebhook(body, request.headers.get("mux-signature"), env.MUX_WEBHOOK_SECRET)))
    return apiError("MUX_WEBHOOK_UNAUTHORIZED", "The webhook signature is invalid.", 401);
  const event = parseMuxWebhookEvent(body);
  if (!event) return apiError("MUX_WEBHOOK_INVALID", "The webhook body is invalid.", 400);
  const objectId = event.object?.id ?? event.data?.id ?? "";
  if (!ASSET_EVENTS.has(event.type) || !MUX_ID.test(objectId)) {
    logEvent(`mux.webhook.${event.type}`, { request, requestId: event.id });
    return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
  }
  try {
    const upload = await refreshStudioMuxUploadForAsset(
      objectId,
      createStudioMux({ tokenId: env.MUX_TOKEN_ID, tokenSecret: env.MUX_TOKEN_SECRET }),
    );
    const job = upload
      ? null
      : await refreshMuxProcessingForAsset(
          getD1(),
          objectId,
          muxProcessingApi(),
          "mux-webhook@system.tngo.tv",
          event.id,
          "media.mux.webhook",
        );
    const outcome = upload?.status ?? job?.jobStatus ?? "unmatched";
    logEvent(`mux.webhook.${event.type}.${outcome}`, {
      request,
      requestId: event.id,
    });
    return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("mux.webhook.asset", error, { request, status: 503 });
    // A 5xx makes Mux retry the delivery later.
    return apiError("MUX_WEBHOOK_RETRY", "The asset could not be refreshed yet.", 503);
  }
}
