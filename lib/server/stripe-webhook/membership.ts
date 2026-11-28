import type { JsonObject, StripeWebhookEvent } from "./types";
import { sha256Hex } from "../crypto";
export async function handleMembership(
  shopReader: D1Database | D1DatabaseSession,
  event: StripeWebhookEvent,
  rawBody: string,
) {
  if (
    ["charge.refunded", "charge.dispute.created", "refund.created", "refund.updated"].includes(
      event.type,
    )
  ) {
    const o = event.dataObject;
    const charge = event.type === "charge.refunded" ? event.objectId : o.charge;
    const intent = typeof o.payment_intent === "string" ? o.payment_intent : "";
    const payment = await shopReader
      .prepare(
        "SELECT charge_id AS charge,invoice_id AS invoice,payment_intent_id AS intent,account_user_id AS account,stripe_subscription_id AS subscription,amount FROM membership_payments WHERE charge_id=?1 OR (?1='' AND payment_intent_id=?2)",
      )
      .bind(typeof charge === "string" ? charge : "", intent)
      .first<{
        charge: string;
        invoice: string;
        intent: string;
        account: string;
        subscription: string;
        amount: number;
      }>();
    if (payment?.subscription) {
      const { reverseMembershipPayment } = await import("../membership-payments");
      await reverseMembershipPayment(shopReader, event, await sha256Hex(rawBody), payment);
      return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
    }
  }
  if (event.type.startsWith("customer.subscription.") || event.type.startsWith("invoice.")) {
    const details = event.dataObject.subscription_details as { metadata?: JsonObject } | undefined;
    const parent = event.dataObject.parent as { subscription_details?: typeof details } | undefined;
    const metadata = event.dataObject.metadata as JsonObject | undefined;
    if (
      metadata?.tngo_plan_id === "tngo_membership" ||
      (parent?.subscription_details ?? details)?.metadata?.tngo_plan_id === "tngo_membership"
    ) {
      const { membershipEventSubscription, applyMembershipEvent } =
        await import("../membership-webhook");
      const id = membershipEventSubscription(event);
      if (id) {
        await applyMembershipEvent(shopReader, event, id, await sha256Hex(rawBody));
        return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
      }
    }
  }
  return null;
}
