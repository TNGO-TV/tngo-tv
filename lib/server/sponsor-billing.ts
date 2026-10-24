// Sponsor billing: the owner bills a sponsor for an approved sponsor message at a
// price the owner sets; Odoo holds the quotation, order, invoice and credit note;
// the sponsor pays with Stripe Checkout in the app. Same shape as the shop and
// Creator billing: Stripe takes the money, Odoo keeps the books.
import { CommerceError } from "../domain/commerce-policy";
import { applyStripeAdaptivePricing } from "./commerce-currency";
import { validatePartnerMessageInput } from "../domain/partner-messages";
import { sha256Hex } from "./crypto";
import { owner, reviewSql, sponsorSql } from "./advertising-accounting";
import { ownerPartnerMessageSelect } from "./partner-messages";
import { createOdooSalesBackoffice, type OdooClaim, type ShopOdooCall, type ShopStripe } from "./merchandise-stripe-odoo";
type Database = D1Database | D1DatabaseSession;
type Row = Record<string, unknown>;
type Actor = { accountUserId: string; email: string; provider?: string };
type Order = { id: string; message_id: string; message_version: number; content_sha256: string; headline: string; sponsor_account_user_id: string; sponsor_channel_id: string;
  amount_minor: number; currency: "USD"; reference: string; odoo_order_id: number | null; total_minor: number | null; status: string; checkout_json: string | null; settlement_json: string | null;
  version: number; created_by: string; created_at: string; updated_at: string };
export const SPONSORSHIP_PRODUCT_CODE = "TNGO-SPONSORSHIP";
function fail(code: string, status = 409): never { throw new CommerceError(code, status); }
const idOf = (value: unknown) => { const id = Array.isArray(value) ? value[0] : value; if (!Number.isSafeInteger(id) || Number(id) < 1) fail("NATIVE_ID_INVALID"); return Number(id); };
const minor = (value: unknown) => { if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail("NATIVE_AMOUNT_INVALID"); return Math.round(value * 100); };
const stable = (value: unknown) => JSON.stringify(value);

export function createSponsorBilling(options: { db: Database; call: ShopOdooCall; stripe: ShopStripe; claim: OdooClaim; pricelistId: number; journalId: number; returnOrigin: string }) {
  const { db, call, stripe, claim, pricelistId } = options;
  const office = createOdooSalesBackoffice({ call, journalId: options.journalId, claim });
  const load = (id: string) => db.prepare("SELECT * FROM sponsor_billing_orders WHERE id=? AND organization_id='org_tngo'").bind(id).first<Order>();
  let product: Promise<number> | null = null;
  const sponsorshipProduct = () => product ??= office.search("product.product", [["default_code", "=", SPONSORSHIP_PRODUCT_CODE], ["company_id", "in", [1, false]]], ["id"], 2)
    .then(found => { if (found.length !== 1) fail("SPONSORSHIP_PRODUCT_UNAVAILABLE", 503); return idOf(found[0].id); })
    .catch(error => { product = null; throw error; });

  async function update(row: Order, fields: Partial<Pick<Order, "status" | "odoo_order_id" | "total_minor" | "checkout_json" | "settlement_json">>, actor: string, action: string) {
    const next = { ...row, ...fields }, now = new Date().toISOString();
    const result = await db.batch([
      db.prepare("UPDATE sponsor_billing_orders SET status=?,odoo_order_id=?,total_minor=?,checkout_json=?,settlement_json=?,version=version+1,updated_at=? WHERE id=? AND version=?")
        .bind(next.status, next.odoo_order_id, next.total_minor, next.checkout_json, next.settlement_json, now, row.id, row.version),
      db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at) SELECT ?,'org_tngo',?,?,'sponsor_billing_order',?,?,?,? WHERE changes()=1")
        .bind("audit_sponsor_bill_" + crypto.randomUUID(), actor, action, row.id, row.id + ":" + (row.version + 1), stable({ status: next.status, odooOrderId: next.odoo_order_id, totalMinor: next.total_minor }), now),
    ]);
    if (Number(result[0].meta?.changes ?? 0) !== 1) fail("SPONSOR_BILL_CHANGED");
    return (await load(row.id))!;
  }

  /** Owner: create the Odoo quotation for an approved sponsor message. Idempotent per key. */
  async function create(actor: Actor, input: Row) {
    const email = await owner(db, actor as never);
    const keys = "amountMinor contentSha256 idempotencyKey messageId messageVersion sponsorAccountUserId sponsorChannelId";
    if (!input || typeof input !== "object" || Object.keys(input).sort().join(" ") !== keys) fail("SPONSOR_BILL_INVALID", 400);
    const { messageId, messageVersion, contentSha256, sponsorChannelId, sponsorAccountUserId, amountMinor, idempotencyKey } = input;
    if (typeof messageId !== "string" || !Number.isSafeInteger(messageVersion) || typeof contentSha256 !== "string" || !/^[a-f0-9]{64}$/.test(contentSha256)
      || typeof sponsorChannelId !== "string" || typeof sponsorAccountUserId !== "string" || !/^clerk:user_[A-Za-z0-9]{1,180}$/.test(sponsorAccountUserId)
      || !Number.isSafeInteger(amountMinor) || Number(amountMinor) < 100 || Number(amountMinor) > 100000000
      || typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) fail("SPONSOR_BILL_INVALID", 400);
    const message = await db.prepare(ownerPartnerMessageSelect + " WHERE pm.organization_id='org_tngo' AND pm.id=? AND pm.version=?").bind(messageId, messageVersion).first<Row>();
    const valid = message ? validatePartnerMessageInput(message) : null;
    if (!message || !valid?.value || await sha256Hex(stable(valid.value)) !== contentSha256
      || !await db.prepare("SELECT 1 AS ok WHERE " + reviewSql).bind(messageId, messageVersion, contentSha256).first()) fail("SPONSOR_MESSAGE_NOT_APPROVED");
    if (!await db.prepare("SELECT 1 AS ok WHERE " + sponsorSql).bind(sponsorChannelId, sponsorAccountUserId).first()) fail("SPONSOR_NOT_ELIGIBLE");
    const id = "sponsor_bill_" + await sha256Hex(stable(["org_tngo", email, idempotencyKey]));
    let row = await load(id);
    if (row && (row.message_id !== messageId || row.amount_minor !== amountMinor || row.sponsor_account_user_id !== sponsorAccountUserId)) fail("IDEMPOTENCY_CONFLICT");
    if (!row) {
      const now = new Date().toISOString();
      await db.prepare(`INSERT OR IGNORE INTO sponsor_billing_orders(id,message_id,message_version,content_sha256,headline,sponsor_account_user_id,sponsor_channel_id,amount_minor,reference,status,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,'creating',?,?,?)`).bind(id, messageId, messageVersion, contentSha256, String(message.headline).slice(0, 255), sponsorAccountUserId, sponsorChannelId, amountMinor, "tngo:sponsor:" + id, email, now, now).run();
      row = (await load(id))!;
    }
    if (row.status !== "creating") return view(row);
    const orderId = await claim("sponsor:" + id, async () => {
      const found = await office.findOrder(row!.reference);
      if (found) return idOf(found.id);
      const partnerId = await office.partnerFor(sponsorAccountUserId, true);
      return office.create("sale.order", { partner_id: partnerId, company_id: 1, website_id: 1, pricelist_id: pricelistId, client_order_ref: row!.reference,
        order_line: [[0, 0, { product_id: await sponsorshipProduct(), product_uom_qty: 1, price_unit: Number(amountMinor) / 100, name: "Sponsorship: " + row!.headline }]] });
    });
    const [order] = await office.read("sale.order", [orderId], ["amount_total", "currency_id", "client_order_ref"]);
    if (order.client_order_ref !== row.reference || !Array.isArray(order.currency_id) || order.currency_id[1] !== "USD") fail("NATIVE_ORDER_CHANGED");
    return view(await update(row, { status: "quoted", odoo_order_id: orderId, total_minor: minor(order.amount_total) }, email, "sponsor_billing.quoted"));
  }

  async function sponsorRow(actor: Actor, id: string) {
    if (typeof id !== "string" || !/^sponsor_bill_[a-f0-9]{64}$/.test(id)) fail("SPONSOR_BILL_NOT_FOUND", 404);
    const row = await load(id);
    if (!row || row.sponsor_account_user_id !== actor.accountUserId) fail("SPONSOR_BILL_NOT_FOUND", 404);
    return row;
  }

  /** Sponsor: Stripe Checkout for exactly the Odoo total. */
  async function pay(actor: Actor, id: string) {
    let row = await sponsorRow(actor, id);
    if (row.status === "payment_pending" && row.checkout_json) return view(row);
    if (row.status !== "quoted" || !row.odoo_order_id || !row.total_minor) fail("SPONSOR_BILL_NOT_PAYABLE");
    const [order] = await office.read("sale.order", [row.odoo_order_id], ["amount_total", "state"]);
    if (minor(order.amount_total) !== row.total_minor || !["draft", "sent"].includes(String(order.state))) fail("NATIVE_QUOTE_CHANGED");
    const body = new URLSearchParams({ mode: "payment", client_reference_id: row.id, "payment_method_types[0]": "card", locale: "en",
      success_url: options.returnOrigin + "/account/advertising", cancel_url: options.returnOrigin + "/account/advertising",
      "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(row.total_minor),
      "line_items[0][price_data][product_data][name]": ("Sponsorship: " + row.headline).slice(0, 250), "line_items[0][quantity]": "1",
      "payment_intent_data[description]": "TNGO sponsorship (test)", allow_promotion_codes: "false", "automatic_tax[enabled]": "false" });
    const metadata = { tngo_kind: "sponsorship", tngo_reference: row.reference, tngo_odoo_order_id: String(row.odoo_order_id), tngo_total_minor: String(row.total_minor), tngo_organization_id: "org_tngo" };
    for (const [key, value] of Object.entries(metadata)) { body.set(`metadata[${key}]`, value); body.set(`payment_intent_data[metadata][${key}]`, value); }
    applyStripeAdaptivePricing(body);
    const session = await stripe.createCheckout(body, "tngo-sponsor-checkout:" + row.id);
    const url = typeof session.url === "string" ? new URL(session.url) : null;
    if (typeof session.id !== "string" || !session.id.startsWith("cs_test_") || !url || url.origin !== "https://checkout.stripe.com" || session.amount_total !== row.total_minor || session.livemode !== false) fail("SPONSOR_PROVIDER_INVALID", 502);
    row = await update(row, { status: "payment_pending", checkout_json: stable({ sessionId: session.id, url: url.toString(), expiresAt: new Date(Number(session.expires_at) * 1000).toISOString() }) }, actor.email, "sponsor_billing.checkout");
    return view(row);
  }

  /** Verifies the Stripe payment, then records it in Odoo (order, invoice, payment, credit note). */
  async function settle(row: Order, actorEmail: string) {
    if (!row.checkout_json || !row.odoo_order_id || !row.total_minor) return row;
    const checkout = JSON.parse(row.checkout_json) as { sessionId: string };
    const session = await stripe.retrieveCheckout(checkout.sessionId);
    const metadata = (session.metadata ?? {}) as Row;
    if (session.id !== checkout.sessionId || session.livemode !== false || metadata.tngo_reference !== row.reference || session.amount_total !== row.total_minor || session.currency !== "usd") fail("SPONSOR_PAYMENT_UNVERIFIED");
    if (session.payment_status !== "paid") return row;
    const intent = session.payment_intent as Row | null;
    if (!intent || typeof intent.id !== "string" || intent.status !== "succeeded" || intent.amount_received !== row.total_minor) fail("SPONSOR_PAYMENT_UNVERIFIED");
    const charge = (intent.latest_charge ?? {}) as Row, refundedMinor = Number(charge.amount_refunded ?? 0), disputed = charge.disputed === true;
    if (!Number.isSafeInteger(refundedMinor) || refundedMinor < 0 || refundedMinor > row.total_minor) fail("SPONSOR_PAYMENT_UNVERIFIED");
    const settlement: Row = { paymentIntentId: intent.id, paidMinor: row.total_minor, refundedMinor, disputed, invoiceIds: [] as number[], creditNoteIds: [] as number[] };
    if (!disputed) await claim("sponsor:" + row.id, async () => {
      const orderId = row.odoo_order_id!;
      const [order] = await office.read("sale.order", [orderId], ["state", "amount_total"]);
      if (minor(order.amount_total) !== row.total_minor) fail("NATIVE_TOTAL_CHANGED_AFTER_PAYMENT");
      if (["draft", "sent"].includes(String(order.state))) await call("sale.order", "action_confirm", { ids: [orderId], context: office.context });
      const invoiceId = await office.invoiceOrder(orderId, row.total_minor!);
      await office.registerPayment(invoiceId, row.total_minor!, "Stripe test " + intent.id);
      const [current] = await office.read("account.move", [invoiceId], ["invoice_pdf_report_id"]);
      if (!current.invoice_pdf_report_id) await office.generatePdf(invoiceId).catch(() => undefined);
      if (refundedMinor === row.total_minor) await office.creditFullRefund(invoiceId, refundedMinor, "Stripe test refund " + intent.id);
      settlement.invoiceIds = [invoiceId];
      settlement.creditNoteIds = (await office.credits(invoiceId)).filter(c => c.state === "posted").map(c => idOf(c.id));
    });
    const status = disputed ? "disputed" : refundedMinor === row.total_minor ? "refunded" : refundedMinor > 0 ? "partially_refunded" : "paid";
    if (status === row.status && stable(settlement) === row.settlement_json) return row;
    return update(row, { status, settlement_json: stable(settlement) }, actorEmail, "sponsor_billing.settled");
  }
  async function refresh(actor: Actor, id: string, asOwner = false) {
    if (asOwner) { const email = await owner(db, actor as never); const row = await load(id); if (!row) fail("SPONSOR_BILL_NOT_FOUND", 404); return view(await settle(row, email)); }
    return view(await settle(await sponsorRow(actor, id), actor.email));
  }
  async function invoice(actor: Actor, id: string, kind: "invoice" | "credit" = "invoice") {
    const row = await sponsorRow(actor, id);
    const settlement = row.settlement_json ? JSON.parse(row.settlement_json) as { invoiceIds: number[]; creditNoteIds: number[] } : null;
    const moveId = kind === "invoice" ? settlement?.invoiceIds[0] : settlement?.creditNoteIds[0];
    if (!moveId) fail("SPONSOR_DOCUMENT_NOT_POSTED");
    const partnerId = await office.partnerFor(row.sponsor_account_user_id, false);
    if (!partnerId) fail("SPONSOR_DOCUMENT_CHANGED");
    return { bytes: await office.documentBytes(moveId, partnerId, kind), filename: `tngo-sponsorship-${kind}-${moveId}.pdf` };
  }
  function view(row: Order) {
    const checkout = row.checkout_json ? JSON.parse(row.checkout_json) as { url: string; expiresAt: string } : null;
    const settlement = row.settlement_json ? JSON.parse(row.settlement_json) as { refundedMinor: number; invoiceIds: number[]; creditNoteIds: number[] } : null;
    return { id: row.id, headline: row.headline, status: row.status, amountMinor: row.amount_minor, totalMinor: row.total_minor, currency: row.currency, version: row.version,
      checkoutUrl: row.status === "payment_pending" && checkout && Date.parse(checkout.expiresAt) > Date.now() ? checkout.url : null,
      refundedMinor: settlement?.refundedMinor ?? 0, invoice: Boolean(settlement?.invoiceIds?.length), creditNote: Boolean(settlement?.creditNoteIds?.length),
      sponsorChannelId: row.sponsor_channel_id, createdAt: row.created_at, updatedAt: row.updated_at, mode: "test" as const };
  }
  async function sponsorList(actor: Actor) {
    const rows = await db.prepare("SELECT * FROM sponsor_billing_orders WHERE sponsor_account_user_id=? AND organization_id='org_tngo' ORDER BY created_at DESC LIMIT 50").bind(actor.accountUserId).all<Order>();
    return { records: (rows.results ?? []).map(view), mode: "test" as const, paymentAuthority: "stripe" as const, accountingAuthority: "odoo" as const };
  }
  async function ownerList(actor: Actor) {
    await owner(db, actor as never);
    const rows = await db.prepare("SELECT * FROM sponsor_billing_orders WHERE organization_id='org_tngo' ORDER BY created_at DESC LIMIT 50").all<Order>();
    return { records: (rows.results ?? []).map(view), mode: "test" as const, paymentAuthority: "stripe" as const, accountingAuthority: "odoo" as const };
  }
  return { create, pay, refresh, invoice, sponsorList, ownerList };
}
