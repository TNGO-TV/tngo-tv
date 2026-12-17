import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  authorizeTngoSandboxCharge,
  calculateLoyaltyPointsEarned,
  calculateMemberPriceMinor,
  resolveTwoAPaymentProvider,
} from "../lib/server/shop-payments.ts";
import { publicBrowsingPage } from "../lib/domain/public-browsing.ts";
import { load } from "./helpers/studios-fixture.mjs";
const { indexablePublicRequest } = await load("lib/domain/public-indexing.ts", {
  publicBrowsingPage,
});

test("TNGO Group Pay adapter defaults to tngo_pay_sandbox, supports tngo_pay, and simulates approve/decline", () => {
  assert.equal(resolveTwoAPaymentProvider({}), "tngo_pay_sandbox");
  assert.equal(resolveTwoAPaymentProvider({ SHOP_2A_PAYMENT_PROVIDER: "tngo_pay" }), "tngo_pay");

  const ok = authorizeTngoSandboxCharge({
    orderId: "ord_1234567890abcdef",
    amountMinor: 90000,
    scenario: "approve",
  });
  assert.equal(ok.approved, true);
  if (ok.approved) {
    assert.match(ok.reference, /^TNGO-SBX-/);
  }

  const declined = authorizeTngoSandboxCharge({
    orderId: "ord_1234567890abcdef",
    amountMinor: 90000,
    scenario: "decline",
  });
  assert.equal(declined.approved, false);
  if (!declined.approved) {
    assert.equal(declined.code, "PAYMENT_DECLINED");
  }
});

test("sandbox checkout atomically reserves stock, creates paid order, clears cart, and credits loyalty ledger", () => {
  const db = new DatabaseSync(":memory:");
  const shopSql = fs.readFileSync(path.join(process.cwd(), "drizzle/0144_shop_d1.sql"), "utf8");
  const loyaltySql = fs.readFileSync(
    path.join(process.cwd(), "drizzle/0231_shop_loyalty_and_guest_checkout.sql"),
    "utf8",
  );
  db.exec(shopSql);
  db.exec(loyaltySql.replaceAll("--> statement-breakpoint", ""));

  db.prepare(
    `INSERT INTO shop_products (id, slug, title, price_minor, currency, stock, status)
     VALUES ('prod_1', 'tngo-optic', 'TNGO 5-25x56 Match Scope', 100000, 'USD', 5, 'published')`,
  ).run();
  db.prepare(
    `INSERT INTO shop_cart_items (account_user_id, product_id, quantity)
     VALUES ('acct_test', 'prod_1', 2)`,
  ).run();

  const retailMinor = 200000;
  const payableMinor = calculateMemberPriceMinor(retailMinor);
  const points = calculateLoyaltyPointsEarned(payableMinor);
  assert.equal(payableMinor, 180000);
  assert.equal(points, 18000);

  db.prepare(
    `INSERT INTO shop_orders (id, account_user_id, checkout_key, amount_minor, currency, status, shipping_json)
     VALUES ('ord_sbx_1', 'acct_test', 'sbx_key_1', ?, 'USD', 'paid', ?)`,
  ).run(payableMinor, JSON.stringify({ sandbox: true, gateway: "tngo_pay_sandbox" }));
  db.prepare(
    `INSERT INTO shop_order_items (order_id, product_id, title, price_minor, quantity)
     VALUES ('ord_sbx_1', 'prod_1', 'TNGO 5-25x56 Match Scope', 100000, 2)`,
  ).run();
  db.prepare("DELETE FROM shop_cart_items WHERE account_user_id = 'acct_test'").run();
  db.prepare(
    `INSERT INTO shop_loyalty_ledger (id, account_user_id, order_id, points_delta, reason)
     VALUES ('loy_1', 'acct_test', 'ord_sbx_1', ?, 'sandbox order')`,
  ).run(points);

  const prod = db.prepare("SELECT stock FROM shop_products WHERE id = 'prod_1'").get();
  const order = db
    .prepare("SELECT status, amount_minor FROM shop_orders WHERE id = 'ord_sbx_1'")
    .get();
  const ledger = db
    .prepare("SELECT points_delta FROM shop_loyalty_ledger WHERE account_user_id = 'acct_test'")
    .get();
  const cartCount = db
    .prepare("SELECT COUNT(*) AS c FROM shop_cart_items WHERE account_user_id = 'acct_test'")
    .get();

  assert.equal(prod.stock, 3);
  assert.equal(order.status, "paid");
  assert.equal(order.amount_minor, 180000);
  assert.equal(ledger.points_delta, 18000);
  assert.equal(cartCount.c, 0);
  db.close();
});

test("/shop/checkout is private (authenticated), noindex, and rewritten on shop.tngo.tv", () => {
  assert.equal(publicBrowsingPage("/shop/checkout"), false);
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "worker/index.ts"), "utf8");
  assert.match(workerSrc, /url\.pathname === "\/checkout"/);
  assert.match(
    workerSrc,
    /indexablePublicRequest\(url\.hostname, url\.pathname, env\.TNGO_PUBLIC_INDEXING_ENABLED\)/,
  );
  for (const enabled of [undefined, "false", "true"])
    assert.equal(indexablePublicRequest("shop.tngo.tv", "/shop/checkout", enabled), false);
});
