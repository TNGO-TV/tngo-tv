import { env } from "cloudflare:workers";
import { odooTestCopy, assertOdooTestCopyDb } from "../odoo-test-copy";
import { AcademyLearnerInputError } from "../academy-learner";
import { getAcademyOdooConfig } from "./config";
import { getOdooPublishedCourseWithMux, loadChannels } from "./catalogue";
import { findOrCreatePartner, enrolPartnerInChannel } from "./partners";
import { learnerPartner, odooCourseAccess } from "./learning";
import { academyUsdOrderVals } from "./currency";
import { sha256Hex } from "../crypto";
import { applyStripeAdaptivePricing, adaptivePricingEnabled } from "../commerce-currency";
import { settlementCurrency } from "../../domain/commerce-currency";

function unavailable(): never { throw new AcademyLearnerInputError("ACADEMY_CHECKOUT_UNAVAILABLE", "Checkout is unavailable.", 503); }
function invalid(): never { throw new AcademyLearnerInputError("ACADEMY_CHECKOUT_INVALID", "This payment could not be verified.", 409); }
function configuration() {
  const secret = env.STRIPE_TEST_SECRET_KEY?.trim();
  const publishableKey = env.STRIPE_TEST_PUBLISHABLE_KEY?.trim();
  if (!secret?.startsWith("sk_test_") || !publishableKey?.startsWith("pk_test_") || env.STRIPE_TEST_CHECKOUT_ENABLED !== "true" || getAcademyOdooConfig().target !== "test") unavailable();
  return { secret, publishableKey };
}

type StripeSession = {
  id: string;
  object: string;
  livemode: boolean;
  status: string | null;
  payment_status: string;
  amount_total: number | null;
  currency: string | null;
  client_secret: string | null;
  payment_intent: string | { id: string; object: string; livemode: boolean; status: string; amount: number; amount_received: number; currency: string; latest_charge?: { id: string; paid: boolean; refunded: boolean; amount_refunded: number; disputed: boolean } | null } | null;
  metadata: Record<string, string>;
};

async function stripeSession(path: string, body?: URLSearchParams, key?: string): Promise<StripeSession> {
  const { secret } = configuration();
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${secret}`,
      ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      ...(key ? { "idempotency-key": key } : {}),
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) unavailable();
  const session = await response.json() as StripeSession;
  if (session.object !== "checkout.session" || session.livemode !== false) invalid();
  return session;
}

async function stripeIntent(intentId: string) {
  const { secret } = configuration();
  const response = await fetch(
    `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(intentId)}?expand%5B%5D=latest_charge`,
    { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000) },
  );
  if (!response.ok) unavailable();
  const intent = await response.json() as {
    id: string; object: string; livemode: boolean; status: string; amount: number; amount_received: number; currency: string;
    metadata: Record<string, string>;
    latest_charge?: { id: string; paid: boolean; refunded: boolean; amount_refunded: number; disputed: boolean } | null;
  };
  if (intent.object !== "payment_intent" || intent.livemode !== false) invalid();
  return intent;
}

type Order = { id: number; name: string; state: string; partner_id: [number, string]; amount_total: number; amount_untaxed: number; amount_tax: number; currency_id: [number, string]; client_order_ref: string };
async function orderById(id: number) {
  const order = (await odooTestCopy<Order[]>("sale.order", "search_read", { domain: [["id", "=", id], ["company_id", "=", getAcademyOdooConfig().companyId]], fields: ["id", "name", "state", "partner_id", "amount_total", "amount_untaxed", "amount_tax", "currency_id", "client_order_ref"], limit: 1 }))[0];
  if (!order || !["draft", "sent", "sale", "done"].includes(order.state)) invalid();
  return order;
}

async function money(order: Order) {
  const currency = (await odooTestCopy<Array<{ name: string; decimal_places: number }>>("res.currency", "search_read", { domain: [["id", "=", order.currency_id[0]]], fields: ["name", "decimal_places"], limit: 1 }))[0];
  // Launch: settlement currency only (USD). Do not charge ZAR (or other) to visitors.
  if (!currency || currency.decimal_places !== 2 || currency.name !== settlementCurrency()) unavailable();
  const amount = Math.round(order.amount_total * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) invalid();
  return {
    amount,
    currency: settlementCurrency().toLowerCase(),
    subtotal: Math.round(order.amount_untaxed * 100),
    tax: Math.round(order.amount_tax * 100),
  };
}

export async function createEmbeddedCheckout(input: { courseId: string; email: string; accountUserId: string; requestKey: string }) {
  const { publishableKey } = configuration();
  await assertOdooTestCopyDb();
  const course = await getOdooPublishedCourseWithMux(input.courseId, "id");
  if (!course || course.enroll !== "payment" || await odooCourseAccess(input.courseId, input.email)) invalid();
  const channel = (await loadChannels([["id", "=", course.odooChannelId], ["is_published", "=", true]]))[0];
  if (!channel?.product_id) invalid();
  const partnerId = await findOrCreatePartner({ email: input.email, name: input.email, clerkUserId: input.accountUserId });
  const ref = `tngo-academy:${(await sha256Hex(`${input.accountUserId}:${input.courseId}:${input.requestKey}`)).slice(0, 40)}`;
  const existing = await odooTestCopy<Array<{ id: number }>>("sale.order", "search_read", { domain: [["client_order_ref", "=", ref], ["partner_id", "=", partnerId]], fields: ["id"], limit: 1 });
  let id = existing[0]?.id;
  if (!id) {
    const usd = await academyUsdOrderVals({
      partner_id: partnerId,
      company_id: getAcademyOdooConfig().companyId,
      website_id: getAcademyOdooConfig().websiteId,
      client_order_ref: ref,
      order_line: [[0, 0, { product_id: channel.product_id[0], product_uom_qty: 1 }]],
    });
    const ids = await odooTestCopy<number[]>("sale.order", "create", { vals_list: [usd] });
    id = ids[0];
  }
  const order = await orderById(id);
  const amounts = await money(order);
  const origin = (env.TNGO_ENVIRONMENT === "test" ? "https://tngotv.com" : "https://tngo.tv");
  const returnUrl = `${origin}/academy/purchase/${encodeURIComponent(course.id)}`;
  const body = new URLSearchParams({
    mode: "payment",
    ui_mode: "elements",
    return_url: returnUrl,
    client_reference_id: String(id),
    customer_email: input.email,
    "line_items[0][price_data][currency]": amounts.currency,
    "line_items[0][price_data][unit_amount]": String(amounts.amount),
    "line_items[0][price_data][product_data][name]": course.title.slice(0, 200),
    "line_items[0][quantity]": "1",
    "payment_method_types[0]": "card",
    "metadata[tngo_flow]": "academy_element",
    "metadata[order_id]": String(id),
    "metadata[course_id]": course.id,
    "metadata[account_user_id]": input.accountUserId,
    "metadata[partner_id]": String(partnerId),
    "metadata[order_ref]": ref,
    "payment_intent_data[metadata][tngo_flow]": "academy_element",
    "payment_intent_data[metadata][order_id]": String(id),
    "payment_intent_data[metadata][course_id]": course.id,
    "payment_intent_data[metadata][account_user_id]": input.accountUserId,
    "payment_intent_data[metadata][partner_id]": String(partnerId),
    "payment_intent_data[metadata][order_ref]": ref,
  });
  applyStripeAdaptivePricing(body);
  const session = await stripeSession("", body, ref);
  if (!session.client_secret || session.amount_total !== amounts.amount || session.currency !== amounts.currency) invalid();
  if (session.metadata.order_id !== String(id) || session.metadata.order_ref !== ref) invalid();
  return {
    publishableKey,
    clientSecret: session.client_secret,
    sessionId: session.id,
    adaptivePricingAllowed: adaptivePricingEnabled(),
    order: { id, name: order.name, ...amounts },
  };
}

/** Stripe is re-read server-side; a browser redirect is never payment evidence. */
export async function confirmEmbeddedCheckout(sessionOrIntentId: string, accountUserId: string, email: string) {
  let intentId = "";
  let metadata: Record<string, string> = {};
  let amount = 0;
  let currency = "";
  let amountReceived = 0;
  let charge: { paid: boolean; refunded: boolean; amount_refunded: number; disputed: boolean } | null = null;

  if (/^cs_(test_)?[A-Za-z0-9]+$/.test(sessionOrIntentId)) {
    const session = await stripeSession(
      `/${encodeURIComponent(sessionOrIntentId)}?expand%5B%5D=payment_intent.latest_charge`,
    );
    if (session.payment_status !== "paid") invalid();
    metadata = session.metadata || {};
    const pi = session.payment_intent;
    if (!pi || typeof pi === "string") {
      if (typeof pi !== "string" || !/^pi_/.test(pi)) invalid();
      const intent = await stripeIntent(pi);
      intentId = intent.id;
      amount = intent.amount;
      amountReceived = intent.amount_received;
      currency = intent.currency;
      charge = intent.latest_charge ?? null;
      metadata = { ...metadata, ...intent.metadata };
    } else {
      intentId = pi.id;
      amount = pi.amount;
      amountReceived = pi.amount_received;
      currency = pi.currency;
      charge = pi.latest_charge ?? null;
      if (pi.status !== "succeeded") invalid();
    }
  } else if (/^pi_[A-Za-z0-9]+$/.test(sessionOrIntentId)) {
    const intent = await stripeIntent(sessionOrIntentId);
    intentId = intent.id;
    amount = intent.amount;
    amountReceived = intent.amount_received;
    currency = intent.currency;
    charge = intent.latest_charge ?? null;
    metadata = intent.metadata || {};
    if (intent.status !== "succeeded") invalid();
  } else {
    invalid();
  }

  if (!charge?.paid || charge.refunded || charge.amount_refunded > 0 || charge.disputed) invalid();
  const partnerId = await learnerPartner(email);
  if (!partnerId || metadata.tngo_flow !== "academy_element" || metadata.account_user_id !== accountUserId || metadata.partner_id !== String(partnerId)) invalid();
  const id = Number(metadata.order_id);
  if (!Number.isSafeInteger(id) || id <= 0) invalid();
  const order = await orderById(id);
  const amounts = await money(order);
  if (order.partner_id[0] !== partnerId || order.client_order_ref !== metadata.order_ref || amount !== amounts.amount || amountReceived !== amounts.amount || currency !== amounts.currency) invalid();
  const course = await getOdooPublishedCourseWithMux(metadata.course_id, "id");
  if (!course) invalid();
  const provider = (await odooTestCopy<Array<{ id: number }>>("payment.provider", "search_read", { domain: [["code", "=", "stripe"], ["state", "=", "test"], ["company_id", "=", getAcademyOdooConfig().companyId]], fields: ["id"], limit: 1 }))[0];
  const method = (await odooTestCopy<Array<{ id: number }>>("payment.method", "search_read", { domain: [["code", "=", "card"]], fields: ["id"], limit: 1 }))[0];
  if (!provider || !method) unavailable();
  const reference = `tngo-${intentId}`;
  let transaction = (await odooTestCopy<Array<{ id: number; state: string }>>("payment.transaction", "search_read", { domain: [["reference", "=", reference], ["sale_order_ids", "in", [id]]], fields: ["id", "state"], limit: 1 }))[0];
  if (!transaction) {
    const ids = await odooTestCopy<number[]>("payment.transaction", "create", { vals_list: [{ reference, provider_id: provider.id, payment_method_id: method.id, partner_id: partnerId, amount: order.amount_total, currency_id: order.currency_id[0], sale_order_ids: [[6, 0, [id]]], provider_reference: intentId, company_id: getAcademyOdooConfig().companyId }] });
    transaction = { id: ids[0], state: "draft" };
  }
  if (transaction.state !== "done") await odooTestCopy("payment.transaction", "write", { ids: [transaction.id], vals: { state: "done" } });
  if (order.state === "draft" || order.state === "sent") await odooTestCopy("sale.order", "action_confirm", { ids: [id] });
  await enrolPartnerInChannel(partnerId, course.odooChannelId);
  return { order: { id, name: order.name, ...amounts }, course: { id: course.id, title: course.title, slug: course.slug }, enrolled: true };
}

/** Invoked only by the signature-verified, test-only Stripe webhook. */
export async function fulfilEmbeddedPaymentWebhook(intentId: string, metadata: Record<string, unknown>) {
  if (typeof metadata.partner_id !== "string" || !/^[1-9]\d*$/.test(metadata.partner_id) || typeof metadata.account_user_id !== "string" || !metadata.account_user_id) invalid();
  const partner = (await odooTestCopy<Array<{ email: string }>>("res.partner", "search_read", { domain: [["id", "=", Number(metadata.partner_id)]], fields: ["email"], limit: 1 }))[0];
  if (!partner?.email) invalid();
  return confirmEmbeddedCheckout(intentId, metadata.account_user_id, partner.email);
}
