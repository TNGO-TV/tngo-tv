import { membershipCharge } from "./membership-charge";
import { retrieveStripeTestObject, stripeRequest } from "./stripe-academy";

type Invoice = Parameters<typeof membershipCharge>[0] & {
  object: string;
  livemode: boolean;
  customer: string;
  status: string;
  subscription?: string;
  parent?: { subscription_details?: { subscription: string } };
};
export async function refundDuplicatePayment(
  subscription: string,
  customer: string,
  invoiceId: string,
  amount: number,
) {
  if (!/^in_[a-zA-Z0-9]+$/.test(invoiceId)) throw new Error("Invalid duplicate invoice reference");
  const invoice = await retrieveStripeTestObject<Invoice>("/v1/invoices/" + invoiceId);
  if (
    invoice.id !== invoiceId ||
    invoice.object !== "invoice" ||
    invoice.livemode !== false ||
    invoice.customer !== customer ||
    (invoice.parent?.subscription_details?.subscription ?? invoice.subscription) !== subscription ||
    invoice.status !== "paid" ||
    invoice.amount_paid !== amount ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  )
    throw new Error("Invalid duplicate invoice evidence");
  const charge = await membershipCharge(invoice, customer);
  if (charge.amountRefunded === amount) {
    let total = 0;
    const query = new URLSearchParams({ charge: charge.id, limit: "100" });
    do {
      const page = await retrieveStripeTestObject<{
        data: { id: string; charge: string; currency: string; status: string; amount: number }[];
        has_more: boolean;
      }>("/v1/refunds?" + query);
      for (const refund of page.data) {
        if (
          refund.charge !== charge.id ||
          refund.currency !== invoice.currency ||
          !Number.isSafeInteger(refund.amount) ||
          refund.amount <= 0
        )
          throw new Error("Invalid duplicate refund evidence");
        if (refund.status === "succeeded") total += refund.amount;
      }
      if (!page.has_more) break;
      const cursor = page.data.at(-1)?.id;
      if (!cursor || cursor === query.get("starting_after")) throw new Error("Invalid refund page");
      query.set("starting_after", cursor);
    } while (true);
    if (total !== amount) throw new Error("Membership refund unconfirmed");
    return;
  }
  const remaining = amount - charge.amountRefunded;
  if (remaining <= 0) throw new Error("Invalid duplicate refund amount");
  const refund = await stripeRequest<{
    id: string;
    object: string;
    status: string;
    charge: string;
    amount: number;
    currency: string;
  }>("/v1/refunds", {
    method: "POST",
    headers: { "idempotency-key": "membership-duplicate-refund:" + subscription },
    body: new URLSearchParams({ charge: charge.id, amount: String(remaining) }),
  });
  if (
    refund.object !== "refund" ||
    !/^re_[a-zA-Z0-9]+$/.test(refund.id) ||
    refund.status !== "succeeded" ||
    refund.charge !== charge.id ||
    refund.currency !== invoice.currency ||
    refund.amount !== remaining
  )
    throw new Error("Membership refund unconfirmed");
}
