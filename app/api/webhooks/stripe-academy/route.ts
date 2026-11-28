import { logError } from "../../../../lib/server/log";
import { handleMembership } from "../../../../lib/server/stripe-webhook/membership";
import { fulfilD1PaymentEvent } from "../../../../lib/server/academy-d1-checkout";
import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";
import { StripeAcademyError } from "../../../../lib/server/stripe-academy";
import {
  checkoutEventTypes,
  refundEventTypes,
  disputeEventTypes,
} from "../../../../lib/server/stripe-webhook/events";
import { type WebhookDecision } from "../../../../lib/server/stripe-webhook/types";
import {
  WebhookRequestError,
  recordIgnoredEvent,
  loadPaymentEvent,
  existingEventResponse,
  transientResponse,
} from "../../../../lib/server/stripe-webhook/shared";
import { handleCheckoutEvent } from "../../../../lib/server/stripe-webhook/academy-orders";
import { handleRefundEvent } from "../../../../lib/server/stripe-webhook/refunds";
import { handleDisputeEvent } from "../../../../lib/server/stripe-webhook/disputes";
import { readSignedEvent } from "../../../../lib/server/stripe-webhook/signature";
import { handleShop } from "../../../../lib/server/stripe-webhook/shop";
import { handleTransfer } from "../../../../lib/server/stripe-webhook/settlements";
import { handleBilling } from "../../../../lib/server/stripe-webhook/billing-orders";
import { handleCreator } from "../../../../lib/server/stripe-webhook/creator-subscriptions";

export async function POST(request: Request) {
  const signed = await readSignedEvent(request);
  if (signed instanceof Response) return signed;
  const { event, rawBody } = signed;
  try {
    const shopDatabase = getD1();
    const shopReader =
      typeof shopDatabase.withSession === "function"
        ? shopDatabase.withSession("first-primary")
        : shopDatabase;
    const membership = await handleMembership(shopReader, event, rawBody);
    if (membership) return membership;
    const shop = await handleShop(shopReader, event, rawBody);
    if (shop) return shop;
    const transfer = await handleTransfer(event);
    if (transfer) return transfer;
    const billing = await handleBilling(event, rawBody);
    if (billing) return billing;
    const d1 = await fulfilD1PaymentEvent(event, await sha256Hex(rawBody));
    if (d1) return Response.json(d1, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.webhook.dispatch", error, { request, status: 503 });
    return transientResponse();
  }

  let payloadSha256: string;
  let db: D1Database;
  try {
    payloadSha256 = await sha256Hex(rawBody);
    db = getD1();
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.webhook.receipt", error, { request, status: 503 });
    return transientResponse();
  }

  try {
    const creator = await handleCreator(db, event, payloadSha256);
    if (creator) return creator;
    const existing = await loadPaymentEvent(db, event.id);
    const replay = existingEventResponse(existing, payloadSha256, event.id);
    if (replay) return replay;

    let decision: WebhookDecision;
    if (checkoutEventTypes.has(event.type)) {
      decision = await handleCheckoutEvent(db, event, payloadSha256);
    } else if (refundEventTypes.has(event.type)) {
      decision = await handleRefundEvent(db, event, payloadSha256);
    } else if (disputeEventTypes.has(event.type)) {
      decision = await handleDisputeEvent(db, event, payloadSha256);
    } else {
      decision = await recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        event.objectId,
        null,
        "event_type_unhandled",
      );
    }

    return Response.json(
      {
        accepted: true,
        eventId: event.id,
        status: decision.status,
        outcome: decision.outcomeCode,
        orderId: decision.orderId,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    if (reason instanceof WebhookRequestError) {
      if (
        reason.status >= 500 &&
        !request.signal.aborted &&
        !(reason instanceof Error && reason.name === "AbortError")
      )
        logError("payments.webhook.process", reason, { request, status: reason.status });
      return apiError(reason.code, reason.message, reason.status);
    }
    if (reason instanceof StripeAcademyError) {
      if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
        logError("payments.webhook.provider", reason, {
          request,
          status: Math.max(500, reason.status),
        });
      return apiError(reason.code, reason.message, Math.max(500, reason.status));
    }

    try {
      const raced = await loadPaymentEvent(db, event.id);
      const replay = existingEventResponse(raced, payloadSha256, event.id);
      if (replay) return replay;
    } catch (error) {
      if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
        logError("payments.webhook.replay", error, { request, status: 503 });
      // The common transient response below also covers a failed replay lookup.
    }

    if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
      logError("payments.webhook.process", reason, { request, status: 503 });
    return transientResponse();
  }
}
