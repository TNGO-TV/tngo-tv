// Shop: Stripe takes the payment, Odoo is the back office (quotation, order,
// invoice, payment record, credit note). Synthetic Odoo and Stripe only.
import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const account = "clerk:user_shopA", other = "clerk:user_shopB", stamp = "2026-10-09T00:00:00.000Z";
const policy = await load("lib/domain/commerce-policy.ts");
const domain = await load("lib/domain/merchandise.ts", policy);
const cryptoHelpers = await load("lib/server/crypto.ts");
const binary = await load("lib/server/odoo-binary-value.ts");
const shippingModule = await load("lib/server/merchandise-shipping.ts", { ...policy, ...domain, ...cryptoHelpers });

function fakeOdoo() {
  let next = 100;
  const db = { "res.partner": [], "sale.order": [], "sale.order.line": [], "account.move": [], "stock.picking": [], wizards: new Map() };
  const prices = { 11: 25 }, calls = [];
  const match = (row, domainList) => domainList.every(([field, op, value]) => {
    const actual = Array.isArray(row[field]) && row[field].length === 2 && typeof row[field][1] === "string" ? row[field][0] : row[field];
    return op === "=" ? (value === false ? !actual : actual === value) : op === "in" ? value.includes(actual === undefined ? false : actual) : false;
  });
  const pick = (row, fields) => Object.fromEntries([["id", row.id], ...fields.map(f => [f, row[f] ?? false])]);
  const reject = message => { const e = new Error(message); e.reject = true; throw e; };
  function totals(order) {
    const lines = db["sale.order.line"].filter(l => l.order_id === order.id);
    order.amount_untaxed = lines.reduce((s, l) => s + l.price_subtotal, 0); order.amount_tax = 0; order.amount_total = order.amount_untaxed;
    order.order_line = lines.map(l => l.id); order.write_date = "2026-10-09 10:00:0" + (next % 10);
  }
  const handlers = {
    "ir.config_parameter.get_param": () => "uuid-test",
    "res.partner.search_read": b => db["res.partner"].filter(r => match(r, b.domain)).map(r => pick(r, b.fields)),
    "res.partner.create": b => b.vals_list.map(v => { const r = { id: next++, ...v }; db["res.partner"].push(r); return r.id; }),
    "res.country.search_read": () => [{ id: 7 }],
    "sale.order.search_read": b => db["sale.order"].filter(r => match(r, b.domain)).map(r => ({ ...pick(r, b.fields), partner_id: [r.partner_id, "p"] })),
    "sale.order.create": b => b.vals_list.map(v => {
      const order = { id: next++, ...v, order_line: [], state: "draft", partner_shipping_id: v.partner_id, currency_id: [1, "USD"], invoice_ids: [], picking_ids: [] };
      db["sale.order"].push(order);
      for (const [, , line] of v.order_line) db["sale.order.line"].push({ id: next++, order_id: order.id, product_id: [line.product_id, "x"], product_uom_qty: line.product_uom_qty, price_unit: prices[line.product_id] ?? 0, discount: 0, is_delivery: false, price_subtotal: (prices[line.product_id] ?? 0) * line.product_uom_qty });
      delete order.order_line; totals(order); return order.id;
    }),
    "sale.order.read": b => b.ids.map(i => db["sale.order"].find(r => r.id === i)).map(r => pick(r, b.fields)),
    "sale.order.write": b => { for (const i of b.ids) { Object.assign(db["sale.order"].find(r => r.id === i), b.vals); } return true; },
    "sale.order.action_confirm": b => { for (const i of b.ids) { const o = db["sale.order"].find(r => r.id === i); if (o.state !== "draft") reject("not draft"); o.state = "sale"; const p = { id: next++, state: "assigned", picking_type_code: "outgoing" }; db["stock.picking"].push(p); o.picking_ids = [p.id]; } return true; },
    "sale.order.line.read": b => b.ids.map(i => db["sale.order.line"].find(r => r.id === i)).map(r => pick(r, b.fields)),
    "choose.delivery.carrier.create": b => b.vals_list.map(v => { const w = next++; db.wizards.set(w, v); return w; }),
    "choose.delivery.carrier.update_price": () => true,
    "choose.delivery.carrier.button_confirm": b => { const w = db.wizards.get(b.ids[0]); db["sale.order.line"].push({ id: next++, order_id: w.order_id, product_id: [99, "Delivery"], product_uom_qty: 1, price_unit: 5, discount: 0, is_delivery: true, price_subtotal: 5 }); totals(db["sale.order"].find(o => o.id === w.order_id)); return true; },
    "sale.advance.payment.inv.create": b => [next++],
    "sale.advance.payment.inv.create_invoices": b => {
      const order = db["sale.order"].find(o => o.id === b.context.active_ids[0]);
      if (order.invoice_ids.length) reject("nothing to invoice");
      const move = { id: next++, company_id: [1, "c"], partner_id: [order.partner_id, "p"], commercial_partner_id: [order.partner_id, "p"], move_type: "out_invoice", state: "draft", payment_state: "not_paid", amount_total: order.amount_total, journal_id: [3, "INV"], invoice_pdf_report_id: false };
      db["account.move"].push(move); order.invoice_ids = [move.id]; return true;
    },
    "account.move.read": b => b.ids.map(i => db["account.move"].find(r => r.id === i)).map(r => pick(r, b.fields)),
    "account.move.search_read": b => db["account.move"].filter(r => match(r, b.domain)).map(r => pick(r, b.fields)),
    "account.move.action_post": b => { for (const i of b.ids) db["account.move"].find(r => r.id === i).state = "posted"; return true; },
    "account.move.send.wizard.create": b => { const w = next++; db.wizards.set(w, { moves: b.context.active_ids, sending_methods: ["email"] }); return [w]; },
    "account.move.send.wizard.write": b => { Object.assign(db.wizards.get(b.ids[0]), b.vals); return true; },
    "account.move.send.wizard.read": b => [{ id: b.ids[0], sending_methods: db.wizards.get(b.ids[0]).sending_methods }],
    "account.move.send.wizard.action_send_and_print": b => {
      const w = db.wizards.get(b.ids[0]); if (w.sending_methods.length) throw new Error("would email");
      for (const i of w.moves) { const m = db["account.move"].find(r => r.id === i); m.invoice_pdf_report_id = [next++, "INV.pdf"]; const pdf = Buffer.from("%PDF-1.4 synthetic " + i); m.invoice_pdf_report_file = { content: pdf.toString("base64"), size: pdf.length }; }
      return true;
    },
    "account.payment.register.create": b => { const w = next++; db.wizards.set(w, { ...b.vals_list[0], moves: b.context.active_ids }); const m = db["account.move"].find(r => r.id === b.context.active_ids[0]); if (m.payment_state !== "not_paid") reject("nothing left to pay"); return [w]; },
    "account.payment.register.action_create_payments": b => { const w = db.wizards.get(b.ids[0]); for (const i of w.moves) { const m = db["account.move"].find(r => r.id === i); assert.equal(w.amount, m.amount_total); m.payment_state = "in_payment"; m.memo = w.communication; } return true; },
    "account.move.reversal.create": b => { const w = next++; db.wizards.set(w, { moves: b.context.active_ids }); return [w]; },
    "account.move.reversal.refund_moves": b => { for (const i of db.wizards.get(b.ids[0]).moves) { const m = db["account.move"].find(r => r.id === i); db["account.move"].push({ ...m, id: next++, move_type: "out_refund", state: "draft", payment_state: "not_paid", reversed_entry_id: [m.id, "INV"], invoice_pdf_report_id: false }); } return { res_id: next - 1 }; },
    "stock.picking.read": b => b.ids.map(i => db["stock.picking"].find(r => r.id === i)).map(r => pick(r, b.fields)),
  };
  async function call(model, method, body) {
    calls.push(model + "." + method);
    const handler = handlers[model + "." + method];
    if (!handler) throw new Error("unexpected " + model + "." + method);
    try { return structuredClone(handler(structuredClone(body))); }
    catch (error) { if (error.reject) throw new shop.OdooCallError(422, error.message); throw error; }
  }
  return { call, db, calls, prices };
}

function fakeStripe() {
  const sessions = new Map(), created = [];
  return {
    sessions, created,
    async createCheckout(body, key) {
      const existing = [...sessions.values()].find(s => s.key === key); if (existing) return structuredClone(existing.session);
      const items = []; for (let i = 0; body.has(`line_items[${i}][quantity]`); i++) items.push(Number(body.get(`line_items[${i}][price_data][unit_amount]`)) * Number(body.get(`line_items[${i}][quantity]`)));
      const metadata = {}; for (const [k, v] of body) { const m = /^metadata\[(.+)\]$/.exec(k); if (m) metadata[m[1]] = v; }
      const session = { id: "cs_test_" + "a".repeat(10) + sessions.size, url: "https://checkout.stripe.com/c/pay/cs_test_x" + sessions.size, amount_total: items.reduce((a, b) => a + b, 0), currency: "usd",
        livemode: false, mode: "payment", expires_at: Math.floor(Date.now() / 1000) + 3600, metadata, payment_status: "unpaid", payment_intent: null };
      sessions.set(session.id, { key, session, body }); created.push(body); return structuredClone(session);
    },
    async retrieveCheckout(id) { return structuredClone(sessions.get(id).session); },
    pay(id, { refunded = 0, disputed = false, amount } = {}) {
      const s = sessions.get(id).session; s.payment_status = "paid";
      s.collected_information = { shipping_details: { name: "QA Shopper", address: { line1: "1 Range Road", line2: null, city: "Cape Town", postal_code: "8001", state: "WC", country: "ZA" } } };
      s.payment_intent = { id: "pi_test_123", status: "succeeded", amount_received: amount ?? s.amount_total, currency: "usd", latest_charge: { id: "ch_test_1", amount_refunded: refunded, disputed } };
    },
  };
}

let shop;
async function harness(t) {
  const f = await studiosFixture(); t.after(() => f.close());
  const commerceAccount = await load("lib/server/merchandise-commerce.ts", { ...policy, ...domain, ...cryptoHelpers, ...shippingModule, resolveMerchandiseLines: async () => [] });
  shop = await load("lib/server/merchandise-stripe-odoo.ts", { ...policy, ...domain, ...binary, merchandiseAccountScope: commerceAccount.merchandiseAccountScope });
  const odoo = fakeOdoo(), stripe = fakeStripe();
  const source = { storefront: "books", storefrontKey: "field-manual", productId: 11, channelId: null, title: "Field manual", kind: "physical_book", revision: stamp, unitPriceMinor: 2500, currency: "USD" };
  const resolve = async lines => lines.map(line => ({ ...source, ...line }));
  const gateway = shop.createStripeOdooMerchandiseGateway({ call: odoo.call, stripe, config: { pricelistId: 7, carrierId: 1, journalId: 14, returnOrigin: "https://tngo-tv-test.zenas-capetown.workers.dev" } });
  const api = await load("lib/server/merchandise-commerce.ts", { ...policy, ...domain, ...cryptoHelpers, ...shippingModule, resolveMerchandiseLines: resolve });
  const service = api.createMerchandiseCommerce({ db: f.db, gateway: shop.asMerchandiseGateway(gateway), resolve });
  // Odoo reports pricelist_id on orders it created.
  const realCall = odoo.call;
  async function ordered(user = account) {
    let cart = await service.cart(user);
    cart = await service.saveCart(user, { accountScope: cart.accountScope, expectedVersion: cart.version, lines: [{ storefront: "books", storefrontKey: "field-manual", quantity: 2 }] });
    return service.prepare(user, { accountScope: cart.accountScope, expectedCartVersion: cart.version, idempotencyKey: "shop-order-key-1" });
  }
  const act = (order, action, user = account) => service[action](user, order.orderId, { accountScope: order.accountScope, expectedVersion: order.version });
  return { f, odoo, stripe, service, ordered, act, realCall };
}

test("quotation comes from Odoo, payment from Stripe Checkout, then Odoo confirms, invoices and records the payment", async t => {
  const h = await harness(t);
  const quoted = await h.ordered();
  assert.equal(quoted.status, "quoted");
  assert.deepEqual(quoted.totals, { subtotalMinor: 5000, taxMinor: 0, shippingMinor: 500, totalMinor: 5500, currency: "USD" });
  const [order] = h.odoo.db["sale.order"];
  assert.equal(order.pricelist_id, 7); assert.equal(order.client_order_ref, "tngo:merchandise:" + quoted.orderId); assert.equal(order.state, "draft");
  const partner = h.odoo.db["res.partner"][0];
  assert.match(partner.ref, /^tngo:account:[a-f0-9]{40}$/); assert.equal(partner.email, undefined, "no email is sent to Odoo");

  const pending = await h.act(quoted, "checkout");
  assert.equal(pending.status, "payment_pending");
  assert.match(pending.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
  const body = h.stripe.created[0];
  assert.equal(body.get("mode"), "payment"); assert.equal(body.get("metadata[tngo_odoo_order_id]"), String(order.id));
  assert.equal(body.get("success_url"), "https://tngo-tv-test.zenas-capetown.workers.dev/shop/orders/" + quoted.orderId);
  assert.equal(body.get("line_items[0][price_data][product_data][name]"), "Field manual");
  assert.equal(body.get("line_items[1][price_data][product_data][name]"), "Delivery");

  const unpaid = await h.act(pending, "refresh");
  assert.equal(unpaid.paymentVerified, false); assert.equal(h.odoo.db["sale.order"][0].state, "draft", "nothing is confirmed before Stripe says paid");

  const session = [...h.stripe.sessions.keys()][0];
  h.stripe.pay(session);
  const paid = await h.act(unpaid, "refresh");
  assert.equal(paid.status, "paid"); assert.equal(paid.paymentVerified, true);
  assert.deepEqual(paid.invoices, { status: "verified", count: 1 });
  assert.equal(h.odoo.db["sale.order"][0].state, "sale");
  const invoice = h.odoo.db["account.move"][0];
  assert.equal(invoice.state, "posted"); assert.equal(invoice.payment_state, "in_payment"); assert.equal(invoice.memo, "Stripe test pi_test_123");
  const shipping = h.odoo.db["res.partner"].find(p => p.type === "delivery");
  assert.equal(shipping.parent_id, partner.id); assert.equal(shipping.city, "Cape Town");
  assert.equal(h.odoo.db["sale.order"][0].partner_shipping_id, shipping.id);
  assert.deepEqual(paid.fulfilment, [{ state: "ready" }]);

  // Repeated refreshes never invoice or record payment twice.
  const before = h.odoo.calls.filter(c => c.endsWith("create_invoices") || c.endsWith("action_create_payments")).length;
  const again = await h.act(paid, "refresh");
  assert.equal(again.status, "paid");
  assert.equal(h.odoo.calls.filter(c => c.endsWith("create_invoices") || c.endsWith("action_create_payments")).length, before);
  assert.equal(h.odoo.db["account.move"].length, 1);

  const pdf = await h.service.invoiceDocument(account, paid.orderId, { accountScope: again.accountScope, expectedVersion: again.version, documentKey: "invoice-1" });
  assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), "%PDF-");
});

test("a full Stripe refund becomes a posted Odoo credit note with its refund payment", async t => {
  const h = await harness(t);
  let order = await h.act(await h.ordered(), "checkout");
  const session = [...h.stripe.sessions.keys()][0];
  h.stripe.pay(session);
  order = await h.act(order, "refresh");
  h.stripe.sessions.get(session).session.payment_intent.latest_charge.amount_refunded = 5500;
  order = await h.act(order, "refresh");
  assert.equal(order.status, "refunded");
  assert.deepEqual(order.refund, { amountMinor: 5500, currency: "USD" });
  const credit = h.odoo.db["account.move"].find(m => m.move_type === "out_refund");
  assert.equal(credit.state, "posted"); assert.equal(credit.payment_state, "in_payment");
  assert.deepEqual(order.documents.map(d => d.key), ["invoice-1", "credit-1"]);
  await h.act(order, "refresh");
  assert.equal(h.odoo.db["account.move"].filter(m => m.move_type === "out_refund").length, 1, "one credit note only");
});

test("a disputed payment is held and never invoiced", async t => {
  const h = await harness(t);
  let order = await h.act(await h.ordered(), "checkout");
  h.stripe.pay([...h.stripe.sessions.keys()][0], { disputed: true });
  order = await h.act(order, "refresh");
  assert.equal(order.status, "disputed"); assert.equal(order.settlementStatus, "held");
  assert.equal(h.odoo.db["account.move"].length, 0); assert.equal(h.odoo.db["sale.order"][0].state, "draft");
});

test("a Stripe amount that differs from the Odoo total is refused and Odoo is untouched", async t => {
  const h = await harness(t);
  const order = await h.act(await h.ordered(), "checkout");
  const session = [...h.stripe.sessions.keys()][0];
  h.stripe.pay(session, { amount: 100 });
  await assert.rejects(h.act(order, "refresh"), e => e.code === "MERCHANDISE_PAYMENT_UNVERIFIED");
  h.stripe.sessions.get(session).session.amount_total = 100;
  await assert.rejects(h.act(order, "refresh"), e => e.code === "MERCHANDISE_PAYMENT_UNVERIFIED");
  assert.equal(h.odoo.db["sale.order"][0].state, "draft"); assert.equal(h.odoo.db["account.move"].length, 0);
});

test("an Odoo price that differs from the shop price is refused before checkout", async t => {
  const h = await harness(t);
  h.odoo.prices[11] = 30;
  await assert.rejects(h.ordered(), e => e.code === "NATIVE_PRODUCT_CHANGED");
  assert.equal(h.stripe.created.length, 0);
});

test("another account cannot read or settle the order", async t => {
  const h = await harness(t);
  const order = await h.act(await h.ordered(), "checkout");
  await assert.rejects(h.service.getOrder(other, order.orderId), e => e.code === "ORDER_NOT_FOUND");
});

test("pinned Odoo transport verifies the database and refuses other methods; Stripe client refuses live keys", async t => {
  await harness(t);
  const seen = [];
  const fetch = async (url, init) => { seen.push([String(url), init.headers["x-odoo-database"]]); const path = new URL(url).pathname;
    return Response.json(path.endsWith("/get_param") ? "uuid-ok" : [{ id: 1 }]); };
  const call = shop.createPinnedOdooCall({ origin: "https://odoo.example.test", database: "db1", uuid: "uuid-ok", apiKey: "k".repeat(40), fetch });
  assert.deepEqual(await call("res.partner", "search_read", {}), [{ id: 1 }]);
  assert.deepEqual(seen.map(([u]) => new URL(u).pathname), ["/json/2/ir.config_parameter/get_param", "/json/2/res.partner/search_read"]);
  assert.ok(seen.every(([u, d]) => u.startsWith("https://odoo.example.test/") && d === "db1"));
  await assert.rejects(call("res.users", "write", {}), e => e.code === "ODOO_METHOD_REFUSED");
  await assert.rejects(call("sale.order", "unlink", {}), e => e.code === "ODOO_METHOD_REFUSED");
  const wrong = shop.createPinnedOdooCall({ origin: "https://odoo.example.test", database: "db1", uuid: "other", apiKey: "k".repeat(40), fetch });
  await assert.rejects(wrong("res.partner", "search_read", {}), e => e.code === "ODOO_DATABASE_MISMATCH");
  assert.throws(() => shop.createShopStripe("sk_live_abc"), e => e.code === "STRIPE_TEST_KEY_REQUIRED");
  assert.equal(shop.ODOO_TEST_COPY.origin, "https://tngo-tv-qa-20261009.odoo.com");
});
