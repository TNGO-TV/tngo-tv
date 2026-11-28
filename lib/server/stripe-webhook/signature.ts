import { logError } from "../log";
import { apiError } from "../request";
import { requireStripeTestWebhookSecret, verifyStripeTestWebhook } from "../stripe-academy";
import { type StripeWebhookEvent } from "./types";
import { WebhookRequestError, stripeId, isObject } from "./shared";

const MAXIMUM_WEBHOOK_BYTES = 256 * 1024;

async function readCappedRawBody(request: Request, maximumBytes: number) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const normalized = contentLength.trim();
    if (!/^\d+$/.test(normalized)) {
      throw new WebhookRequestError(
        "STRIPE_WEBHOOK_LENGTH_INVALID",
        "The Stripe webhook content length is invalid.",
        400,
      );
    }
    if (BigInt(normalized) > BigInt(maximumBytes)) {
      throw new WebhookRequestError(
        "STRIPE_WEBHOOK_TOO_LARGE",
        "The Stripe webhook body is too large.",
        413,
      );
    }
  }

  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        throw new WebhookRequestError(
          "STRIPE_WEBHOOK_TOO_LARGE",
          "The Stripe webhook body is too large.",
          413,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new WebhookRequestError(
      "STRIPE_WEBHOOK_ENCODING_INVALID",
      "The Stripe webhook body must be valid UTF-8.",
      400,
    );
  }
}

function parseStripeEvent(value: unknown): StripeWebhookEvent | "live" | null {
  if (!isObject(value) || value.object !== "event") return null;
  if (value.livemode === true) return "live";
  if (value.livemode !== false) return null;
  if (
    typeof value.id !== "string" ||
    !/^evt_[A-Za-z0-9]+$/.test(value.id) ||
    typeof value.type !== "string" ||
    value.type.length < 1 ||
    value.type.length > 200 ||
    !/^[a-z0-9_.]+$/.test(value.type) ||
    !Number.isSafeInteger(value.created) ||
    Number(value.created) < 0 ||
    !isObject(value.data) ||
    !isObject(value.data.object)
  ) {
    return null;
  }

  const dataObject = value.data.object;
  const objectId = stripeId(dataObject.id) ?? value.id;
  return {
    id: value.id,
    type: value.type,
    livemode: false,
    created: Number(value.created),
    dataObject,
    objectId,
  };
}

export async function readSignedEvent(request: Request) {
  let rawBody: string;
  try {
    rawBody = await readCappedRawBody(request, MAXIMUM_WEBHOOK_BYTES);
  } catch (reason) {
    if (reason instanceof WebhookRequestError) {
      return apiError(reason.code, reason.message, reason.status);
    }
    return apiError(
      "STRIPE_WEBHOOK_BODY_UNAVAILABLE",
      "The Stripe webhook body could not be read.",
      400,
    );
  }

  let verified = false;
  try {
    requireStripeTestWebhookSecret();
    verified = await verifyStripeTestWebhook(rawBody, request.headers.get("stripe-signature"));
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.webhook.verify", error, { request, status: 503 });
    return apiError(
      "STRIPE_TEST_WEBHOOK_NOT_CONFIGURED",
      "Payment confirmation is not configured yet.",
      503,
    );
  }
  if (!verified) {
    return apiError("STRIPE_WEBHOOK_UNAUTHORIZED", "The Stripe webhook signature is invalid.", 401);
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody) as unknown;
  } catch {
    return apiError("STRIPE_WEBHOOK_INVALID", "The Stripe webhook body is invalid.", 400);
  }

  const parsed = parseStripeEvent(decoded);
  if (parsed === "live") {
    return apiError(
      "STRIPE_LIVE_EVENT_FORBIDDEN",
      "Live Stripe events are not permitted on the Academy test webhook.",
      400,
    );
  }
  if (!parsed) {
    return apiError("STRIPE_WEBHOOK_INVALID", "The Stripe webhook event is invalid.", 400);
  }
  return { event: parsed, rawBody };
}
