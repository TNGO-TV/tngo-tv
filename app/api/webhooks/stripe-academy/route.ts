import { logError } from "../../../../lib/server/log";
import { handleMembership } from "../../../../lib/server/stripe-webhook/membership";
import { fulfilD1PaymentEvent } from "../../../../lib/server/academy-d1-checkout";
import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";
import { StripeAcademyError } from "../../../../lib/server/stripe-academy";
import { readSignedEvent } from "../../../../lib/server/stripe-webhook/signature";
import { handleShop } from "../../../../lib/server/stripe-webhook/shop";
import { handleTransfer } from "../../../../lib/server/stripe-webhook/settlements";
import { handleBilling } from "../../../../lib/server/stripe-webhook/billing-orders";
import { handleCreator } from "../../../../lib/server/stripe-webhook/creator-subscriptions";

function transientResponse() {
  return Response.json(
    {
      error: "STRIPE_WEBHOOK_RETRY",
      message: "The Stripe event could not be committed safely; retrying is safe.",
    },
    { status: 503, headers: { "cache-control": "no-store", "retry-after": "30" } },
  );
}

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
    // No TNGO record answers to this event: acknowledge it so Stripe stops retrying.
    return Response.json(
      { accepted: true, eventId: event.id, status: "ignored", outcome: "event_type_unhandled" },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    if (reason instanceof StripeAcademyError) {
      if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
        logError("payments.webhook.provider", reason, {
          request,
          status: Math.max(500, reason.status),
        });
      return apiError(reason.code, reason.message, Math.max(500, reason.status));
    }
    if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
      logError("payments.webhook.process", reason, { request, status: 503 });
    return transientResponse();
  }
}
