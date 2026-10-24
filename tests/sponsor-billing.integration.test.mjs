// Task 8 (advertising): the owner bills a sponsor for an approved sponsor message at a
// price the owner sets; Odoo holds the quotation, invoice and credit note; the sponsor
// pays with Stripe Checkout; the app records it in Odoo.
import assert from "node:assert/strict";
import test from "node:test";
import { advertisingFixture } from "./support/advertising-accounting-fixture.mjs";
import { fakeOdooSales } from "./support/fake-odoo-sales.mjs";
import { load } from "./helpers/studios-fixture.mjs";

async function harness(t) {
  const f = await advertisingFixture(t);
  const policy = { ...(await load("lib/domain/commerce-policy.ts")), ...(f.deps.CommerceError ? { CommerceError: f.deps.CommerceError } : {}) };
  const domain = await load("lib/domain/merchandise.ts", policy), binary = await load("lib/server/odoo-binary-value.ts");
  const shop = await load("lib/server/merchandise-stripe-odoo.ts", { ...policy, ...domain, ...binary, merchandiseAccountScope: async a => f.deps.sha256Hex(JSON.stringify(["tngo-merchandise-account-v1", "org_tngo", 1, 1, a])), applyStripeAdaptivePricing: (body) => { body.set("adaptive_pricing[enabled]", "false"); return body; } });
  const odoo = fakeOdooSales(shop.OdooCallError);
  odoo.db["product.product"] = [];
  const realCall = odoo.call;
  // Sponsorship product lookup, and price_unit chosen by the owner.
  const call = async (model, method, body) => {
    if (model === "product.product") return body.domain[0][2] === "TNGO-SPONSORSHIP" ? [{ id: 13 }] : [];
    if (model === "sale.order" && method === "create") { odoo.prices[13] = body.vals_list[0].order_line[0][2].price_unit; }
    return realCall(model, method, body);
  };
  const sessions = new Map();
  const stripe = {
    async createCheckout(body, key) { const id = "cs_test_sponsor" + sessions.size + "aaaaaaaa"; const s = { id, url: "https://checkout.stripe.com/c/pay/" + id, amount_total: Number(body.get("line_items[0][price_data][unit_amount]")), currency: "usd", livemode: false, expires_at: Math.floor(Date.now() / 1000) + 3600, metadata: Object.fromEntries([...body].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v])), payment_status: "unpaid" }; sessions.set(id, s); return structuredClone(s); },
    async retrieveCheckout(id) { return structuredClone(sessions.get(id)); },
  };
  const api = await load("lib/server/sponsor-billing.ts", { ...f.deps, ...policy, createOdooSalesBackoffice: shop.createOdooSalesBackoffice, applyStripeAdaptivePricing: (body) => { body.set("adaptive_pricing[enabled]", "false"); return body; } });
  const billing = api.createSponsorBilling({ db: f.db, call, stripe, claim: shop.createOdooClaims(f.db), pricelistId: 7, journalId: 14, returnOrigin: "https://tngo-tv-test.zenas-capetown.workers.dev" });
  const bill = (change = {}) => f.asOwner(() => billing.create(f.owner, { messageId: f.input.messageId, messageVersion: f.input.messageVersion, contentSha256: f.input.contentSha256,
    sponsorChannelId: f.input.sponsorChannelId, sponsorAccountUserId: f.input.sponsorAccountUserId, amountMinor: 25000, idempotencyKey: "sponsor-bill-key-0001", ...change }));
  const pay = id => { const s = [...sessions.values()].at(-1); s.payment_status = "paid"; s.payment_intent = { id: "pi_sponsor_1", status: "succeeded", amount_received: s.amount_total, latest_charge: { amount_refunded: 0, disputed: false } }; return s; };
  return { ...f, odoo, billing, bill, pay, sessions };
}

test("owner quotes in Odoo, sponsor pays with Stripe, Odoo confirms, invoices and records the payment", async t => {
  const h = await harness(t);
  const quoted = await h.bill();
  assert.equal(quoted.status, "quoted"); assert.equal(quoted.totalMinor, 25000);
  assert.deepEqual(await h.bill(), quoted, "same key replays");
  const [order] = h.odoo.db["sale.order"];
  assert.match(order.client_order_ref, /^tngo:sponsor:sponsor_bill_[a-f0-9]{64}$/); assert.equal(order.state, "draft");
  const sponsor = h.sponsor;
  const pending = await h.billing.pay(sponsor, quoted.id);
  assert.equal(pending.status, "payment_pending"); assert.match(pending.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal((await h.billing.refresh(sponsor, quoted.id)).status, "payment_pending");
  h.pay();
  const paid = await h.billing.refresh(sponsor, quoted.id);
  assert.equal(paid.status, "paid"); assert.equal(paid.invoice, true);
  assert.equal(h.odoo.db["sale.order"][0].state, "sale");
  const [invoice] = h.odoo.db["account.move"];
  assert.equal(invoice.state, "posted"); assert.equal(invoice.payment_state, "in_payment"); assert.equal(invoice.amount_total, 250);
  const pdf = await h.billing.invoice(sponsor, quoted.id);
  assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), "%PDF-");
  [...h.sessions.values()].at(-1).payment_intent.latest_charge.amount_refunded = 25000;
  const refunded = await h.billing.refresh(sponsor, quoted.id);
  assert.equal(refunded.status, "refunded"); assert.equal(refunded.creditNote, true);
  assert.equal(h.odoo.db["account.move"].filter(m => m.move_type === "out_refund" && m.state === "posted").length, 1);
});

test("only the owner can bill, only for approved messages and eligible sponsors; only the sponsor can pay", async t => {
  const h = await harness(t);
  await assert.rejects(h.as(h.sponsor, () => h.billing.create(h.sponsor, {})), e => e.code === "ADVERTISING_OWNER_REQUIRED");
  await assert.rejects(h.bill({ contentSha256: "a".repeat(64) }), e => e.code === "SPONSOR_MESSAGE_NOT_APPROVED");
  await assert.rejects(h.bill({ sponsorAccountUserId: h.other.accountUserId }), e => e.code === "SPONSOR_NOT_ELIGIBLE");
  await assert.rejects(h.bill({ amountMinor: 50 }), e => e.code === "SPONSOR_BILL_INVALID");
  const quoted = await h.bill();
  await assert.rejects(h.billing.pay(h.other, quoted.id), e => e.code === "SPONSOR_BILL_NOT_FOUND");
  assert.equal((await h.billing.sponsorList(h.other)).records.length, 0);
  assert.equal((await h.billing.sponsorList(h.sponsor)).records.length, 1);
});
