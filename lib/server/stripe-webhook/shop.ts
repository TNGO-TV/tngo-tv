import { sha256Hex } from "../crypto";
import { type StripeWebhookEvent } from "./types";

export async function handleShop(
  shopReader: D1Database | D1DatabaseSession,
  event: StripeWebhookEvent,
  rawBody: string,
) {
  const shopMetadata = event.dataObject.metadata;
  const shopOrderId =
    shopMetadata && typeof shopMetadata === "object"
      ? (shopMetadata as Record<string, unknown>).shop_order_id
      : null;
  const shopReversal = event.type.startsWith("refund.") || event.type.startsWith("charge.");
  let shopBound = typeof shopOrderId === "string";
  if (!shopBound && shopReversal) {
    const charge =
      typeof event.dataObject.charge === "string"
        ? event.dataObject.charge
        : event.type === "charge.refunded"
          ? event.objectId
          : "";
    const intent =
      typeof event.dataObject.payment_intent === "string" ? event.dataObject.payment_intent : "";
    const resolvesMembership = [
      "charge.refunded",
      "charge.dispute.created",
      "refund.created",
      "refund.updated",
    ].includes(event.type);
    // Resolve the payment owner in the existing reversal lookup. A shop event keeps its original dispatch priority.
    const shopQuery =
      "SELECT 'shop' AS kind, NULL AS account, NULL AS subscription FROM shop_orders WHERE stripe_charge_id=?1 OR stripe_intent_id=?2";
    const membershipQuery =
      "SELECT 'membership' AS kind, account_user_id AS account, stripe_subscription_id AS subscription FROM membership_payments WHERE charge_id=?1 OR (?1='' AND payment_intent_id=?2)";
    const match = await shopReader
      .prepare(
        (resolvesMembership ? shopQuery + " UNION ALL " + membershipQuery : shopQuery) + " LIMIT 1",
      )
      .bind(charge, intent)
      .first<{ kind: string; account: string | null; subscription: string | null }>();
    if (match?.kind === "membership" && match.account && match.subscription) {
      const { reverseMembershipPayment } = await import("../membership-payments");
      if (
        await reverseMembershipPayment(shopReader, event, await sha256Hex(rawBody), {
          account: match.account,
          subscription: match.subscription,
        })
      )
        return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
    }
    shopBound = match?.kind === "shop";
  }
  if (shopBound) {
    const { fulfilShopPaymentEvent } = await import("../shop-stripe");
    const shop = await fulfilShopPaymentEvent(event, await sha256Hex(rawBody), shopReader);
    if (shop) return Response.json(shop, { headers: { "cache-control": "no-store" } });
  }
  return null;
}
