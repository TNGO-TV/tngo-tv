import { env } from "cloudflare:workers";
import { odooTestCopy, assertOdooTestCopyDb } from "../odoo-test-copy";
import { AcademyLearnerInputError } from "../academy-learner";
import { getAcademyOdooConfig } from "./config";
import { getOdooPublishedCourseWithMux, loadChannels } from "./catalogue";
import { findOrCreatePartner, enrolPartnerInChannel } from "./partners";
import { learnerPartner, odooCourseAccess } from "./learning";
import { sha256Hex } from "../crypto";

function unavailable(): never { throw new AcademyLearnerInputError("ACADEMY_CHECKOUT_UNAVAILABLE", "Checkout is unavailable.", 503); }
function invalid(): never { throw new AcademyLearnerInputError("ACADEMY_CHECKOUT_INVALID", "This payment could not be verified.", 409); }
function configuration() {
  const secret = env.STRIPE_TEST_SECRET_KEY?.trim();
  const publishableKey = env.STRIPE_TEST_PUBLISHABLE_KEY?.trim();
  if (!secret?.startsWith("sk_test_") || !publishableKey?.startsWith("pk_test_") || env.STRIPE_TEST_CHECKOUT_ENABLED !== "true" || getAcademyOdooConfig().target !== "test") unavailable();
  return { secret, publishableKey };
}

type Intent = { id: string; object: string; livemode: boolean; status: string; amount: number; amount_received: number; currency: string; client_secret: string; metadata: Record<string, string>; latest_charge?: { id: string; paid: boolean; refunded: boolean; amount_refunded: number; disputed: boolean } | null };
async function stripe(path: string, body?: URLSearchParams, key?: string): Promise<Intent> {
  const { secret } = configuration();
  const response = await fetch(`https://api.stripe.com/v1/payment_intents${path}`, { method: body ? "POST" : "GET", headers: {
    authorization: `Bearer ${secret}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(key ? { "idempotency-key": key } : {}),
  }, body, signal: AbortSignal.timeout(15000) });
  if (!response.ok) unavailable();
  const intent = await response.json() as Intent;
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
  // Explicitly limit this integration to two-decimal currencies; do not guess Stripe exponents.
  if (!currency || currency.decimal_places !== 2 || !/^[A-Z]{3}$/.test(currency.name)) unavailable();
  const amount = Math.round(order.amount_total * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) invalid();
  return { amount, currency: currency.name.toLowerCase(), subtotal: Math.round(order.amount_untaxed * 100), tax: Math.round(order.amount_tax * 100) };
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
    const ids = await odooTestCopy<number[]>("sale.order", "create", { vals_list: [{ partner_id: partnerId, company_id: getAcademyOdooConfig().companyId, website_id: getAcademyOdooConfig().websiteId, client_order_ref: ref, order_line: [[0, 0, { product_id: channel.product_id[0], product_uom_qty: 1 }]] }] });
    id = ids[0];
  }
  const order = await orderById(id);
  const amounts = await money(order);
  const intent = await stripe("", new URLSearchParams({ amount: String(amounts.amount), currency: amounts.currency, "payment_method_types[0]": "card", "metadata[tngo_flow]": "academy_element", "metadata[order_id]": String(id), "metadata[course_id]": course.id, "metadata[account_user_id]": input.accountUserId, "metadata[partner_id]": String(partnerId), "metadata[order_ref]": ref }), ref);
  if (intent.metadata.order_id !== String(id) || intent.amount !== amounts.amount || intent.currency !== amounts.currency) invalid();
  return { publishableKey, clientSecret: intent.client_secret, paymentIntentId: intent.id, order: { id, name: order.name, ...amounts } };
}

/** Stripe is re-read server-side; a browser redirect is never payment evidence. */
export async function confirmEmbeddedCheckout(intentId: string, accountUserId: string, email: string) {
  if (!/^pi_[A-Za-z0-9]+$/.test(intentId)) invalid();
  const intent = await stripe(`/${encodeURIComponent(intentId)}?expand%5B%5D=latest_charge`);
  if (!intent.latest_charge?.paid || intent.latest_charge.refunded || intent.latest_charge.amount_refunded > 0 || intent.latest_charge.disputed) invalid();
  const partnerId = await learnerPartner(email);
  if (!partnerId || intent.metadata.tngo_flow !== "academy_element" || intent.metadata.account_user_id !== accountUserId || intent.metadata.partner_id !== String(partnerId) || intent.status !== "succeeded") invalid();
  const id = Number(intent.metadata.order_id);
  if (!Number.isSafeInteger(id) || id <= 0) invalid();
  const order = await orderById(id);
  const amounts = await money(order);
  if (order.partner_id[0] !== partnerId || order.client_order_ref !== intent.metadata.order_ref || intent.amount !== amounts.amount || intent.amount_received !== amounts.amount || intent.currency !== amounts.currency) invalid();
  const course = await getOdooPublishedCourseWithMux(intent.metadata.course_id, "id");
  if (!course) invalid();
  const provider = (await odooTestCopy<Array<{ id: number }>>("payment.provider", "search_read", { domain: [["code", "=", "stripe"], ["state", "=", "test"], ["company_id", "=", getAcademyOdooConfig().companyId]], fields: ["id"], limit: 1 }))[0];
  const method = (await odooTestCopy<Array<{ id: number }>>("payment.method", "search_read", { domain: [["code", "=", "card"]], fields: ["id"], limit: 1 }))[0];
  if (!provider || !method) unavailable();
  const reference = `tngo-${intent.id}`;
  let transaction = (await odooTestCopy<Array<{ id: number; state: string }>>("payment.transaction", "search_read", { domain: [["reference", "=", reference], ["sale_order_ids", "in", [id]]], fields: ["id", "state"], limit: 1 }))[0];
  if (!transaction) {
    const ids = await odooTestCopy<number[]>("payment.transaction", "create", { vals_list: [{ reference, provider_id: provider.id, payment_method_id: method.id, partner_id: partnerId, amount: order.amount_total, currency_id: order.currency_id[0], sale_order_ids: [[6, 0, [id]]], provider_reference: intent.id, company_id: getAcademyOdooConfig().companyId }] });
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
