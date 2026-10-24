// Task 10: Stripe-verified Creator invoices are recorded in Odoo (order, posted invoice,
// registered Stripe payment, credit note on full refund) and listed with the Odoo number.
import assert from "node:assert/strict";
import test from "node:test";
import { nativeInvoiceFixture } from "./support/odoo-native-invoice-fixture.mjs";
import { fakeOdooSales } from "./support/fake-odoo-sales.mjs";
import { load } from "./helpers/studios-fixture.mjs";

async function harness(t, down = false) {
  const f = await nativeInvoiceFixture(t);
  const policy = { ...(await load("lib/domain/commerce-policy.ts")), ...(f.deps.CommerceError ? { CommerceError: f.deps.CommerceError } : {}) }, domain = await load("lib/domain/merchandise.ts", policy);
  const binary = await load("lib/server/odoo-binary-value.ts"), cryptoHelpers = await load("lib/server/crypto.ts");
  const shop = await load("lib/server/merchandise-stripe-odoo.ts", { ...policy, ...domain, ...binary, merchandiseAccountScope: async account => cryptoHelpers.sha256Hex(JSON.stringify(["tngo-merchandise-account-v1", "org_tngo", 1, 1, account])) , applyStripeAdaptivePricing: (body) => { body.set("adaptive_pricing[enabled]", "false"); return body; } });
  const odoo = fakeOdooSales(shop.OdooCallError);
  const api = await load("lib/server/creator-stripe-odoo.ts", { ...f.deps, ...policy, ...cryptoHelpers, createOdooSalesBackoffice: shop.createOdooSalesBackoffice });
  const call = down ? async () => { throw new shop.OdooCallError(503, "down"); } : odoo.call;
  const billing = api.createCreatorStripeOdooBilling({ db: f.db, claim: shop.createOdooClaims(f.db), call, pricelistId: 7, journalId: 14 });
  const list = () => f.asUser(() => billing.invoiceHistory(f.user.accountUserId));
  return { ...f, odoo, billing, list };
}

test("a paid Creator invoice is recorded in Odoo and listed with the Odoo number and verified payment", async t => {
  const h = await harness(t);
  const history = await h.list();
  assert.equal(history.records.length, 1);
  const [record] = history.records;
  assert.equal(record.status, "observed");
  assert.match(record.native.number, /^INV\/TEST\/\d+$/);
  assert.equal(record.native.reconciliation, "matched"); assert.equal(record.native.totalMinor, 10000); assert.equal(record.native.residualMinor, 0);
  const [order] = h.odoo.db["sale.order"];
  assert.equal(order.client_order_ref, "tngo:creator:" + h.remote.invoice.id); assert.equal(order.state, "sale"); assert.equal(order.pricelist_id, 7);
  const [invoice] = h.odoo.db["account.move"];
  assert.equal(invoice.state, "posted"); assert.equal(invoice.payment_state, "in_payment"); assert.equal(invoice.memo, "Stripe test " + h.remote.invoice.id);
  // Listing again does not touch Odoo writes again.
  const writes = h.odoo.calls.filter(c => /create|action_/.test(c)).length;
  await h.list();
  assert.equal(h.odoo.calls.filter(c => /create|action_/.test(c)).length, writes);
  const pdf = await h.billing.download(h.user.accountUserId, h.remote.invoice.id);
  assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), "%PDF-");
  await assert.rejects(h.billing.download("clerk:user_other", h.remote.invoice.id), e => e.code === "CREATOR_INVOICE_NOT_FOUND");
});

test("a full Stripe refund becomes a posted Odoo credit note and the record stays reconciled", async t => {
  const h = await harness(t);
  await h.list();
  await h.refund(10000);
  const [record] = (await h.list()).records;
  assert.equal(record.native.refundedMinor, 10000); assert.equal(record.native.reconciliation, "matched");
  const credits = h.odoo.db["account.move"].filter(m => m.move_type === "out_refund");
  assert.equal(credits.length, 1); assert.equal(credits[0].state, "posted"); assert.equal(credits[0].payment_state, "in_payment");
});

test("Odoo being unavailable leaves the invoice listed as not linked instead of failing the page", async t => {
  const h = await harness(t, true);
  const result = await h.list();
  assert.equal(result.records.length, 1); assert.equal(result.records[0].status, "not_linked");
});

test("concurrent invoice lists create one Odoo customer and one order", async t => {
  const h = await harness(t);
  const results = await Promise.allSettled([h.list(), h.list(), h.list()]);
  assert.ok(results.every(r => r.status === "fulfilled"));
  assert.equal(h.odoo.db["res.partner"].length, 1);
  assert.equal(h.odoo.db["sale.order"].length, 1);
  assert.equal(h.odoo.db["account.move"].length, 1);
  const [record] = (await h.list()).records;
  assert.equal(record.native.reconciliation, "matched");
  assert.equal(h.raw.prepare("SELECT count(*) n FROM odoo_backoffice_claims").get().n, 0, "claims are released");
});
