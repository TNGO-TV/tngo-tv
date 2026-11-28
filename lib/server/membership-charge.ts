import { retrieveStripeTestObject } from "./stripe-academy";
type Charge = {
  id: string;
  object: string;
  livemode: boolean;
  paid: boolean;
  captured: boolean;
  customer: string;
  payment_intent: string;
  amount_captured: number;
  currency: string;
  amount_refunded: number;
  disputed: boolean;
};
type Invoice = {
  id: string;
  amount_paid: number;
  currency: string;
  charge?: Charge | string | null;
};
const id = (value: unknown, prefix: string) => {
  if (typeof value !== "string" || !new RegExp("^" + prefix + "_[A-Za-z0-9]+$").test(value))
    throw Error("Invalid membership payment reference");
  return value;
};
export async function membershipCharge(invoice: Invoice, customer: string) {
  let pointer = invoice.charge;
  if (!pointer) {
    const payments = await retrieveStripeTestObject<{
      has_more: boolean;
      data: {
        invoice: string;
        status: string;
        payment: { type: string; payment_intent: string };
      }[];
    }>(`/v1/invoice_payments?invoice=${id(invoice.id, "in")}&limit=10&status=paid`);
    const payment = payments.data[0];
    if (
      payments.has_more ||
      payments.data.length !== 1 ||
      payment.invoice !== invoice.id ||
      payment.status !== "paid" ||
      payment.payment.type !== "payment_intent"
    )
      throw Error("Invalid invoice payment");
    const intentId = id(payment.payment.payment_intent, "pi");
    const intent = await retrieveStripeTestObject<{
      id: string;
      livemode: boolean;
      customer: string;
      latest_charge: string;
    }>(`/v1/payment_intents/${intentId}`);
    if (intent.id !== intentId || intent.livemode !== false || intent.customer !== customer)
      throw Error("Invalid membership payment intent");
    pointer = id(intent.latest_charge, "ch");
  }
  const charge =
    typeof pointer === "string"
      ? await retrieveStripeTestObject<Charge>("/v1/charges/" + id(pointer, "ch"))
      : pointer;
  if (
    !charge ||
    charge.object !== "charge" ||
    charge.livemode !== false ||
    charge.customer !== customer ||
    !charge.paid ||
    !charge.captured ||
    (typeof pointer === "string" && charge.id !== pointer) ||
    charge.amount_captured !== invoice.amount_paid ||
    charge.currency !== invoice.currency ||
    !Number.isSafeInteger(charge.amount_refunded) ||
    charge.amount_refunded < 0 ||
    typeof charge.disputed !== "boolean"
  )
    throw Error("Invalid membership charge");
  return {
    id: id(charge.id, "ch"),
    intent: id(charge.payment_intent, "pi"),
    refunded: charge.amount_refunded > 0,
    amountRefunded: charge.amount_refunded,
    disputed: charge.disputed,
  };
}
