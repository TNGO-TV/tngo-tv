import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import {
  streamVideoPlaybackPolicyValid,
  verifyStreamWebhook,
  type StreamVideo,
} from "../../../../lib/server/cloudflare-stream";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";
import {
  persistStreamVideoState,
  STREAM_WEBHOOK_TARGET_SQL,
} from "../../../../lib/server/stream-state";

type StreamWebhookPayload = StreamVideo & {
  uid: string;
  creator?: string | null;
};

type StreamTarget = {
  assetId: string;
  mediaId: string;
  organizationId: string;
  jobId: string;
  providerAssetId: string | null;
  snapshot: string;
};

async function readCappedBody(request: Request, maximumBytes: number) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        throw new Error("STREAM_WEBHOOK_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > 256 * 1024) {
    return apiError("STREAM_WEBHOOK_TOO_LARGE", "The Stream webhook body is too large.", 413);
  }
  let rawBody = "";
  try {
    rawBody = await readCappedBody(request, 256 * 1024);
  } catch {
    return apiError("STREAM_WEBHOOK_TOO_LARGE", "The Stream webhook body is too large.", 413);
  }
  let verified = false;
  try {
    verified = await verifyStreamWebhook(rawBody, request.headers.get("webhook-signature"));
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.stream.verify", error, { request, status: 503 });
    return apiError("STREAM_WEBHOOK_NOT_CONFIGURED", "The Stream webhook cannot be verified.", 503);
  }
  if (!verified)
    return apiError("STREAM_WEBHOOK_UNAUTHORIZED", "The Stream webhook signature is invalid.", 401);

  let payload: StreamWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as StreamWebhookPayload;
  } catch {
    return apiError("INVALID_STREAM_WEBHOOK", "The Stream webhook body is invalid.");
  }
  if (!/^[a-f0-9]{32}$/i.test(payload.uid) || payload.creator !== "tngo-org_tngo") {
    return Response.json({ accepted: true, ignored: true }, { status: 202 });
  }
  if (!streamVideoPlaybackPolicyValid(payload)) {
    return Response.json(
      { accepted: true, ignored: true, reason: "signed_playback_required" },
      { status: 202 },
    );
  }
  const metadataAssetId =
    typeof payload.meta?.tngoAssetId === "string" ? payload.meta.tngoAssetId : "";
  const metadataName = typeof payload.meta?.name === "string" ? payload.meta.name : "";
  const metadataAttempt = Number(payload.meta?.tngoAttempt);
  if (metadataAssetId && !/^asset_[a-f0-9-]{20,80}$/i.test(metadataAssetId)) {
    return Response.json({ accepted: true, ignored: true }, { status: 202 });
  }
  const expectedName =
    metadataAttempt <= 1
      ? `tngo:${metadataAssetId}`
      : `tngo:${metadataAssetId}:attempt:${metadataAttempt}`;
  if (
    !metadataAssetId ||
    !Number.isSafeInteger(metadataAttempt) ||
    metadataAttempt < 1 ||
    metadataAttempt > 10_000 ||
    metadataName !== expectedName
  ) {
    return Response.json({ accepted: true, ignored: true }, { status: 202 });
  }

  const db = getD1();
  const target = await db
    .prepare(`${STREAM_WEBHOOK_TARGET_SQL} LIMIT 1`)
    .bind(payload.uid, payload.uid, payload.uid, metadataAttempt, payload.uid, metadataAssetId)
    .first<StreamTarget>();
  if (!target) return Response.json({ accepted: true, ignored: true }, { status: 202 });
  if (target.assetId !== metadataAssetId) {
    return Response.json({ accepted: true, ignored: true }, { status: 202 });
  }

  const payloadSha256 = await sha256Hex(rawBody);
  const providerEventId = await sha256Hex(
    `${payload.uid}|${payload.modified ?? ""}|${payload.status?.state ?? ""}|${payload.status?.pctComplete ?? ""}|${payloadSha256}`,
  );
  const receiptId = `stream_webhook_${providerEventId.slice(0, 32)}`;
  const receivedAt = new Date().toISOString();
  const receipt = await db
    .prepare(
      `
      INSERT OR IGNORE INTO provider_webhook_receipts
        (id, provider, provider_event_id, payload_sha256, status, created_at, processed_at)
      VALUES (?, 'cloudflare_stream', ?, ?, 'received', ?, NULL)
    `,
    )
    .bind(receiptId, providerEventId, payloadSha256, receivedAt)
    .run();
  if (Number(receipt.meta.changes ?? 0) === 0) {
    const priorReceipt = await db
      .prepare(
        `
        SELECT status FROM provider_webhook_receipts
        WHERE id = ? AND provider = 'cloudflare_stream' AND provider_event_id = ?
        LIMIT 1
      `,
      )
      .bind(receiptId, providerEventId)
      .first<{ status: string }>();
    if (priorReceipt?.status === "processed") {
      return Response.json({ accepted: true, replayed: true });
    }
  }
  const claimTime = new Date().toISOString();
  const staleClaimTime = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await db
    .prepare(
      `
      UPDATE provider_webhook_receipts
      SET status = 'received', processed_at = NULL
      WHERE id = ? AND provider = 'cloudflare_stream'
        AND provider_event_id = ? AND status = 'processing'
        AND processed_at IS NOT NULL AND processed_at < ?
    `,
    )
    .bind(receiptId, providerEventId, staleClaimTime)
    .run();
  const receiptClaim = await db
    .prepare(
      `
      UPDATE provider_webhook_receipts
      SET status = 'processing', processed_at = ?
      WHERE id = ? AND provider = 'cloudflare_stream'
        AND provider_event_id = ? AND status = 'received'
    `,
    )
    .bind(claimTime, receiptId, providerEventId)
    .run();
  if (Number(receiptClaim.meta.changes ?? 0) !== 1) {
    const current = await db
      .prepare(
        `
        SELECT status FROM provider_webhook_receipts
        WHERE id = ? AND provider = 'cloudflare_stream' AND provider_event_id = ?
        LIMIT 1
      `,
      )
      .bind(receiptId, providerEventId)
      .first<{ status: string }>();
    if (current?.status === "processed") {
      return Response.json({ accepted: true, replayed: true, status: "processed" });
    }
    return Response.json(
      {
        error: "STREAM_RECEIPT_IN_PROGRESS",
        message: "This Stream event is still being applied; retrying is safe.",
      },
      { status: 503, headers: { "retry-after": "60", "cache-control": "no-store" } },
    );
  }

  let state;
  try {
    state = await persistStreamVideoState(
      db,
      {
        jobId: target.jobId,
        assetId: target.assetId,
        mediaId: target.mediaId,
        organizationId: target.organizationId,
        previousProviderAssetId: target.providerAssetId,
        webhook: {
          snapshot: target.snapshot,
          attempt: metadataAttempt,
          receiptId,
          providerEventId,
          payloadSha256,
          claimedAt: claimTime,
        },
      },
      payload,
      "cloudflare-stream@system.tngo.tv",
      receiptId,
      "media.stream.webhook",
    );
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.stream.reconcile", error, { request, status: 503 });
    await db
      .prepare(
        `
        UPDATE provider_webhook_receipts
        SET status = 'received', processed_at = NULL
        WHERE id = ? AND provider = 'cloudflare_stream' AND provider_event_id = ?
          AND payload_sha256 = ? AND status = 'processing' AND processed_at = ?
      `,
      )
      .bind(receiptId, providerEventId, payloadSha256, claimTime)
      .run();
    return apiError(
      "STREAM_STATE_CONFLICT",
      "The Stream event could not be reconciled safely and will be retried.",
      503,
    );
  }

  return Response.json({ accepted: true, status: state.jobStatus });
}
