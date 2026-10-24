// Shop runtime where Stripe takes the payment and Odoo is the back office.
//
//   quote     -> Odoo quotation (customer, products, USD price list, delivery line)
//   checkout  -> Stripe Checkout for exactly the Odoo total (collects the delivery address)
//   settlement-> verifies the Stripe payment, then in Odoo: delivery address, confirm the
//                order, invoice, post, register the Stripe payment; a full Stripe refund
//                becomes a posted Odoo credit note with its refund payment.
//
// Only standard Odoo methods are used; nothing is installed in Odoo and Odoo never
// talks to Stripe. The Odoo transport is pinned to one database host and verified
// by database UUID before first use.
import { CommerceError, assertMinorUnits } from "../domain/commerce-policy";
import { applyStripeAdaptivePricing } from "./commerce-currency";
import { MAX_MERCHANDISE_INVOICE_BYTES, type MerchandiseLine, type NativeMerchandiseCheckout, type NativeMerchandiseQuote, type NativeMerchandiseSettlement } from "../domain/merchandise";
import { decodeOdooBinaryValue } from "./odoo-binary-value";
import { merchandiseAccountScope } from "./merchandise-commerce";
import type { OdooMerchandiseGateway } from "./odoo-merchandise-native";

type Row = Record<string, unknown>;
export type ShopOdooCall = (model: string, method: string, body: Row) => Promise<unknown>;
export type ShopStripe = {
  createCheckout(body: URLSearchParams, idempotencyKey: string): Promise<Row>;
  retrieveCheckout(sessionId: string): Promise<Row>;
};
export type ShopBackofficeConfig = { pricelistId: number; carrierId: number; journalId: number; returnOrigin: string };

/** The only Odoo database the isolated test site may use. */
export const ODOO_TEST_COPY = Object.freeze({
  origin: "https://tngo-tv-test-12102026.odoo.com", database: "tngo-tv-test-12102026", uuid: "6321c716-9d7d-4ff7-beaa-c5753b20bdae",
});
const ALLOWED: Record<string, readonly string[]> = {
  "ir.config_parameter": ["get_param"],
  "res.partner": ["search_read", "create", "read"],
  "website": ["read"],
  "appointment.type": ["read", "search_read"],
  "calendar.event": ["read", "search_read", "create", "write"],
  "appointment.booking.line": ["read"],
  "res.users": ["read", "search_read"],
  "appointment.resource": ["read"],
  "res.country": ["search_read"],
  "product.product": ["search_read"],
  "crm.lead": ["search_read", "create"],
  "mailing.list": ["search_read", "create"],
  "mailing.contact": ["search_read", "create"],
  "mailing.subscription": ["search_read", "create", "write"],
  "sale.order": ["search_read", "read", "create", "write", "action_confirm"],
  "sale.order.line": ["read"],
  "choose.delivery.carrier": ["create", "update_price", "button_confirm"],
  "sale.advance.payment.inv": ["create", "create_invoices"],
  "account.move": ["read", "search_read", "action_post"],
  "account.move.send.wizard": ["create", "read", "write", "action_send_and_print"],
  "account.payment.register": ["create", "action_create_payments"],
  "account.move.reversal": ["create", "refund_moves"],
  "stock.picking": ["read"],
};

function fail(code: string, status = 409): never { throw new CommerceError(code, status); }
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
function id(value: unknown): number { const result = Array.isArray(value) ? value[0] : value; if (!integer(result)) fail("NATIVE_ID_INVALID"); return result; }
function ids(value: unknown): number[] { if (!Array.isArray(value) || value.some(item => !integer(item))) fail("NATIVE_RELATION_INVALID"); return value as number[]; }
function rows(value: unknown): Row[] { if (!Array.isArray(value) || value.some(row => !row || typeof row !== "object" || Array.isArray(row))) fail("NATIVE_RESPONSE_INVALID"); return value as Row[]; }
function minor(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail("NATIVE_AMOUNT_INVALID");
  const result = Math.round(value * 100);
  if (Math.abs(value * 100 - result) > 0.000001) fail("NATIVE_AMOUNT_INVALID");
  return result;
}
function revision(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/.test(value)) fail("NATIVE_REVISION_INVALID");
  return new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z").toISOString();
}
const text = (value: unknown, max = 200) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";

/** JSON-2 transport for one pinned Odoo database. Unknown models/methods are refused. */
export function createPinnedOdooCall(options: { origin: string; database: string; uuid: string; apiKey: string; fetch?: typeof fetch; timeoutMs?: number }): ShopOdooCall {
  const origin = new URL(options.origin);
  if (origin.protocol !== "https:" || origin.origin !== options.origin) fail("ODOO_ORIGIN_INVALID", 503);
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(options.apiKey)) fail("ODOO_NOT_CONFIGURED", 503);
  const run = options.fetch ?? fetch;
  let verified: Promise<void> | null = null;
  async function raw(model: string, method: string, body: Row) {
    if (!ALLOWED[model]?.includes(method)) fail("ODOO_METHOD_REFUSED", 503);
    const url = new URL(`/json/2/${model}/${method}`, origin);
    if (url.origin !== origin.origin) fail("ODOO_ORIGIN_INVALID", 503);
    let response: Response;
    try {
      // Workers fetch has no redirect:"error"; "manual" plus the status check below refuses redirects.
      response = await run(url, { method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(options.timeoutMs ?? 20000),
        headers: { authorization: `Bearer ${options.apiKey}`, "content-type": "application/json", accept: "application/json", "x-odoo-database": options.database },
        body: JSON.stringify(body) });
    } catch { fail("NATIVE_OUTCOME_UNKNOWN", 503); }
    if (response.status >= 300 && response.status < 400) fail("ODOO_REDIRECT_REFUSED", 503);
    const payload = await response.text();
    if (!response.ok) {
      let message = "";
      try { message = String((JSON.parse(payload) as Row).message ?? ""); } catch { /* not JSON */ }
      throw new OdooCallError(response.status, message.slice(0, 300));
    }
    try { return payload ? JSON.parse(payload) as unknown : null; } catch { fail("NATIVE_RESPONSE_INVALID", 502); }
  }
  return async (model, method, body) => {
    verified ??= (async () => {
      if (await raw("ir.config_parameter", "get_param", { key: "database.uuid" }) !== options.uuid) fail("ODOO_DATABASE_MISMATCH", 503);
    })().catch(error => { verified = null; throw error; });
    await verified;
    return raw(model, method, body);
  };
}
export class OdooCallError extends CommerceError {
  constructor(readonly httpStatus: number, readonly odooMessage: string) { super(httpStatus === 422 ? "NATIVE_REJECTED" : "NATIVE_UNAVAILABLE", httpStatus === 422 ? 409 : 503); }
}

/** Stripe TEST client restricted to Checkout Sessions. */
export function createShopStripe(apiKey: string, fetchImpl: typeof fetch = fetch, apiVersion = "2025-06-30.basil"): ShopStripe {
  if (!/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(apiKey)) fail("STRIPE_TEST_KEY_REQUIRED", 503);
  async function request(path: string, body?: URLSearchParams, idempotencyKey?: string) {
    let response: Response;
    try {
      response = await fetchImpl("https://api.stripe.com" + path, { method: body ? "POST" : "GET", body, cache: "no-store", signal: AbortSignal.timeout(15000),
        headers: { authorization: "Bearer " + apiKey, accept: "application/json", "stripe-version": apiVersion,
          ...(body ? { "content-type": "application/x-www-form-urlencoded", "idempotency-key": idempotencyKey! } : {}) } });
    } catch { fail("MERCHANDISE_PROVIDER_UNAVAILABLE", 503); }
    if (!response.ok) fail("MERCHANDISE_PROVIDER_UNAVAILABLE", 503);
    const value = await response.json().catch(() => null) as Row | null;
    if (!value || typeof value !== "object") fail("MERCHANDISE_PROVIDER_INVALID", 502);
    return value;
  }
  return {
    createCheckout: (body, key) => request("/v1/checkout/sessions", body, key),
    retrieveCheckout: sessionId => {
      if (!/^cs_test_[A-Za-z0-9]{8,250}$/.test(sessionId)) fail("MERCHANDISE_PROVIDER_INVALID", 502);
      return request("/v1/checkout/sessions/" + sessionId + "?expand[]=payment_intent.latest_charge");
    },
  };
}

const COUNTRIES = ["US", "ZA", "GB", "CA", "AU", "NZ", "NA", "BW"] as const;

export type OdooClaim = <T>(key: string, task: () => Promise<T>) => Promise<T>;
/** Serializes Odoo writes per subject across Worker isolates (D1 table odoo_backoffice_claims). */
export function createOdooClaims(db: D1Database | D1DatabaseSession, ttlSeconds = 90): OdooClaim {
  return async (key, task) => {
    const token = crypto.randomUUID(), now = Math.floor(Date.now() / 1000);
    await db.prepare("INSERT INTO odoo_backoffice_claims(claim_key,token,expires_at) VALUES(?,?,?) ON CONFLICT(claim_key) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at WHERE odoo_backoffice_claims.expires_at<?")
      .bind(key, token, now + ttlSeconds, now).run();
    const row = await db.prepare("SELECT token FROM odoo_backoffice_claims WHERE claim_key=?").bind(key).first<{ token: string }>();
    if (row?.token !== token) fail("ODOO_SYNC_BUSY", 409);
    try { return await task(); }
    finally { await db.prepare("DELETE FROM odoo_backoffice_claims WHERE claim_key=? AND token=?").bind(key, token).run().catch(() => undefined); }
  };
}
const unclaimed: OdooClaim = (_key, task) => task();

/** Standard Odoo sales back office: customer, invoice, payment record, credit note, PDF. */
export function createOdooSalesBackoffice(options: { call: ShopOdooCall; journalId: number; claim?: OdooClaim }) {
  const { call, journalId } = options, claim = options.claim ?? unclaimed;
  if (!integer(journalId)) fail("SHOP_NOT_CONFIGURED", 503);
  const context = { allowed_company_ids: [1], company_id: 1, website_id: 1, mail_create_nosubscribe: true, mail_create_nolog: true, tracking_disable: true };
  const active = (model: string, recordIds: number[]) => ({ ...context, active_model: model, active_ids: recordIds, active_id: recordIds[0] });
  const read = async (model: string, recordIds: number[], fields: string[]) => recordIds.length ? rows(await call(model, "read", { ids: recordIds, fields, context })) : [];
  const search = async (model: string, domain: unknown[], fields: string[], limit = 20) => rows(await call(model, "search_read", { domain, fields, limit, context }));
  const create = async (model: string, vals: Row, scope: Row = context) => id((await call(model, "create", { vals_list: [vals], context: scope }) as unknown[])[0]);

  async function partnerFor(account: string, allowCreate: boolean) {
    const ref = "tngo:account:" + (await merchandiseAccountScope(account)).slice(0, 40);
    const lookup = async () => {
      const found = await search("res.partner", [["ref", "=", ref], ["company_id", "in", [1, false]], ["parent_id", "=", false]], ["id"], 2);
      if (found.length > 1) fail("NATIVE_CUSTOMER_AMBIGUOUS");
      return found.length ? id(found[0].id) : null;
    };
    const existing = await lookup();
    if (existing || !allowCreate) return existing;
    // No email is stored, so Odoo cannot mail the customer from these flows.
    return claim("partner:" + ref, async () => await lookup() ?? create("res.partner", { name: "TNGO customer " + ref.slice(13, 21), ref, company_id: 1 }));
  }
  async function findOrder(reference: string) {
    const found = await search("sale.order", [["client_order_ref", "=", reference], ["company_id", "=", 1]], ["id", "partner_id", "state"], 2);
    if (found.length > 1) fail("NATIVE_ORDER_AMBIGUOUS");
    return found[0] ?? null;
  }
  const invoiceFields = ["move_type", "state", "payment_state", "amount_total", "amount_residual", "invoice_pdf_report_id", "name", "write_date"];
  async function orderInvoices(orderId: number) {
    const [order] = await read("sale.order", [orderId], ["invoice_ids"]);
    return (await read("account.move", ids(order.invoice_ids), invoiceFields)).filter(row => row.move_type === "out_invoice" && row.state !== "cancel");
  }
  /** Confirmed order -> exactly one posted invoice of the expected amount. */
  async function invoiceOrder(orderId: number, amountMinor: number) {
    let invoices = await orderInvoices(orderId);
    if (!invoices.length) {
      const scope = active("sale.order", [orderId]);
      const wizard = await create("sale.advance.payment.inv", { advance_payment_method: "delivered", sale_order_ids: [[6, 0, [orderId]]] }, scope);
      await call("sale.advance.payment.inv", "create_invoices", { ids: [wizard], context: scope });
      invoices = await orderInvoices(orderId);
    }
    if (invoices.length !== 1 || minor(invoices[0].amount_total) !== amountMinor) fail("NATIVE_INVOICE_MISMATCH");
    const invoiceId = id(invoices[0].id);
    if (invoices[0].state === "draft") await call("account.move", "action_post", { ids: [invoiceId], context });
    return invoiceId;
  }
  async function registerPayment(moveId: number, amountMinor: number, memo: string) {
    const done = ["in_payment", "paid"];
    const [move] = await read("account.move", [moveId], ["state", "payment_state"]);
    if (move.state !== "posted") fail("NATIVE_INVOICE_NOT_POSTED");
    if (done.includes(String(move.payment_state))) return;
    const scope = active("account.move", [moveId]);
    try {
      const wizard = await create("account.payment.register", { journal_id: journalId, amount: amountMinor / 100, communication: memo }, scope);
      await call("account.payment.register", "action_create_payments", { ids: [wizard], context: scope });
    } catch (error) {
      // A concurrent refresh may have registered it first; only the re-read decides.
      if (!(error instanceof OdooCallError)) throw error;
    }
    const [after] = await read("account.move", [moveId], ["payment_state"]);
    if (!done.includes(String(after.payment_state))) fail("NATIVE_PAYMENT_NOT_RECORDED", 503);
  }
  async function generatePdf(moveId: number) {
    const scope = active("account.move", [moveId]);
    const wizard = await create("account.move.send.wizard", {}, scope);
    // Print only. Never email from these flows.
    await call("account.move.send.wizard", "write", { ids: [wizard], vals: { sending_methods: [] }, context: scope });
    const [check] = await read("account.move.send.wizard", [wizard], ["sending_methods"]);
    if (Array.isArray(check.sending_methods) && check.sending_methods.length) fail("NATIVE_DOCUMENT_SEND_REFUSED");
    await call("account.move.send.wizard", "action_send_and_print", { ids: [wizard], context: scope });
  }
  async function credits(invoiceId: number) {
    return (await search("account.move", [["reversed_entry_id", "=", invoiceId], ["move_type", "=", "out_refund"], ["company_id", "=", 1]], invoiceFields, 10)).filter(row => row.state !== "cancel");
  }
  async function creditFullRefund(invoiceId: number, refundedMinor: number, memo: string) {
    let existing = await credits(invoiceId);
    if (!existing.length) {
      const [invoice] = await read("account.move", [invoiceId], ["journal_id"]);
      const scope = active("account.move", [invoiceId]);
      const wizard = await create("account.move.reversal", { reason: memo, journal_id: id(invoice.journal_id) }, scope);
      await call("account.move.reversal", "refund_moves", { ids: [wizard], context: scope });
      existing = await credits(invoiceId);
    }
    if (existing.length !== 1 || minor(existing[0].amount_total) !== refundedMinor) fail("NATIVE_CREDIT_MISMATCH");
    const creditId = id(existing[0].id);
    if (existing[0].state === "draft") await call("account.move", "action_post", { ids: [creditId], context });
    await registerPayment(creditId, refundedMinor, memo);
    return creditId;
  }
  async function documentBytes(moveId: number, partnerId: number, kind: "invoice" | "credit") {
    const fields = ["company_id", "partner_id", "commercial_partner_id", "move_type", "state", "invoice_pdf_report_id"];
    let [move] = await read("account.move", [moveId], fields);
    if (!move || id(move.company_id) !== 1 || id(move.commercial_partner_id) !== partnerId || move.move_type !== (kind === "invoice" ? "out_invoice" : "out_refund") || move.state !== "posted") fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
    if (!move.invoice_pdf_report_id) { await generatePdf(moveId); [move] = await read("account.move", [moveId], fields); }
    if (!move.invoice_pdf_report_id) fail("NATIVE_INVOICE_DOCUMENT_UNAVAILABLE");
    const [file] = await read("account.move", [moveId], ["invoice_pdf_report_file"]);
    const value = file.invoice_pdf_report_file;
    const encoded = value && typeof value === "object" ? (value as Row).content : value;
    const expected = value && typeof value === "object" ? Number((value as Row).size)
      : typeof encoded === "string" ? encoded.length / 4 * 3 - (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0) : 0;
    const bytes = decodeOdooBinaryValue(value, expected, MAX_MERCHANDISE_INVOICE_BYTES);
    if (!bytes || bytes.byteLength < 5 || String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") fail("NATIVE_INVOICE_DOCUMENT_INVALID");
    return bytes;
  }
  return { claim, context, active, read, search, create, partnerFor, findOrder, orderInvoices, invoiceOrder, registerPayment, generatePdf, credits, creditFullRefund, documentBytes };
}

export function createStripeOdooMerchandiseGateway(options: { call: ShopOdooCall; stripe: ShopStripe; config: ShopBackofficeConfig; claim?: OdooClaim }) {
  const { call, stripe, config } = options;
  for (const value of [config.pricelistId, config.carrierId, config.journalId]) if (!integer(value)) fail("SHOP_NOT_CONFIGURED", 503);
  const returnOrigin = new URL(config.returnOrigin);
  if (returnOrigin.protocol !== "https:" || returnOrigin.origin !== config.returnOrigin) fail("SHOP_NOT_CONFIGURED", 503);
  const office = createOdooSalesBackoffice({ call, journalId: config.journalId, claim: options.claim });
  const { context, read, search, partnerFor, findOrder } = office;

  async function readQuote(orderId: number, reference: string, partnerId: number, basket: MerchandiseLine[]): Promise<NativeMerchandiseQuote> {
    const [order] = await read("sale.order", [orderId], ["company_id", "partner_id", "partner_shipping_id", "client_order_ref", "pricelist_id", "currency_id", "order_line", "amount_untaxed", "amount_tax", "amount_total", "write_date", "state"]);
    if (!order || id(order.company_id) !== 1 || id(order.partner_id) !== partnerId || order.client_order_ref !== reference || id(order.pricelist_id) !== config.pricelistId) fail("NATIVE_ORDER_CHANGED");
    if (!Array.isArray(order.currency_id) || order.currency_id[1] !== "USD") fail("NATIVE_CURRENCY_MISMATCH");
    const lines = await read("sale.order.line", ids(order.order_line), ["product_id", "product_uom_qty", "price_unit", "discount", "is_delivery", "price_subtotal", "display_type"]);
    const products = lines.filter(line => line.is_delivery !== true && !line.display_type), delivery = lines.filter(line => line.is_delivery === true);
    if (products.length !== basket.length || delivery.length > 1) fail("NATIVE_LINES_CHANGED");
    const quoted = basket.map(item => {
      const line = products.find(row => id(row.product_id) === item.productId);
      if (!line || line.product_uom_qty !== item.quantity || Number(line.discount ?? 0) !== 0 || minor(line.price_unit) !== item.unitPriceMinor) fail("NATIVE_PRODUCT_CHANGED");
      return { productId: item.productId, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor };
    });
    const shippingMinor = delivery.length ? minor(delivery[0].price_subtotal) : 0;
    const subtotalMinor = quoted.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0);
    const totalMinor = minor(order.amount_total), taxMinor = minor(order.amount_tax);
    if (subtotalMinor + shippingMinor !== minor(order.amount_untaxed) || subtotalMinor + shippingMinor + taxMinor !== totalMinor) fail("NATIVE_TOTAL_MISMATCH");
    assertMinorUnits(totalMinor);
    return { nativeOrderId: orderId, partnerId, shippingPartnerId: id(order.partner_shipping_id), reference, revision: revision(order.write_date), currency: "USD",
      subtotalMinor, taxMinor, shippingMinor, totalMinor, lines: quoted };
  }

  async function quote(account: string, reference: string, basket: MerchandiseLine[], allowCreate: boolean): Promise<NativeMerchandiseQuote | null> {
    if (!/^tngo:merchandise:merch_[a-f0-9]{64}$/.test(reference) || !basket.length) fail("NATIVE_ORDER_INVALID");
    const partnerId = await partnerFor(account, allowCreate);
    if (!partnerId) return null;
    let order = await findOrder(reference);
    if (!order) {
      if (!allowCreate) return null;
      const orderId = id((await call("sale.order", "create", { vals_list: [{ partner_id: partnerId, company_id: 1, website_id: 1, pricelist_id: config.pricelistId, client_order_ref: reference,
        order_line: basket.map(line => [0, 0, { product_id: line.productId, product_uom_qty: line.quantity }]) }], context }) as unknown[])[0]);
      if (basket.some(line => line.kind !== "digital_book")) {
        const wizard = id((await call("choose.delivery.carrier", "create", { vals_list: [{ order_id: orderId, carrier_id: config.carrierId }], context }) as unknown[])[0]);
        await call("choose.delivery.carrier", "update_price", { ids: [wizard], context });
        await call("choose.delivery.carrier", "button_confirm", { ids: [wizard], context });
      }
      order = { id: orderId, partner_id: [partnerId], state: "draft" };
    }
    if (id(order.partner_id) !== partnerId) fail("NATIVE_CUSTOMER_CHANGED");
    return readQuote(id(order.id), reference, partnerId, basket);
  }

  function checkoutBody(quoted: NativeMerchandiseQuote, basket: MerchandiseLine[], orderId: string) {
    const body = new URLSearchParams({
      mode: "payment", client_reference_id: orderId, "payment_method_types[0]": "card", locale: "en",
      success_url: config.returnOrigin + "/shop/orders/" + orderId, cancel_url: config.returnOrigin + "/shop/orders/" + orderId,
      "payment_intent_data[description]": "TNGO shop test order", allow_promotion_codes: "false", "automatic_tax[enabled]": "false",
    });
    COUNTRIES.forEach((code, index) => body.set(`shipping_address_collection[allowed_countries][${index}]`, code));
    const items: Array<[string, number, number]> = basket.map(line => [line.title.slice(0, 250), line.unitPriceMinor, line.quantity]);
    if (quoted.shippingMinor) items.push(["Delivery", quoted.shippingMinor, 1]);
    if (quoted.taxMinor) items.push(["Tax", quoted.taxMinor, 1]);
    if (items.reduce((sum, [, amount, quantity]) => sum + amount * quantity, 0) !== quoted.totalMinor) fail("NATIVE_TOTAL_MISMATCH");
    items.forEach(([name, amount, quantity], index) => {
      body.set(`line_items[${index}][price_data][currency]`, "usd");
      body.set(`line_items[${index}][price_data][unit_amount]`, String(amount));
      body.set(`line_items[${index}][price_data][product_data][name]`, name);
      body.set(`line_items[${index}][quantity]`, String(quantity));
    });
    const metadata = { tngo_kind: "merchandise", tngo_order_id: orderId, tngo_reference: quoted.reference, tngo_odoo_order_id: String(quoted.nativeOrderId),
      tngo_total_minor: String(quoted.totalMinor), tngo_organization_id: "org_tngo" };
    for (const [key, value] of Object.entries(metadata)) { body.set(`metadata[${key}]`, value); body.set(`payment_intent_data[metadata][${key}]`, value); }
    applyStripeAdaptivePricing(body);
    return body;
  }

  async function checkout(account: string, quoted: NativeMerchandiseQuote, _reference: string, allowCreate: boolean, basket?: MerchandiseLine[]): Promise<NativeMerchandiseCheckout | null> {
    if (!allowCreate) return null;
    const orderId = quoted.reference.slice("tngo:merchandise:".length);
    const lines = basket ?? quoted.lines.map(line => ({ productId: line.productId, unitPriceMinor: line.unitPriceMinor, quantity: line.quantity, title: "TNGO product " + line.productId } as MerchandiseLine));
    const session = await stripe.createCheckout(checkoutBody(quoted, lines, orderId), "tngo-merchandise-checkout:" + orderId + ":" + quoted.revision);
    const url = typeof session.url === "string" ? new URL(session.url) : null;
    if (typeof session.id !== "string" || !session.id.startsWith("cs_test_") || !url || url.origin !== "https://checkout.stripe.com" || session.amount_total !== quoted.totalMinor
      || session.currency !== "usd" || session.livemode !== false || !Number.isSafeInteger(session.expires_at)) fail("MERCHANDISE_PROVIDER_INVALID", 502);
    return { transactionId: quoted.nativeOrderId, reference: quoted.reference, url: url.toString(), expiresAt: new Date(Number(session.expires_at) * 1000).toISOString(),
      providerId: 0, mode: "test", stripeSessionId: session.id };
  }

  type Paid = { paymentIntentId: string; amountMinor: number; refundedMinor: number; disputed: boolean; shipping: { name: string; street: string; street2: string; city: string; zip: string; state: string; country: string } | null };
  async function stripePayment(checkoutState: NativeMerchandiseCheckout | null | undefined, quoted: NativeMerchandiseQuote): Promise<Paid | null> {
    const sessionId = checkoutState?.stripeSessionId;
    if (!sessionId) return null;
    const session = await stripe.retrieveCheckout(sessionId);
    const metadata = (session.metadata ?? {}) as Row;
    if (session.id !== sessionId || session.livemode !== false || session.mode !== "payment" || metadata.tngo_reference !== quoted.reference
      || metadata.tngo_odoo_order_id !== String(quoted.nativeOrderId) || session.currency !== "usd" || session.amount_total !== quoted.totalMinor) fail("MERCHANDISE_PAYMENT_UNVERIFIED");
    if (session.payment_status !== "paid") return null;
    const intent = session.payment_intent as Row | null;
    if (!intent || typeof intent !== "object" || typeof intent.id !== "string" || intent.status !== "succeeded" || intent.amount_received !== quoted.totalMinor || intent.currency !== "usd") fail("MERCHANDISE_PAYMENT_UNVERIFIED");
    const charge = (intent.latest_charge ?? {}) as Row;
    const refundedMinor = Number(charge.amount_refunded ?? 0);
    if (!Number.isSafeInteger(refundedMinor) || refundedMinor < 0 || refundedMinor > quoted.totalMinor) fail("MERCHANDISE_PAYMENT_UNVERIFIED");
    const collected = (session.collected_information as Row | null)?.shipping_details ?? session.shipping_details ?? null;
    const details = collected && typeof collected === "object" ? collected as Row : null, address = (details?.address ?? null) as Row | null;
    return { paymentIntentId: intent.id, amountMinor: quoted.totalMinor, refundedMinor, disputed: charge.disputed === true,
      shipping: address ? { name: text(details!.name), street: text(address.line1), street2: text(address.line2), city: text(address.city), zip: text(address.postal_code, 20), state: text(address.state, 60), country: text(address.country, 2) } : null };
  }

  async function settleInOdoo(quoted: NativeMerchandiseQuote, paid: Paid) {
    let [order] = await read("sale.order", [quoted.nativeOrderId], ["state", "partner_id", "partner_shipping_id", "invoice_ids", "amount_total", "client_order_ref"]);
    if (!order || order.client_order_ref !== quoted.reference || id(order.partner_id) !== quoted.partnerId) fail("NATIVE_ORDER_CHANGED");
    if (["draft", "sent"].includes(String(order.state))) {
      if (paid.shipping && id(order.partner_shipping_id) === quoted.partnerId) {
        const country = paid.shipping.country ? await search("res.country", [["code", "=", paid.shipping.country]], ["id"], 1) : [];
        const shippingId = id((await call("res.partner", "create", { vals_list: [{ parent_id: quoted.partnerId, type: "delivery", company_id: 1, name: paid.shipping.name || "Delivery",
          street: paid.shipping.street, street2: paid.shipping.street2 || false, city: paid.shipping.city, zip: paid.shipping.zip, country_id: country[0] ? id(country[0].id) : false }], context }) as unknown[])[0]);
        await call("sale.order", "write", { ids: [quoted.nativeOrderId], vals: { partner_shipping_id: shippingId }, context });
        // The customer paid the quoted total; an address-driven tax change needs review, not a silent difference.
        const [after] = await read("sale.order", [quoted.nativeOrderId], ["amount_total"]);
        if (minor(after.amount_total) !== paid.amountMinor) fail("NATIVE_TOTAL_CHANGED_AFTER_PAYMENT");
      }
      await call("sale.order", "action_confirm", { ids: [quoted.nativeOrderId], context });
      [order] = await read("sale.order", [quoted.nativeOrderId], ["state", "partner_id", "partner_shipping_id", "invoice_ids", "amount_total", "client_order_ref"]);
    }
    if (order.state !== "sale") fail("NATIVE_ORDER_NOT_CONFIRMED");
    if (minor(order.amount_total) !== paid.amountMinor) fail("NATIVE_TOTAL_CHANGED_AFTER_PAYMENT");
    const invoiceId = await office.invoiceOrder(quoted.nativeOrderId, paid.amountMinor);
    await office.registerPayment(invoiceId, paid.amountMinor, "Stripe test " + paid.paymentIntentId);
    const [current] = await read("account.move", [invoiceId], ["invoice_pdf_report_id"]);
    if (!current.invoice_pdf_report_id) await office.generatePdf(invoiceId).catch(() => undefined);
    if (paid.refundedMinor > 0 && paid.refundedMinor === paid.amountMinor) await office.creditFullRefund(invoiceId, paid.refundedMinor, "Stripe test refund " + paid.paymentIntentId);
  }

  async function settlement(account: string, quoted: NativeMerchandiseQuote, checkoutState?: NativeMerchandiseCheckout | null): Promise<NativeMerchandiseSettlement> {
    const partnerId = await partnerFor(account, false);
    if (partnerId !== quoted.partnerId) fail("NATIVE_CUSTOMER_CHANGED");
    const paid = await stripePayment(checkoutState, quoted);
    if (paid && !paid.disputed) await office.claim("merch:" + quoted.reference, () => settleInOdoo(quoted, paid));
    const [order] = await read("sale.order", [quoted.nativeOrderId], ["state", "invoice_ids", "picking_ids", "write_date", "client_order_ref", "amount_total"]);
    if (!order || order.client_order_ref !== quoted.reference) fail("NATIVE_ORDER_CHANGED");
    const invoices = (await read("account.move", ids(order.invoice_ids), ["move_type", "state", "payment_state", "amount_total"])).filter(row => row.move_type === "out_invoice" && row.state === "posted");
    const creditNotes = invoices.length ? (await office.credits(id(invoices[0].id))).filter(row => row.state === "posted") : [];
    const pickings = await read("stock.picking", ids(order.picking_ids), ["state", "picking_type_code"]);
    const accounted = invoices.length === 1 && ["in_payment", "paid", "reversed"].includes(String(invoices[0].payment_state));
    return { nativeOrderId: quoted.nativeOrderId, revision: revision(order.write_date), currency: "USD", grossMinor: quoted.totalMinor,
      paid: Boolean(paid) && (paid!.disputed || accounted), disputed: paid?.disputed ?? false, refundedMinor: paid?.refundedMinor ?? 0, paymentTransactionId: null,
      invoiceIds: invoices.map(row => id(row.id)), creditNoteIds: creditNotes.map(row => id(row.id)),
      fulfilment: pickings.filter(row => row.picking_type_code === "outgoing").map(row => ({ id: id(row.id),
        state: row.state === "done" ? "done" as const : row.state === "cancel" ? "cancelled" as const : row.state === "assigned" ? "ready" as const : "waiting" as const })) };
  }

  async function invoiceDocument(account: string, quoted: NativeMerchandiseQuote, kind: "invoice" | "credit", moveId: number) {
    if (await partnerFor(account, false) !== quoted.partnerId) fail("NATIVE_CUSTOMER_CHANGED");
    return { bytes: await office.documentBytes(moveId, quoted.partnerId, kind), filename: `tngo-test-${kind}-${moveId}.pdf` };
  }

  const deliveryNotUsed = async (): Promise<never> => fail("NATIVE_DELIVERY_NOT_CONFIGURED");
  return {
    quote, checkout, settlement, invoiceDocument,
    checkoutReady: async () => undefined,
    checkoutPreparation: deliveryNotUsed, renewShippingDraft: deliveryNotUsed, refreshShippingDraft: deliveryNotUsed,
    shippingChoices: deliveryNotUsed, shippingRate: deliveryNotUsed, applyShipping: deliveryNotUsed, appliedShipping: deliveryNotUsed,
    shippingConfirmationConfigured: false,
    /** Exposed for acceptance evidence only. */
    checkoutBody,
  };
}

/** The commerce service is typed against the original Odoo-native gateway; this one fills the same contract. */
export const asMerchandiseGateway = (gateway: ReturnType<typeof createStripeOdooMerchandiseGateway>) => gateway as unknown as OdooMerchandiseGateway;
