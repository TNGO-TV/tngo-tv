import { CommerceError } from "../domain/commerce-policy";
import {
  CREATOR_SUBSCRIPTION_PLAN_ID,
  creatorCheckoutUrl,
  stripeId,
  stripeObject,
} from "./stripe-creator-subscription";
export type CreatorSubscriptionRow = {
  id: string;
  organization_id: string;
  channel_id: string;
  account_user_id: string;
  user_email: string;
  status: string;
  version: number;
  stripe_checkout_session_id: string | null;
  checkout_url: string | null;
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
  latest_invoice_id: string | null;
  current_period_start: number | null;
  current_period_end: number | null;
  cancel_at_period_end: number;
  last_event_created: number;
  created_at: string;
  updated_at: string;
  create_idempotency_key: string;
  create_request_sha256: string;
};
export type CreatorSubscriptionEvidence = {
  status: string;
  providerId: string;
  customerId: string;
  latestInvoiceId: string;
  periodStart: number;
  periodEnd: number;
  cancelAtPeriodEnd: boolean;
};
export type CreatorInvoiceEvidence = {
  id: string;
  status: string;
  periodStart: number;
  periodEnd: number;
  totalMinor: 10000;
  paidMinor: number;
  refundedMinor: number;
  disputed: boolean;
  paymentIntentId: string | null;
  chargeId: string | null;
  sourceSha256: string;
};
function invalid(): never {
  throw new CommerceError("CREATOR_EVIDENCE_INVALID", 502);
}
function second(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) <= 0 || Number(value) > 8_640_000_000_000)
    invalid();
  return Number(value);
}
function period(start: unknown, end: unknown) {
  const periodStart = second(start),
    periodEnd = second(end);
  if (periodEnd <= periodStart || periodEnd - periodStart > 32 * 86400) invalid();
  return { periodStart, periodEnd };
}
export function creatorMetadataMatches(value: unknown, row: CreatorSubscriptionRow) {
  const m = stripeObject(value);
  return (
    m.tngo_creator_subscription_id === row.id &&
    m.tngo_account_user_id === row.account_user_id &&
    m.tngo_channel_id === row.channel_id &&
    m.tngo_organization_id === "org_tngo" &&
    m.tngo_company_id === "1" &&
    m.tngo_website_id === "1" &&
    m.tngo_plan_id === CREATOR_SUBSCRIPTION_PLAN_ID
  );
}
export function validateCreatorCheckout(value: unknown, row: CreatorSubscriptionRow) {
  const s = stripeObject(value);
  const id = stripeId(s.id, "cs_test_");
  if (
    s.object !== "checkout.session" ||
    s.livemode !== false ||
    s.mode !== "subscription" ||
    s.client_reference_id !== row.id ||
    !creatorMetadataMatches(s.metadata, row) ||
    s.amount_total !== 10000 ||
    s.amount_subtotal !== 10000 ||
    s.currency !== "usd" ||
    !["open", "complete", "expired"].includes(String(s.status)) ||
    !["paid", "unpaid"].includes(String(s.payment_status)) ||
    (row.stripe_checkout_session_id && row.stripe_checkout_session_id !== id)
  )
    invalid();
  const details = stripeObject(s.total_details);
  if (details.amount_tax !== 0 || details.amount_discount !== 0 || details.amount_shipping !== 0)
    invalid();
  return {
    id,
    status: String(s.status),
    url: s.status === "open" ? creatorCheckoutUrl(s.url) : null,
    providerId: s.status === "complete" ? stripeId(s.subscription, "sub_") : null,
    customerId: s.status === "complete" ? stripeId(s.customer, "cus_") : null,
  };
}
export function validateCreatorSubscription(
  value: unknown,
  row: CreatorSubscriptionRow,
): CreatorSubscriptionEvidence {
  const s = stripeObject(value),
    list = stripeObject(s.items);
  if (
    s.object !== "subscription" ||
    s.livemode !== false ||
    s.currency !== "usd" ||
    !creatorMetadataMatches(s.metadata, row) ||
    !Array.isArray(list.data) ||
    list.data.length !== 1 ||
    list.has_more !== false ||
    ![
      "incomplete",
      "active",
      "past_due",
      "unpaid",
      "canceled",
      "incomplete_expired",
      "paused",
    ].includes(String(s.status)) ||
    typeof s.cancel_at_period_end !== "boolean" ||
    s.trial_end !== null ||
    stripeObject(s.automatic_tax).enabled !== false
  )
    invalid();
  const item = stripeObject(list.data[0]),
    price = stripeObject(item.price),
    recurring = stripeObject(price.recurring);
  if (
    item.quantity !== 1 ||
    price.unit_amount !== 10000 ||
    price.currency !== "usd" ||
    price.type !== "recurring" ||
    recurring.interval !== "month" ||
    recurring.interval_count !== 1 ||
    recurring.usage_type !== "licensed"
  )
    invalid();
  const providerId = stripeId(s.id, "sub_"),
    customerId = stripeId(s.customer, "cus_");
  if (
    (row.stripe_subscription_id && row.stripe_subscription_id !== providerId) ||
    (row.stripe_customer_id && row.stripe_customer_id !== customerId)
  )
    invalid();
  return {
    status: String(s.status),
    providerId,
    customerId,
    latestInvoiceId: stripeId(s.latest_invoice, "in_"),
    ...period(item.current_period_start, item.current_period_end),
    cancelAtPeriodEnd: s.cancel_at_period_end,
  };
}
export function invoiceSubscriptionId(value: unknown): string | null {
  const i = stripeObject(value);
  if (!i.parent) return null;
  const parent = stripeObject(i.parent);
  if (parent.type !== "subscription_details") return null;
  return stripeId(stripeObject(parent.subscription_details).subscription, "sub_");
}
export function validateCreatorInvoice(value: unknown, sub: CreatorSubscriptionEvidence) {
  const i = stripeObject(value),
    lines = stripeObject(i.lines);
  if (
    i.object !== "invoice" ||
    i.livemode !== false ||
    invoiceSubscriptionId(i) !== sub.providerId ||
    i.customer !== sub.customerId ||
    i.currency !== "usd" ||
    i.subtotal !== 10000 ||
    i.total !== 10000 ||
    i.amount_due !== 10000 ||
    ![0, 10000].includes(Number(i.amount_paid)) ||
    (i.amount_paid !== 0 && i.amount_paid !== 10000) ||
    i.amount_remaining !== 10000 - Number(i.amount_paid) ||
    i.starting_balance !== 0 ||
    i.collection_method !== "charge_automatically" ||
    !["subscription_create", "subscription_cycle"].includes(String(i.billing_reason)) ||
    !["draft", "open", "paid", "void", "uncollectible"].includes(String(i.status)) ||
    (i.status === "paid") !== (i.amount_paid === 10000) ||
    stripeObject(i.automatic_tax).enabled !== false ||
    !Array.isArray(i.discounts) ||
    i.discounts.length !== 0 ||
    !Array.isArray(lines.data) ||
    lines.data.length !== 1 ||
    lines.has_more !== false
  )
    invalid();
  const line = stripeObject(lines.data[0]),
    service = stripeObject(line.period);
  if (line.amount !== 10000 || line.currency !== "usd" || line.quantity !== 1) invalid();
  const id = stripeId(i.id, "in_"),
    servicePeriod = period(service.start, service.end);
  if (
    id === sub.latestInvoiceId &&
    (servicePeriod.periodStart !== sub.periodStart || servicePeriod.periodEnd !== sub.periodEnd)
  )
    invalid();
  return {
    id,
    status: String(i.status),
    ...servicePeriod,
    totalMinor: 10000 as const,
    paidMinor: Number(i.amount_paid),
  };
}
export function validateCreatorPayment(
  invoiceId: string,
  customerId: string,
  payments: unknown,
  intent: unknown,
  charge: unknown,
) {
  const list = stripeObject(payments),
    pi = stripeObject(intent),
    ch = stripeObject(charge);
  if (
    list.object !== "list" ||
    list.has_more !== false ||
    !Array.isArray(list.data) ||
    list.data.length !== 1
  )
    invalid();
  const payment = stripeObject(list.data[0]),
    pointer = stripeObject(payment.payment);
  if (
    payment.object !== "invoice_payment" ||
    payment.livemode !== false ||
    payment.invoice !== invoiceId ||
    payment.status !== "paid" ||
    payment.amount_paid !== 10000 ||
    payment.currency !== "usd" ||
    pointer.type !== "payment_intent" ||
    pointer.payment_intent !== pi.id ||
    pi.object !== "payment_intent" ||
    pi.livemode !== false ||
    pi.customer !== customerId ||
    pi.amount !== 10000 ||
    pi.amount_received !== 10000 ||
    pi.currency !== "usd" ||
    pi.status !== "succeeded" ||
    pi.latest_charge !== ch.id ||
    ch.object !== "charge" ||
    ch.livemode !== false ||
    ch.payment_intent !== pi.id ||
    ch.customer !== customerId ||
    ch.amount !== 10000 ||
    ch.currency !== "usd" ||
    ch.paid !== true ||
    ch.status !== "succeeded" ||
    typeof ch.disputed !== "boolean" ||
    !Number.isSafeInteger(ch.amount_refunded) ||
    Number(ch.amount_refunded) < 0 ||
    Number(ch.amount_refunded) > 10000
  )
    invalid();
  return {
    paymentIntentId: stripeId(pi.id, "pi_"),
    chargeId: stripeId(ch.id, "ch_"),
    refundedMinor: Number(ch.amount_refunded),
    disputed: ch.disputed,
  };
}
