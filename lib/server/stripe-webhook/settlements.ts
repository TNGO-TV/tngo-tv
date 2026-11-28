import { applyBillingTransfer, reverseBillingSettlement } from "../billing-settlements";
import { getD1 } from "../../../db";
import { type StripeWebhookEvent } from "./types";

export async function handleTransfer(event: StripeWebhookEvent) {
  const billingMetadata = event.dataObject.metadata as Record<string, unknown> | undefined;
  if (
    ["transfer.created", "transfer.reversed", "transfer.updated"].includes(event.type) &&
    typeof billingMetadata?.billing_settlement_id === "string"
  ) {
    const transfer = await applyBillingTransfer(getD1(), event.dataObject);
    if (transfer) return Response.json(transfer, { headers: { "cache-control": "no-store" } });
  }
  return null;
}

export async function reverseHeldSettlements() {
  const held = await getD1()
    .prepare(
      "SELECT id FROM billing_settlements WHERE status='held' AND stripe_transfer_id IS NOT NULL",
    )
    .all<{ id: string }>();
  for (const row of held.results) await reverseBillingSettlement(getD1(), row.id);
}
