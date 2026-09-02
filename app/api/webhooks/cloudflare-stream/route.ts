import { getD1 } from "../../../../db";
import {
  streamVideoPlaybackPolicyValid,
  verifyStreamWebhook,
  type StreamVideo,
} from "../../../../lib/server/cloudflare-stream";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";
import { persistStreamVideoState } from "../../../../lib/server/stream-state";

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
  } catch {
    return apiError("STREAM_WEBHOOK_NOT_CONFIGURED", "The Stream webhook cannot be verified.", 503);
  }
  if (!verified) return apiError("STREAM_WEBHOOK_UNAUTHORIZED", "The Stream webhook signature is invalid.", 401);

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
    return Response.json({ accepted: true, ignored: true, reason: "signed_playback_required" }, { status: 202 });
  }
  const metadataAssetId = typeof payload.meta?.tngoAssetId === "string" ? payload.meta.tngoAssetId : "";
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
    .prepare(`
      SELECT ma.id AS assetId, ma.organization_id AS organizationId, ocm.id AS mediaId,
             mpj.id AS jobId, ma.provider_asset_id AS providerAssetId
      FROM media_assets ma
      JOIN media_processing_jobs mpj
        ON mpj.asset_id = ma.id AND mpj.organization_id = ma.organization_id
       AND mpj.job_type = 'adaptive_package' AND mpj.provider = 'cloudflare_stream'
      JOIN official_channel_media ocm
        ON ocm.archive_asset_id = ma.id AND ocm.organization_id = ma.organization_id
       AND ocm.media_kind = 'video'
       AND (
         (ocm.inclusion_status = 'included_private' AND ocm.release_status = 'draft_only')
         OR
         (ocm.inclusion_status = 'included_public' AND ocm.release_status = 'public_preview')
       )
       AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
      JOIN media_uploads mu
        ON mu.asset_id = ma.id AND mu.organization_id = ma.organization_id
       AND mu.target_media_id = ocm.id
       AND (
         (
           ma.archive_provider = 'r2_owned'
           AND mu.status = 'archive_validated'
           AND mu.archive_verification_status = 'verified'
           AND mu.archive_verified_at IS NOT NULL
         )
         OR
         (
           ma.archive_provider = 'cloudflare_stream'
           AND ma.video_provider = 'cloudflare_stream'
           AND ma.provider_asset_id = ?
           AND mu.provider_upload_id = 'stream-tus:' || ?
           AND EXISTS (
             SELECT 1 FROM stream_direct_uploads direct
             WHERE direct.upload_id = mu.id
               AND direct.organization_id = mu.organization_id
               AND direct.provider_asset_id = ?
               AND direct.status IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error')
           )
         )
       )
      WHERE ma.organization_id = 'org_tngo'
        AND mpj.attempts = ?
        AND (
          ma.provider_asset_id = ?
          OR (ma.status <> 'ready' AND ma.id = ?)
        )
      LIMIT 1
    `)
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
    .prepare(`
      INSERT OR IGNORE INTO provider_webhook_receipts
        (id, provider, provider_event_id, payload_sha256, status, created_at, processed_at)
      VALUES (?, 'cloudflare_stream', ?, ?, 'received', ?, NULL)
    `)
    .bind(receiptId, providerEventId, payloadSha256, receivedAt)
    .run();
  if (Number(receipt.meta.changes ?? 0) === 0) {
    const priorReceipt = await db
      .prepare(`
        SELECT status FROM provider_webhook_receipts
        WHERE id = ? AND provider = 'cloudflare_stream' AND provider_event_id = ?
        LIMIT 1
      `)
      .bind(receiptId, providerEventId)
      .first<{ status: string }>();
    if (priorReceipt?.status === "processed") {
      return Response.json({ accepted: true, replayed: true });
    }
  }
  const claimTime = new Date().toISOString();
  const staleClaimTime = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await db
    .prepare(`
      UPDATE provider_webhook_receipts
      SET status = 'received', processed_at = NULL
      WHERE id = ? AND provider = 'cloudflare_stream'
        AND provider_event_id = ? AND status = 'processing'
        AND processed_at IS NOT NULL AND processed_at < ?
    `)
    .bind(receiptId, providerEventId, staleClaimTime)
    .run();
  const receiptClaim = await db
    .prepare(`
      UPDATE provider_webhook_receipts
      SET status = 'processing', processed_at = ?
      WHERE id = ? AND provider = 'cloudflare_stream'
        AND provider_event_id = ? AND status = 'received'
    `)
    .bind(claimTime, receiptId, providerEventId)
    .run();
  if (Number(receiptClaim.meta.changes ?? 0) !== 1) {
    const current = await db
      .prepare(`
        SELECT status FROM provider_webhook_receipts
        WHERE id = ? AND provider = 'cloudflare_stream' AND provider_event_id = ?
        LIMIT 1
      `)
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
      },
      payload,
      "cloudflare-stream@system.tngotv.com",
      receiptId,
      "media.stream.webhook",
    );
  } catch {
    await db
      .prepare(`
        UPDATE provider_webhook_receipts
        SET status = 'received', processed_at = NULL
        WHERE id = ? AND status = 'processing'
      `)
      .bind(receiptId)
      .run();
    return apiError(
      "STREAM_STATE_CONFLICT",
      "The Stream event could not be reconciled safely and will be retried.",
      503,
    );
  }

  const completedReceipt = await db
    .prepare(`
      UPDATE provider_webhook_receipts
      SET status = 'processed', processed_at = ?
      WHERE id = ? AND status = 'processing'
    `)
    .bind(new Date().toISOString(), receiptId)
    .run();
  if (Number(completedReceipt.meta.changes ?? 0) !== 1) {
    const current = await db
      .prepare(`SELECT status FROM provider_webhook_receipts WHERE id = ? LIMIT 1`)
      .bind(receiptId)
      .first<{ status: string }>();
    if (current?.status !== "processed") {
      return apiError(
        "STREAM_RECEIPT_NOT_FINALIZED",
        "The Stream event was applied but its receipt was not finalized; retrying is safe.",
        503,
      );
    }
  }

  return Response.json({ accepted: true, status: state.jobStatus });
}
