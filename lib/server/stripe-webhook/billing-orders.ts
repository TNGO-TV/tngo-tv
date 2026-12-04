import { applyBillingEvent } from "../native-billing";
import { getD1 } from "../../../db";
import { sha256Hex } from "../crypto";
import { type StripeWebhookEvent } from "./types";
import { reverseHeldSettlements } from "./settlements";

export async function handleBilling(event: StripeWebhookEvent, rawBody: string) {
  const billingMetadata = event.dataObject.metadata as Record<string, unknown> | undefined;
  const billingReference = typeof billingMetadata?.billing_order_id === "string";
  const billingReversal =
    ["charge.refunded", "charge.dispute.created"].includes(event.type) &&
    typeof event.dataObject.payment_intent === "string" &&
    (await getD1()
      .prepare("SELECT id FROM billing_orders WHERE stripe_payment_intent_id=?")
      .bind(event.dataObject.payment_intent)
      .first());
  const billing =
    billingReference || billingReversal
      ? await applyBillingEvent(getD1(), event, await sha256Hex(rawBody))
      : null;
  if (billing) {
    await reverseHeldSettlements();
    return Response.json(billing, { headers: { "cache-control": "no-store" } });
  }
  return null;
}
