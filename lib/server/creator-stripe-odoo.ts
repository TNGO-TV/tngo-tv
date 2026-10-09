// Creator subscription billing where Stripe takes the payment and Odoo keeps the books.
// For each Stripe-verified paid USD 100 Creator invoice (already committed by the
// webhook), Odoo gets a confirmed sales order, a posted invoice with the Stripe payment
// registered, and on a full Stripe refund a posted credit note. The customer's invoice
// list shows the Odoo invoice number and payment state; the PDF comes from Odoo.
import { CommerceError } from "../domain/commerce-policy";
import { sha256Hex } from "./crypto";
import { createCommittedCreatorInvoiceSource, type CreatorInvoiceSource } from "./odoo-creator-invoice-source";
import { getCustomerNativeInvoiceHistory, observeNativeCreatorInvoice } from "./odoo-native-invoices";
import type { NativeInvoiceObservation } from "./odoo-native-invoice-reader";
import { createOdooSalesBackoffice, type OdooClaim, type ShopOdooCall } from "./merchandise-stripe-odoo";
type Database = D1Database | D1DatabaseSession;
export const CREATOR_PLAN_PRODUCT_CODE = "TNGO-CREATOR-USD100";
function fail(code: string, status = 409): never { throw new CommerceError(code, status); }
const id = (value: unknown) => { const result = Array.isArray(value) ? value[0] : value; if (!Number.isSafeInteger(result) || Number(result) < 1) fail("NATIVE_ID_INVALID"); return Number(result); };
const minor = (value: unknown) => { if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail("NATIVE_AMOUNT_INVALID"); return Math.round(value * 100); };
const iso = (value: unknown) => { if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/.test(value)) fail("NATIVE_REVISION_INVALID"); return new Date(value.slice(0, 19).replace(" ", "T") + "Z").toISOString(); };

export function createCreatorStripeOdooBilling(options: { db: Database; call: ShopOdooCall; pricelistId: number; journalId: number; claim?: OdooClaim }) {
  const { db, call, pricelistId } = options;
  const office = createOdooSalesBackoffice({ call, journalId: options.journalId, claim: options.claim });
  const sources = createCommittedCreatorInvoiceSource({ db });
  const reference = (invoiceId: string) => "tngo:creator:" + invoiceId;
  let product: Promise<number> | null = null;
  const planProduct = () => product ??= office.search("product.product", [["default_code", "=", CREATOR_PLAN_PRODUCT_CODE], ["company_id", "in", [1, false]]], ["id"], 2)
    .then(found => { if (found.length !== 1) fail("CREATOR_PLAN_PRODUCT_UNAVAILABLE", 503); return id(found[0].id); })
    .catch(error => { product = null; throw error; });
  const settled = (source: CreatorInvoiceSource) => source.paidMinor === 10000 && !source.disputed;

  /** Idempotent: order -> confirm -> invoice -> post -> Stripe payment -> (full refund) credit note. */
  async function post(source: CreatorInvoiceSource) {
    if (!settled(source)) return null;
    return office.claim("creator:" + source.invoiceId, () => record(source));
  }
  async function record(source: CreatorInvoiceSource) {
    const partnerId = await office.partnerFor(source.accountUserId, true);
    let order = await office.findOrder(reference(source.invoiceId));
    let orderId: number;
    if (!order) {
      orderId = await office.create("sale.order", { partner_id: partnerId, company_id: 1, website_id: 1, pricelist_id: pricelistId, client_order_ref: reference(source.invoiceId),
        note: `Stripe test ${source.invoiceId}, subscription ${source.subscriptionId}, period ${new Date(source.periodStart * 1000).toISOString().slice(0, 10)} to ${new Date(source.periodEnd * 1000).toISOString().slice(0, 10)}`,
        order_line: [[0, 0, { product_id: await planProduct(), product_uom_qty: 1 }]] });
      order = { id: orderId, partner_id: partnerId, state: "draft" };
    }
    orderId = id(order.id);
    if (id(order.partner_id) !== partnerId) fail("NATIVE_CUSTOMER_CHANGED");
    const [current] = await office.read("sale.order", [orderId], ["state", "amount_total", "currency_id"]);
    if (!Array.isArray(current.currency_id) || current.currency_id[1] !== "USD" || minor(current.amount_total) !== 10000) fail("NATIVE_TOTAL_MISMATCH");
    if (["draft", "sent"].includes(String(current.state))) await call("sale.order", "action_confirm", { ids: [orderId], context: office.context });
    const invoiceId = await office.invoiceOrder(orderId, 10000);
    await office.registerPayment(invoiceId, 10000, "Stripe test " + source.invoiceId);
    if (source.refundedMinor === 10000) await office.creditFullRefund(invoiceId, 10000, "Stripe test refund " + source.invoiceId);
    return { orderId, invoiceId, partnerId };
  }

  async function located(source: CreatorInvoiceSource) {
    const order = await office.findOrder(reference(source.invoiceId));
    if (!order) return null;
    const invoices = await office.orderInvoices(id(order.id));
    if (invoices.length !== 1) return null;
    return { orderId: id(order.id), partnerId: id(order.partner_id), invoice: invoices[0] };
  }

  /** Reader for the existing audited observation receipts. */
  const reader = {
    async get(source: CreatorInvoiceSource): Promise<NativeInvoiceObservation | null> {
      const found = await located(source);
      if (!found) return null;
      const invoice = found.invoice, credits = (await office.credits(id(invoice.id))).filter(row => row.state === "posted");
      const refundedMinor = credits.reduce((sum, row) => sum + minor(row.amount_total), 0);
      const state = invoice.state === "posted" ? "posted" : invoice.state === "cancel" ? "cancel" : "draft";
      const paymentState = String(invoice.payment_state).slice(0, 40), residualMinor = minor(invoice.amount_residual), totalMinor = minor(invoice.amount_total);
      const recorded = ["paid", "in_payment"].includes(paymentState) || source.refundedMinor === 10000 && paymentState === "reversed";
      const reconciliation = source.disputed ? "held" as const
        : settled(source) && state === "posted" && recorded && residualMinor === 0 && refundedMinor === source.refundedMinor ? "matched" as const : "pending" as const;
      const updated = [invoice.write_date, ...credits.map(row => row.write_date)].map(iso).sort().at(-1)!;
      return { nativeInvoiceId: id(invoice.id), number: typeof invoice.name === "string" && invoice.name !== "/" ? invoice.name.slice(0, 200) : null, state, paymentState,
        totalMinor, residualMinor, refundedMinor, currency: "USD", sourceUpdatedAt: updated,
        sourceSha256: await sha256Hex(JSON.stringify([invoice, credits])), mappingSha256: await sha256Hex(JSON.stringify([source.invoiceId, found.orderId, id(invoice.id), found.partnerId])),
        observedAt: new Date(Math.max(Date.now(), Date.parse(updated))).toISOString(), reconciliation };
    },
  };

  async function owned(accountUserId: string, invoiceId: string) {
    const source = await sources.get(invoiceId);
    if (!source || source.accountUserId !== accountUserId) fail("CREATOR_INVOICE_NOT_FOUND", 404);
    return source;
  }

  async function invoiceHistory(accountUserId: string) {
    const before = await getCustomerNativeInvoiceHistory(db, accountUserId);
    for (const record of before.records) {
      if (record.status === "observed" && record.native?.reconciliation === "matched") continue;
      try {
        const source = await owned(accountUserId, record.invoiceId);
        await post(source);
        await observeNativeCreatorInvoice(db, reader, record.invoiceId);
      } catch (error) {
        // One invoice that cannot be recorded yet must not hide the others; it stays "pending".
        if (!(error instanceof CommerceError)) throw error;
      }
    }
    return getCustomerNativeInvoiceHistory(db, accountUserId);
  }

  /** One invoice, errors not swallowed (operator/acceptance diagnostics on the test site). */
  async function syncInvoice(accountUserId: string, invoiceId: string) {
    const source = await owned(accountUserId, invoiceId);
    const posted = await post(source);
    return { posted: Boolean(posted), ...(await observeNativeCreatorInvoice(db, reader, invoiceId)) };
  }

  async function download(accountUserId: string, invoiceId: string) {
    const source = await owned(accountUserId, invoiceId);
    const found = await located(source);
    if (!found || found.invoice.state !== "posted") fail("CREATOR_DOCUMENT_NOT_POSTED");
    const partnerId = await office.partnerFor(accountUserId, false);
    if (partnerId !== found.partnerId) fail("CREATOR_DOCUMENT_CHANGED");
    return { bytes: await office.documentBytes(id(found.invoice.id), found.partnerId, "invoice"), filename: `tngo-creator-test-invoice-${invoiceId}.pdf` };
  }
  return { post, reader, invoiceHistory, syncInvoice, download };
}
export type CreatorStripeOdooBilling = ReturnType<typeof createCreatorStripeOdooBilling>;
