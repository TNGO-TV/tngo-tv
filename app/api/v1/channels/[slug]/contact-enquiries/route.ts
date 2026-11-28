import { verifyTurnstile } from "../../../../../../lib/server/turnstile";
import { getD1 } from "../../../../../../db";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError, requestId, requireSameOrigin } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ slug: string }> };

type EnquiryRequest = {
  routeId?: string;
  name?: string;
  replyEmail?: string;
  country?: string;
  subject?: string;
  message?: string;
  consentConfirmed?: boolean;
  website?: string;
};

function plainText(value: unknown, maximum: number) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, maximum);
}

function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(value);
}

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
        throw new Error("ENQUIRY_TOO_LARGE");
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

export async function POST(request: Request, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (process.env.TURNSTILE_SECRET_KEY) {
    const denied = await verifyTurnstile(request, "brand_contact");
    if (denied) return denied;
  }
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > 12 * 1024) {
    return apiError("ENQUIRY_TOO_LARGE", "The enquiry is too large.", 413);
  }
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return apiError("IDEMPOTENCY_KEY_REQUIRED", "A safe submission key is required.");
  }

  let rawBody = "";
  try {
    rawBody = await readCappedBody(request, 12 * 1024);
  } catch {
    return apiError("ENQUIRY_TOO_LARGE", "The enquiry is too large.", 413);
  }
  let payload: EnquiryRequest;
  try {
    payload = JSON.parse(rawBody) as EnquiryRequest;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const { slug } = await context.params;
  const configured = await getVerifiedBrandChannel(slug);
  if (!configured)
    return apiError("CHANNEL_NOT_FOUND", "The official brand channel was not found.", 404);
  const routeId = plainText(payload.routeId, 64);
  const recipient = configured.contact.recipients.find((candidate) => candidate.id === routeId);
  if (!recipient) return apiError("ENQUIRY_ROUTE_INVALID", "Choose a valid enquiry route.");

  const name = plainText(payload.name, 120);
  const replyEmail = plainText(payload.replyEmail, 254).toLowerCase();
  const country = plainText(payload.country, 100);
  const subject = plainText(payload.subject, 160);
  const message = plainText(payload.message, 2_000);
  const honeypot = plainText(payload.website, 200);
  if (honeypot) {
    return Response.json(
      { accepted: true, reference: "TNGO-RECEIVED" },
      { status: 202, headers: { "cache-control": "no-store" } },
    );
  }
  if (!name || !validEmail(replyEmail) || !subject || message.length < 10) {
    return apiError(
      "ENQUIRY_FIELDS_REQUIRED",
      "Enter your name, a valid email, a subject and a complete message.",
    );
  }
  if (payload.consentConfirmed !== true) {
    return apiError(
      "ENQUIRY_CONSENT_REQUIRED",
      "Confirm that TNGO may store and route this enquiry.",
    );
  }

  const db = getD1();
  const channel = await db
    .prepare(
      `
      SELECT id, organization_id AS organizationId
      FROM channels
      WHERE organization_id = 'org_tngo' AND id = ? AND slug = ?
        AND channel_type = 'manufacturer'
        AND verification_status = 'verified'
        AND publishing_status = 'active'
      LIMIT 1
    `,
    )
    .bind(configured.id, configured.slug)
    .first<{ id: string; organizationId: string }>();
  if (!channel)
    return apiError("CHANNEL_NOT_FOUND", "The verified official channel is unavailable.", 404);

  const normalizedRequest = JSON.stringify({
    channelId: channel.id,
    routeId,
    name,
    replyEmail,
    country,
    subject,
    message,
    consentConfirmed: true,
  });
  const createRequestSha256 = await sha256Hex(normalizedRequest);
  const existing = await db
    .prepare(
      `
      SELECT public_reference AS publicReference,
             create_request_sha256 AS createRequestSha256
      FROM brand_enquiries
      WHERE organization_id = ? AND create_idempotency_key = ?
      LIMIT 1
    `,
    )
    .bind(channel.organizationId, idempotencyKey)
    .first<{ publicReference: string; createRequestSha256: string }>();
  if (existing) {
    if (existing.createRequestSha256 !== createRequestSha256) {
      return apiError(
        "IDEMPOTENCY_CONFLICT",
        "This submission key was already used for a different enquiry.",
        409,
      );
    }
    return Response.json(
      { accepted: true, reference: existing.publicReference, replayed: true },
      { headers: { "cache-control": "no-store" } },
    );
  }

  const recentSince = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const clientAddress = plainText(request.headers.get("cf-connecting-ip"), 64) || "unavailable";
  const clientFingerprint = await sha256Hex(`tngo-brand-enquiry|${clientAddress}`);
  const publicActorEmail = `public-contact+${clientFingerprint.slice(0, 32)}@system.tngo.tv`;
  const recent = await db
    .prepare(
      `
      SELECT COUNT(*) AS totalCount,
             COALESCE(SUM(CASE WHEN channel_id = ? THEN 1 ELSE 0 END), 0) AS channelCount,
             COALESCE(SUM(CASE WHEN channel_id = ? AND reply_email = ? THEN 1 ELSE 0 END), 0) AS emailCount
      FROM brand_enquiries
      WHERE organization_id = ? AND created_at >= ?
    `,
    )
    .bind(channel.id, channel.id, replyEmail, channel.organizationId, recentSince)
    .first<{ totalCount: number; channelCount: number; emailCount: number }>();
  const recentClient = await db
    .prepare(
      `
      SELECT COUNT(*) AS count
      FROM audit_events
      WHERE organization_id = ? AND actor_email = ?
        AND action = 'brand_enquiry.created' AND created_at >= ?
    `,
    )
    .bind(channel.organizationId, publicActorEmail, recentSince)
    .first<{ count: number }>();
  if (
    Number(recent?.emailCount ?? 0) >= 3 ||
    Number(recentClient?.count ?? 0) >= 5 ||
    Number(recent?.channelCount ?? 0) >= 30 ||
    Number(recent?.totalCount ?? 0) >= 100
  ) {
    return apiError(
      "ENQUIRY_RATE_LIMIT",
      "Please wait before sending another enquiry to this brand.",
      429,
    );
  }

  const now = new Date().toISOString();
  const date = now.slice(2, 10).replaceAll("-", "");
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
  const publicReference = `TNGO-${date}-${suffix}`;
  const enquiryId = `brand_enquiry_${crypto.randomUUID()}`;
  const messageSha256 = await sha256Hex(message);
  try {
    const [insertResult] = await db.batch([
      db
        .prepare(
          `
          INSERT INTO brand_enquiries
            (id, public_reference, organization_id, channel_id,
             recipient_label, recipient_email, sender_name, reply_email,
             country, subject, message, message_sha256,
             create_idempotency_key, create_request_sha256,
             status, consent_confirmed, created_at, updated_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 1, ?, ?
          WHERE (SELECT COUNT(*) FROM brand_enquiries
                 WHERE organization_id = ? AND created_at >= ?) < 100
            AND (SELECT COUNT(*) FROM brand_enquiries
                 WHERE organization_id = ? AND channel_id = ? AND created_at >= ?) < 30
            AND (SELECT COUNT(*) FROM brand_enquiries
                 WHERE organization_id = ? AND channel_id = ? AND reply_email = ? AND created_at >= ?) < 3
            AND (SELECT COUNT(*) FROM audit_events
                 WHERE organization_id = ? AND actor_email = ?
                   AND action = 'brand_enquiry.created' AND created_at >= ?) < 5
        `,
        )
        .bind(
          enquiryId,
          publicReference,
          channel.organizationId,
          channel.id,
          recipient.label,
          recipient.email,
          name,
          replyEmail,
          country,
          subject,
          message,
          messageSha256,
          idempotencyKey,
          createRequestSha256,
          now,
          now,
          channel.organizationId,
          recentSince,
          channel.organizationId,
          channel.id,
          recentSince,
          channel.organizationId,
          channel.id,
          replyEmail,
          recentSince,
          channel.organizationId,
          publicActorEmail,
          recentSince,
        ),
      db
        .prepare(
          `
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          SELECT ?, ?, ?, 'brand_enquiry.created', 'brand_enquiry', ?, ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM brand_enquiries WHERE id = ? AND organization_id = ?)
        `,
        )
        .bind(
          `audit_${crypto.randomUUID()}`,
          channel.organizationId,
          publicActorEmail,
          enquiryId,
          requestId(request),
          JSON.stringify({ channelId: channel.id, routeId, publicReference }),
          now,
          enquiryId,
          channel.organizationId,
        ),
    ]);
    if (Number(insertResult.meta?.changes ?? 0) !== 1) {
      return apiError(
        "ENQUIRY_RATE_LIMIT",
        "Please wait before sending another enquiry to this brand.",
        429,
      );
    }
  } catch {
    return apiError(
      "ENQUIRY_SAVE_CONFLICT",
      "The enquiry could not be saved safely. Retrying is safe.",
      409,
    );
  }

  return Response.json(
    { accepted: true, reference: publicReference },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
