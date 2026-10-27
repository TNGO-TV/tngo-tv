// Shop: Stripe takes the payment, Odoo is the back office (quotation, order,
// invoice, payment record, credit note). Synthetic Odoo and Stripe only.
import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
import { fakeOdooSales } from "./support/fake-odoo-sales.mjs";

const account = "clerk:user_shopA", other = "clerk:user_shopB", stamp = "2026-10-09T00:00:00.000Z";
const policy = await load("lib/domain/commerce-policy.ts");
const domain = await load("lib/domain/merchandise.ts", policy);
const cryptoHelpers = await load("lib/server/crypto.ts");
const binary = await load("lib/server/odoo-binary-value.ts");
const shippingModule = await load("lib/server/merchandise-shipping.ts", { ...policy, ...domain, ...cryptoHelpers });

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
  shop = await load("lib/server/merchandise-stripe-odoo.ts", { ...policy, ...domain, ...binary, merchandiseAccountScope: commerceAccount.merchandiseAccountScope, applyStripeAdaptivePricing: (body) => { body.set("adaptive_pricing[enabled]", "false"); return body; } });
  const odoo = fakeOdooSales(shop.OdooCallError), stripe = fakeStripe();
  const source = { storefront: "books", storefrontKey: "field-manual", productId: 11, channelId: null, title: "Field manual", kind: "physical_book", revision: stamp, unitPriceMinor: 2500, currency: "USD" };
  const resolve = async lines => lines.map(line => ({ ...source, ...line }));
  const gateway = shop.createStripeOdooMerchandiseGateway({ call: odoo.call, stripe, config: { pricelistId: 7, carrierId: 1, journalId: 14, returnOrigin: "https://tngo-tv-test.zenas-capetown.workers.dev" }, claim: shop.createOdooClaims(f.db) });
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
  assert.equal(shop.ODOO_TEST_COPY.origin, "https://tngo-tv-test-12102026.odoo.com");
});
