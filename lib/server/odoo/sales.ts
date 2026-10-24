import { env } from "cloudflare:workers";
import { assertOdooTestCopyDb, odooTestCopy, OdooTestCopyError } from "../odoo-test-copy";
import { StripeAcademyError } from "../stripe-academy";
import { OdooModels } from "./schema";
import { academyCompanyVals } from "./company";
import { getAcademyOdooConfig } from "./config";
import { courseSlug, parseOdooCourseId } from "./mappers";
import { loadChannels, productPriceMinor } from "./catalogue";
import { academyUsdOrderVals } from "./currency";
import { applyStripeAdaptivePricing } from "../commerce-currency";
import { settlementCurrency } from "../../domain/commerce-currency";
import { enrolPartnerInChannel, findOrCreatePartner } from "./partners";

/** @deprecated Visitor checkout uses Payment Element via createEmbeddedCheckout (lib/server/odoo/embedded-checkout.ts). Kept for return-path completion helpers only — do not start new hosted Checkout sessions from Academy UI. */
export async function startOdooPaidCheckout(input: {
  courseId: string;
  email: string;
  accountUserId: string;
  origin: string;
}): Promise<{ redirectUrl: string; saleOrderId: number; orderId: string }> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const channelId = parseOdooCourseId(input.courseId);
  if (channelId == null) throw new OdooTestCopyError("ODOO_COURSE_INVALID", "Invalid course.", 400);
  const channel = (await loadChannels([["id", "=", channelId], ["is_published", "=", true]]))[0];
  if (!channel || channel.enroll !== "payment" || !channel.product_id) {
    throw new OdooTestCopyError("ODOO_COURSE_NOT_PAID", "This class is not available for checkout.", 409);
  }
  const productId = channel.product_id[0];
  const priceMinor = (await productPriceMinor(productId)) ?? 0;
  if (priceMinor <= 0) throw new OdooTestCopyError("ODOO_COURSE_PRICE_INVALID", "Checkout price is invalid.", 409);

  const partnerId = await findOrCreatePartner({
    email: input.email,
    name: input.email,
    clerkUserId: input.accountUserId,
  });

  const orderIds = await odooTestCopy<number[]>(OdooModels.saleOrder, "create", {
    vals_list: [
      academyCompanyVals(await academyUsdOrderVals({
        partner_id: partnerId,
        website_id: config.websiteId,
        client_order_ref: `tngo:academy:${input.courseId}:${input.accountUserId}`.slice(0, 64),
        order_line: [[0, 0, { product_id: productId, product_uom_qty: 1 }]],
      })),
    ],
  });
  const saleOrderId = Array.isArray(orderIds) ? orderIds[0] : orderIds;
  const orderId = `odoo_so_${saleOrderId}`;
  const origin = input.origin.replace(/\/$/, "");
  const session = await createOdooStripeCheckoutSession({
    orderId,
    saleOrderId,
    courseId: input.courseId,
    courseSlug: courseSlug(channel),
    courseTitle: channel.name,
    accountUserId: input.accountUserId,
    email: input.email,
    priceMinor,
    origin,
  });
  return { redirectUrl: session.url, saleOrderId, orderId };
}

async function createOdooStripeCheckoutSession(input: {
  orderId: string;
  saleOrderId: number;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  accountUserId: string;
  email: string;
  priceMinor: number;
  origin: string;
}) {
  const key = env.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
  if (!key.startsWith("sk_test_")) {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is not configured.", 503);
  }
  if ((env.STRIPE_TEST_CHECKOUT_ENABLED?.trim().toLowerCase() ?? "") !== "true") {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is not configured.", 503);
  }
  const body = new URLSearchParams({
    mode: "payment",
    success_url: `${input.origin}/api/academy/odoo/checkout-return?order=${encodeURIComponent(input.orderId)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.origin}/academy/courses/${encodeURIComponent(input.courseSlug)}`,
    client_reference_id: input.orderId,
    customer_email: input.email,
    "line_items[0][price_data][currency]": settlementCurrency().toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(input.priceMinor),
    "line_items[0][price_data][product_data][name]": input.courseTitle.slice(0, 200),
    "line_items[0][quantity]": "1",
    "metadata[academy_order_id]": input.orderId,
    "metadata[academy_course_id]": input.courseId,
    "metadata[odoo_sale_order_id]": String(input.saleOrderId),
    "metadata[academy_account_user_id]": input.accountUserId,
    "payment_intent_data[metadata][odoo_sale_order_id]": String(input.saleOrderId),
    "payment_intent_data[metadata][academy_course_id]": input.courseId,
  });
  applyStripeAdaptivePricing(body);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": `tngo-academy-odoo-checkout:${input.orderId}`,
    },
    body,
  });
  const json = (await response.json()) as { id?: string; url?: string; object?: string };
  if (!response.ok || json.object !== "checkout.session" || !json.id || !json.url) {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is temporarily unavailable.", 503);
  }
  if (!json.url.startsWith("https://checkout.stripe.com/")) {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is temporarily unavailable.", 503);
  }
  return { id: json.id, url: json.url };
}

export async function completeOdooPaidCheckout(input: {
  saleOrderId: number;
  channelId: number;
  partnerId: number;
  stripePaymentIntentId?: string | null;
  stripeSessionId?: string | null;
}): Promise<{ channelPartnerId: number; saleOrderState: string; paymentTransactionId: number | null }> {
  await assertOdooTestCopyDb();
  const orders = await odooTestCopy<
    Array<{ id: number; state: string; amount_total: number; partner_id: [number, string] }>
  >(OdooModels.saleOrder, "search_read", {
    domain: [["id", "=", input.saleOrderId]],
    fields: ["id", "state", "amount_total", "partner_id"],
    limit: 1,
  });
  const order = orders[0];
  if (!order) throw new OdooTestCopyError("ODOO_ORDER_MISSING", "Order not found.", 404);

  if (order.state === "draft" || order.state === "sent") {
    await odooTestCopy(OdooModels.saleOrder, "action_confirm", { ids: [input.saleOrderId] });
  }

  try {
    await odooTestCopy(OdooModels.saleOrder, "action_create_invoice", { ids: [input.saleOrderId] }).catch(async () => {
      const wizIds = await odooTestCopy<number[]>("sale.advance.payment.inv", "create", {
        vals_list: [{ advance_payment_method: "delivered", sale_order_ids: [[6, 0, [input.saleOrderId]]] }],
      });
      const wiz = Array.isArray(wizIds) ? wizIds[0] : wizIds;
      await odooTestCopy("sale.advance.payment.inv", "create_invoices", {
        ids: [wiz],
        context: { active_model: "sale.order", active_ids: [input.saleOrderId], active_id: input.saleOrderId },
      });
    });
  } catch {
    /* enrolment is authoritative */
  }

  let paymentTransactionId: number | null = null;
  try {
    const provider = (
      await odooTestCopy<Array<{ id: number }>>(OdooModels.paymentProvider, "search_read", {
        domain: [["code", "=", "stripe"]],
        fields: ["id"],
        limit: 1,
      })
    )[0];
    const cardMethod = (
      await odooTestCopy<Array<{ id: number }>>(OdooModels.paymentMethod, "search_read", {
        domain: [["code", "=", "card"]],
        fields: ["id"],
        limit: 1,
      })
    )[0];
    if (provider && cardMethod) {
      const refreshed = (
        await odooTestCopy<Array<{ state: string; amount_total: number; currency_id: [number, string] }>>(
          OdooModels.saleOrder,
          "search_read",
          {
            domain: [["id", "=", input.saleOrderId]],
            fields: ["state", "amount_total", "currency_id"],
            limit: 1,
          },
        )
      )[0];
      const existingTx = await odooTestCopy<Array<{ id: number; state: string }>>(
        OdooModels.paymentTransaction,
        "search_read",
        {
          domain: [["sale_order_ids", "in", [input.saleOrderId]]],
          fields: ["id", "state"],
          limit: 1,
        },
      );
      if (existingTx[0]) {
        paymentTransactionId = existingTx[0].id;
      } else {
        const txIds = await odooTestCopy<number[]>(OdooModels.paymentTransaction, "create", {
          vals_list: [
            academyCompanyVals({
              provider_id: provider.id,
              payment_method_id: cardMethod.id,
              partner_id: input.partnerId,
              amount: refreshed?.amount_total ?? order.amount_total,
              currency_id: refreshed?.currency_id?.[0],
              reference: input.stripePaymentIntentId || input.stripeSessionId || `academy-so-${input.saleOrderId}`,
              sale_order_ids: [[6, 0, [input.saleOrderId]]],
              provider_reference: input.stripePaymentIntentId || false,
            }),
          ],
        });
        paymentTransactionId = Array.isArray(txIds) ? txIds[0] : txIds;
      }
    }
  } catch {
    /* optional */
  }

  const channelPartnerId = await enrolPartnerInChannel(input.partnerId, input.channelId);
  const finalOrder = (
    await odooTestCopy<Array<{ state: string }>>(OdooModels.saleOrder, "search_read", {
      domain: [["id", "=", input.saleOrderId]],
      fields: ["state"],
      limit: 1,
    })
  )[0];

  return {
    channelPartnerId,
    saleOrderState: finalOrder?.state ?? "unknown",
    paymentTransactionId,
  };
}
