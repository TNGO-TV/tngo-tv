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
  const shopBound =
    typeof shopOrderId === "string" ||
    (shopReversal &&
      (await shopReader
        .prepare(
          "SELECT id FROM shop_orders WHERE stripe_charge_id=? OR stripe_intent_id=? LIMIT 1",
        )
        .bind(
          typeof event.dataObject.charge === "string"
            ? event.dataObject.charge
            : event.type === "charge.refunded"
              ? event.objectId
              : "",
          typeof event.dataObject.payment_intent === "string"
            ? event.dataObject.payment_intent
            : "",
        )
        .first()));
  if (shopBound) {
    const { fulfilShopPaymentEvent } = await import("../shop-stripe");
    const shop = await fulfilShopPaymentEvent(event, await sha256Hex(rawBody), shopReader);
    if (shop) return Response.json(shop, { headers: { "cache-control": "no-store" } });
  }
  return null;
}
