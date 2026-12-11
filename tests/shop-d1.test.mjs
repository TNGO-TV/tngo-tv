import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
async function fixture(t) {
  const f = await d1Fixture(t);
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => f.db });
  const objects = new Map();
  const calls = [];
  const configuration = { checkoutConfigured: true };
  const stripe = await loadD1Module("lib/server/shop-stripe.ts", {
    ...shop,
    getD1: () => f.db,
    stripeTestConfigurationStatus: () => configuration,
    requireStripeTestApiKey: () => "sk_test_fixture",
    retrieveStripeTestObject: async (path) => {
      if (path.startsWith("/v1/refunds?")) {
        const charge = new URL("https://api.stripe.com" + path).searchParams.get("charge");
        assert.ok(objects.has(charge));
        return {
          data: [...objects.values()].filter(
            (value) => value.object === "refund" && value.charge === charge,
          ),
          has_more: false,
        };
      }
      const id = path.split("/").at(-1).split("?")[0];
      assert.ok(objects.has(id), `Provider object ${id}`);
      return structuredClone(objects.get(id));
    },
    fetch: async (url, init) => {
      calls.push({ url, body: init.body, key: init.headers["idempotency-key"] });
      const b = init.body;
      if (url.endsWith("/refunds"))
        return Response.json({
          id: "re_requested",
          object: "refund",
          payment_intent: b.get("payment_intent"),
          amount: Number(b.get("amount")),
          currency: "usd",
          status: "pending",
        });
      let amountTotal = 0;
      for (let index = 0; b.has(`line_items[${index}][quantity]`); index++) {
        amountTotal +=
          Number(b.get(`line_items[${index}][price_data][unit_amount]`)) *
          Number(b.get(`line_items[${index}][quantity]`));
      }
      const session = {
        id: "cs_test_shop",
        object: "checkout.session",
        livemode: false,
        status: "open",
        payment_status: "unpaid",
        amount_total: amountTotal,
        currency: "usd",
        client_reference_id: b.get("client_reference_id"),
        metadata: {
          shop_order_id: b.get("metadata[shop_order_id]"),
          shop_account_user_id: b.get("metadata[shop_account_user_id]"),
        },
        url: "https://checkout.stripe.com/c/pay/cs_test_shop",
      };
      objects.set(session.id, session);
      return Response.json(session);
    },
  });
  const product = (id = "p", stock = 5, price = 2500, status = "published") =>
    f.raw
      .prepare(
        "INSERT INTO shop_products(id,slug,title,price_minor,stock,status) VALUES(?,?,?,?,?,?)",
      )
      .run(id, id, "Title", price, stock, status);
  return { ...f, shop, stripe, objects, calls, configuration, product };
}
test("shop catalogue has no fabricated seed and never exposes drafts or image keys", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.shop.shopCatalogue()).products.length, 0);
  f.product();
  f.product("private", 2, 1500, "draft");
  f.raw.exec("UPDATE shop_products SET image_key='shop/private/key' WHERE id='p'");
  const { products } = await f.shop.shopCatalogue();
  assert.equal(products.length, 1);
  assert.equal(products[0].image, "/api/shop/images/p");
  assert.equal("image_key" in products[0], false);
  await assert.rejects(
    () => f.shop.shopProduct("private"),
    (e) => e.status === 404,
  );
});
test("cart quantities, stock, account isolation and removal use real D1", async (t) => {
  const f = await fixture(t);
  f.product();
  await f.shop.saveShopCart("a", { productId: "p", quantity: 2 });
  assert.equal((await f.shop.shopCart("a")).items[0].quantity, 2);
  assert.equal((await f.shop.shopCart("b")).items.length, 0);
  await assert.rejects(
    () => f.shop.saveShopCart("a", { productId: "p", quantity: 6 }),
    (e) => e.status === 409,
  );
  await assert.rejects(() => f.shop.saveShopCart("a", { productId: "p", quantity: 1.5 }));
  await f.shop.saveShopCart("b", { productId: "p", quantity: 0 });
  assert.equal((await f.shop.shopCart("a")).items.length, 1);
  await f.shop.saveShopCart("a", { productId: "p", quantity: 0 });
  assert.equal((await f.shop.shopCart("a")).items.length, 0);
});
test("checkout snapshots server prices, reserves once and scopes idempotency to account", async (t) => {
  const f = await fixture(t);
  f.product();
  await f.shop.saveShopCart("a", { productId: "p", quantity: 2 });
  f.raw.exec("UPDATE shop_products SET price_minor=3000 WHERE id='p'");
  const order = await f.shop.prepareShopOrder("a", "checkout-key");
  assert.equal(order.amount_minor, 6000);
  assert.equal(f.raw.prepare("SELECT stock FROM shop_products").get().stock, 3);
  assert.equal((await f.shop.prepareShopOrder("a", "checkout-key")).id, order.id);
  assert.equal(f.raw.prepare("SELECT stock FROM shop_products").get().stock, 3);
  assert.equal((await f.shop.shopCart("a")).items.length, 0);
  await assert.rejects(
    () => f.shop.shopOrder("b", order.id),
    (e) => e.status === 404,
  );
  assert.equal((await f.shop.shopOrders("b")).orders.length, 0);
  await assert.rejects(
    () => f.shop.prepareShopOrder("b", "checkout-key"),
    (e) => e.status === 409,
  );
});
test("stock race rolls back the losing checkout without consuming the other cart", async (t) => {
  const f = await fixture(t);
  f.product("p", 1);
  await f.shop.saveShopCart("a", { productId: "p", quantity: 1 });
  await f.shop.saveShopCart("b", { productId: "p", quantity: 1 });
  await f.shop.prepareShopOrder("a", "checkout-first");
  await assert.rejects(
    () => f.shop.prepareShopOrder("b", "checkout-second"),
    (e) => e.status === 409,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_orders").get().n, 1);
  assert.equal((await f.shop.shopCart("b")).items.length, 1);
  assert.equal(f.raw.prepare("SELECT stock FROM shop_products").get().stock, 0);
});
test("Stripe checkout uses immutable D1 lines and only canonical return addresses", async (t) => {
  const f = await fixture(t);
  f.product();
  await f.shop.saveShopCart("a", { productId: "p", quantity: 2 });
  const result = await f.stripe.startShopCheckout("a", "a@fixture.test", "checkout-key");
  const b = f.calls[0].body;
  assert.equal(b.get("line_items[0][price_data][unit_amount]"), "2500");
  assert.equal(b.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(b.get("line_items[0][quantity]"), "2");
  assert.equal(b.get("success_url"), `https://tngo.tv/shop/orders/${result.orderId}`);
  assert.equal(b.get("cancel_url"), "https://tngo.tv/shop/cart");
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "open");
  f.configuration.checkoutConfigured = false;
  await assert.rejects(
    () => f.stripe.startShopCheckout("a", "a@fixture.test", "checkout-next"),
    (e) => e.status === 503,
  );
});
test("multi-item checkout and retries keep snapshot prices, USD and server-owned destinations", async (t) => {
  const f = await fixture(t);
  f.product("a", 5, 1750);
  f.product("b", 5, 3200);
  await f.shop.saveShopCart("buyer", { productId: "b", quantity: 1 });
  await f.shop.saveShopCart("buyer", { productId: "a", quantity: 2 });
  const key = "checkout-multi";
  const order = await f.shop.prepareShopOrder("buyer", key);
  f.raw.exec("UPDATE shop_products SET price_minor=9900");
  const checkout = () => f.stripe.startShopCheckout("buyer", "buyer@fixture.test", key);
  const first = await checkout();
  const returnUrl = `https://tngo.tv/shop/orders/${order.id}`;
  const body = f.calls[0].body;
  for (const [index, price, quantity] of [
    [0, "1750", "2"],
    [1, "3200", "1"],
  ]) {
    assert.equal(body.get(`line_items[${index}][price_data][unit_amount]`), price);
    assert.equal(body.get(`line_items[${index}][price_data][currency]`), "usd");
    assert.equal(body.get(`line_items[${index}][quantity]`), quantity);
  }
  assert.equal(order.amount_minor, 6700);
  assert.equal(body.get("success_url"), returnUrl);
  assert.equal(body.get("cancel_url"), "https://tngo.tv/shop/cart");
  assert.deepEqual(first, {
    orderId: order.id,
    url: "https://checkout.stripe.com/c/pay/cs_test_shop",
  });
  assert.deepEqual(await checkout(), first);
  const session = f.objects.get("cs_test_shop");
  session.url = "https://other.invalid/pay";
  await assert.rejects(checkout, (error) => error.status === 409);
  session.status = "complete";
  assert.deepEqual(await checkout(), { orderId: order.id, url: returnUrl });
  f.objects.delete(session.id);
  f.raw.prepare("UPDATE shop_orders SET status='paid' WHERE id=?").run(order.id);
  assert.deepEqual(await checkout(), { orderId: order.id, url: returnUrl });
  assert.equal(f.calls.length, 1);
});

test("checkout retry requires the exact session recorded on the order", async (t) => {
  const f = await fixture(t);
  f.product();
  await f.shop.saveShopCart("buyer", { productId: "p", quantity: 1 });
  const checkout = () =>
    f.stripe.startShopCheckout("buyer", "buyer@fixture.test", "checkout-retry");
  const first = await checkout();
  const storedId = "cs_test_shop";
  const original = f.objects.get(storedId);
  f.objects.set(storedId, {
    ...original,
    id: "cs_test_other",
    url: "https://checkout.stripe.com/c/pay/cs_test_other",
  });
  await assert.rejects(
    checkout,
    (error) => error.code === "SHOP_PAYMENT_INVALID" && error.status === 409,
  );
  const stored = f.raw
    .prepare("SELECT stripe_session_id,status FROM shop_orders WHERE id=?")
    .get(first.orderId);
  assert.equal(stored.stripe_session_id, storedId);
  assert.equal(stored.status, "open");
  f.objects.set(storedId, original);
  assert.deepEqual(await checkout(), first);
  assert.equal(f.calls.length, 1);
});

async function payment(f) {
  f.product();
  await f.shop.saveShopCart("a", { productId: "p", quantity: 1 });
  const order = await f.shop.prepareShopOrder("a", "checkout-key");
  const meta = { shop_order_id: order.id, shop_account_user_id: "a" };
  const charge = {
    id: "ch_shop",
    object: "charge",
    livemode: false,
    payment_intent: "pi_shop",
    amount: 2500,
    currency: "usd",
    paid: true,
    captured: true,
    amount_captured: 2500,
    amount_refunded: 0,
    disputed: false,
  };
  const intent = {
    id: "pi_shop",
    object: "payment_intent",
    livemode: false,
    status: "succeeded",
    amount: 2500,
    amount_received: 2500,
    currency: "usd",
    metadata: meta,
    latest_charge: charge,
  };
  const session = {
    id: "cs_test_shop",
    object: "checkout.session",
    livemode: false,
    status: "complete",
    payment_status: "paid",
    client_reference_id: order.id,
    amount_total: 2500,
    currency: "usd",
    payment_intent: "pi_shop",
    metadata: meta,
  };
  f.objects.set(charge.id, charge);
  f.objects.set(intent.id, intent);
  f.objects.set(session.id, session);
  const event = {
    id: "evt_shop",
    type: "checkout.session.completed",
    livemode: false,
    created: 1,
    dataObject: session,
  };
  return { order, meta, charge, intent, session, event };
}
test("verified payment events bind exact amount/account/provider identity and replay safely", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  const hash = "a".repeat(64);
  f.objects.get("cs_test_shop").amount_total = 1;
  await assert.rejects(
    () => f.stripe.fulfilShopPaymentEvent(p.event, hash),
    (e) => e.status === 409,
  );
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "creating");
  f.objects.get("cs_test_shop").amount_total = 2500;
  await f.stripe.fulfilShopPaymentEvent(p.event, hash);
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "paid");
  assert.equal((await f.stripe.fulfilShopPaymentEvent(p.event, hash)).replayed, true);
  await assert.rejects(
    () => f.stripe.fulfilShopPaymentEvent(p.event, "b".repeat(64)),
    (e) => e.status === 409,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_webhook_events").get().n, 1);
});
test("refund and dispute events revoke payment and a delayed completed event cannot restore it", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  await f.stripe.fulfilShopPaymentEvent(p.event, "a".repeat(64));
  p.charge.amount_refunded = 1000;
  f.objects.set("ch_shop", p.charge);
  const refund = {
    id: "re_shop",
    object: "refund",
    charge: "ch_shop",
    payment_intent: "pi_shop",
    amount: 1000,
    currency: "usd",
    status: "succeeded",
    metadata: {},
  };
  f.objects.set(refund.id, refund);
  await f.stripe.fulfilShopPaymentEvent(
    { ...p.event, id: "evt_refund", type: "refund.updated", dataObject: refund },
    "b".repeat(64),
  );
  let row = f.raw.prepare("SELECT * FROM shop_orders").get();
  assert.equal(row.status, "partially_refunded");
  assert.equal(row.refunded_minor, 1000);
  assert.equal(f.raw.prepare("SELECT amount_minor FROM shop_credits").get().amount_minor, 1000);
  await f.stripe.fulfilShopPaymentEvent({ ...p.event, id: "evt_delayed" }, "c".repeat(64));
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "partially_refunded");
  p.charge.disputed = true;
  f.objects.set("ch_shop", p.charge);
  await f.stripe.fulfilShopPaymentEvent(
    {
      ...p.event,
      id: "evt_dispute",
      type: "charge.dispute.created",
      dataObject: { id: "dp_shop", charge: "ch_shop", status: "needs_response" },
    },
    "d".repeat(64),
  );
  await f.stripe.fulfilShopPaymentEvent({ ...p.event, id: "evt_later" }, "e".repeat(64));
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "disputed");
});
test("signed session expiry releases inventory once and refuses later payment resurrection", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  const session = f.objects.get("cs_test_shop");
  session.status = "expired";
  session.payment_status = "unpaid";
  session.payment_intent = null;
  await f.stripe.fulfilShopPaymentEvent(
    { ...p.event, type: "checkout.session.expired" },
    "a".repeat(64),
  );
  assert.equal(f.raw.prepare("SELECT stock FROM shop_products").get().stock, 5);
  await f.stripe.fulfilShopPaymentEvent(
    { ...p.event, id: "evt_second", type: "checkout.session.expired" },
    "b".repeat(64),
  );
  assert.equal(f.raw.prepare("SELECT stock FROM shop_products").get().stock, 5);
  session.status = "complete";
  session.payment_status = "paid";
  session.payment_intent = "pi_shop";
  await assert.rejects(
    () => f.stripe.fulfilShopPaymentEvent({ ...p.event, id: "evt_late" }, "c".repeat(64)),
    (e) => e.code === "SHOP_PAYMENT_REQUIRES_REVIEW",
  );
});
test("product updates require exact versions and integer prices; request limits are bounded", async (t) => {
  const f = await fixture(t);
  f.product();
  await assert.rejects(
    () =>
      f.shop.saveShopProduct({
        id: "p",
        version: 2,
        slug: "p",
        title: "Title",
        priceMinor: 2500,
        stock: 2,
        status: "published",
      }),
    (e) => e.status === 409,
  );
  await assert.rejects(() =>
    f.shop.saveShopProduct({
      slug: "cart",
      title: "Title",
      priceMinor: 2500,
      stock: 2,
      status: "published",
    }),
  );
  await f.shop.saveShopProduct({
    id: "p",
    version: 1,
    slug: "p",
    title: "Title",
    priceMinor: 3000,
    stock: 4,
    status: "draft",
  });
  assert.equal((await f.shop.shopCatalogue()).products.length, 0);
  for (let i = 0; i < 30; i++) await f.shop.shopWriteLimit("a");
  await assert.rejects(
    () => f.shop.shopWriteLimit("a"),
    (e) => e.status === 429,
  );
  await f.shop.shopWriteLimit("b");
});

test("partially captured or under-received funds cannot mark a shop order paid", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  p.intent.amount_received = 1000;
  await assert.rejects(
    () => f.stripe.fulfilShopPaymentEvent(p.event, "a".repeat(64)),
    (e) => e.status === 409,
  );
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "creating");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_webhook_events").get().n, 0);
});

test("orders paginate by date with stable ties and never cross accounts", async (t) => {
  const f = await fixture(t);
  const insert = f.raw.prepare(
    "INSERT INTO shop_orders(id,account_user_id,checkout_key,amount_minor,created_at) VALUES(?,?,?,?,?)",
  );
  for (let i = 0; i < 55; i++)
    insert.run(
      `order_${String(i).padStart(3, "0")}`,
      "a",
      `key_${i}`,
      100,
      i < 5 ? "2026-10-27 12:00:00" : "2026-10-26 12:00:00",
    );
  insert.run("private_order", "b", "private_key", 100, "2026-10-28 12:00:00");
  const first = await f.shop.shopOrders("a");
  assert.equal(first.orders.length, 50);
  assert.equal(first.orders[0].id, "order_004");
  assert.ok(first.next);
  const second = await f.shop.shopOrders("a", first.next);
  assert.equal(second.orders.length, 5);
  assert.equal(second.next, null);
  const ids = [...first.orders, ...second.orders].map((row) => row.id);
  assert.equal(new Set(ids).size, 55);
  assert.ok(!ids.includes("private_order"));
  await assert.rejects(
    () => f.shop.shopOrders("a", "invalid"),
    (e) => e.status === 400,
  );
  assert.equal((await f.shop.shopOrders("b", first.next)).orders.length, 0);
});

test("completion reconciles earlier refunds and stores delivery privately for merchandise fulfilment", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  p.charge.amount_refunded = 2500;
  f.objects.set("re_earlier", {
    id: "re_earlier",
    object: "refund",
    charge: "ch_shop",
    payment_intent: "pi_shop",
    amount: 2500,
    currency: "usd",
    status: "succeeded",
    metadata: {},
  });
  p.session.collected_information = {
    shipping_details: { name: "Title", address: { line1: "Label", country: "ZA" } },
  };
  p.session.customer_details = { email: "owner@fixture.test", phone: "+27000000000" };
  await f.stripe.fulfilShopPaymentEvent(p.event, "f".repeat(64));
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "refunded");
  assert.equal(f.raw.prepare("SELECT amount_minor FROM shop_credits").get().amount_minor, 2500);
  assert.equal(
    JSON.parse(f.raw.prepare("SELECT shipping_json FROM shop_orders").get().shipping_json).address
      .country,
    "ZA",
  );
  assert.equal("shipping_json" in (await f.shop.shopOrder("a", p.order.id)).order, false);
});

test("merchandise pagination keeps older records reachable with stable cursors", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 105; i++) f.product(`private_${String(i).padStart(3, "0")}`, 1, 100, "draft");
  const first = await f.shop.shopStudio(f.db);
  assert.equal(first.products.length, 100);
  assert.ok(first.next.products);
  assert.equal("credits" in first, false);
  const second = await f.shop.shopStudio(f.db, "products", first.next.products);
  assert.equal(second.products.length, 5);
  assert.equal(second.next.products, null);
  assert.equal(new Set([...first.products, ...second.products].map((row) => row.id)).size, 105);
  assert.equal((await f.shop.shopCatalogue()).products.length, 0);
  await assert.rejects(
    () => f.shop.shopStudio(f.db, "unknown"),
    (e) => e.status === 400,
  );
});

test("signed pending and failed refunds update the request without creating credits", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  await f.stripe.fulfilShopPaymentEvent(p.event, "a".repeat(64));
  f.raw
    .prepare(
      "INSERT INTO shop_refund_requests(id,order_id,amount_minor,requested_by) VALUES(?,?,?,?)",
    )
    .run("refund-request", p.order.id, 500, "owner");
  const refund = {
    id: "re_pending",
    object: "refund",
    charge: "ch_shop",
    payment_intent: "pi_shop",
    amount: 500,
    currency: "usd",
    status: "pending",
    metadata: { shop_refund_request_id: "refund-request" },
  };
  f.objects.set(refund.id, refund);
  await f.stripe.fulfilShopPaymentEvent(
    { ...p.event, id: "evt_pending", type: "refund.created", dataObject: refund },
    "b".repeat(64),
  );
  assert.equal(f.raw.prepare("SELECT status FROM shop_refund_requests").get().status, "pending");
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "paid");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_credits").get().n, 0);
  refund.status = "failed";
  await f.stripe.fulfilShopPaymentEvent(
    { ...p.event, id: "evt_failed", type: "refund.failed", dataObject: refund },
    "c".repeat(64),
  );
  assert.equal(f.raw.prepare("SELECT status FROM shop_refund_requests").get().status, "failed");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_credits").get().n, 0);
});

test("owner refund initiation is idempotent and cannot alter paid state or create a credit", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  await f.stripe.fulfilShopPaymentEvent(p.event, "a".repeat(64));
  await f.stripe.requestShopRefund(p.order.id, 1000, "refund-request", "owner");
  await f.stripe.requestShopRefund(p.order.id, 1000, "refund-request", "owner");
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].key, f.calls[1].key);
  assert.equal(f.calls[0].body.get("amount"), "1000");
  assert.equal(f.calls[0].body.get("payment_intent"), "pi_shop");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_refund_requests").get().n, 1);
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "paid");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_credits").get().n, 0);
  await assert.rejects(
    () => f.stripe.requestShopRefund(p.order.id, 500, "refund-request", "owner"),
    (e) => e.code === "SHOP_REFUND_CONFLICT",
  );
  await assert.rejects(
    () => f.stripe.requestShopRefund(p.order.id, 2501, "other-refund-key", "owner"),
    (e) => e.status === 400,
  );
});

test("reserved checkout recovery is durable, account-scoped and closes after signed payment", async (t) => {
  const f = await fixture(t);
  const p = await payment(f);
  const cart = await f.shop.shopCart("a");
  assert.equal(cart.items.length, 0);
  assert.equal(cart.pendingOrderId, p.order.id);
  assert.equal((await f.shop.shopCart("b")).pendingOrderId, null);
  assert.equal((await f.shop.shopOrder("a", p.order.id)).order.checkout_key, "checkout-key");
  await assert.rejects(
    () => f.shop.shopOrder("b", p.order.id),
    (e) => e.status === 404,
  );
  await f.stripe.fulfilShopPaymentEvent(p.event, "a".repeat(64));
  assert.equal((await f.shop.shopCart("a")).pendingOrderId, null);
  assert.equal((await f.shop.shopOrder("a", p.order.id)).order.checkout_key, undefined);
  assert.equal(f.raw.prepare("SELECT stock FROM shop_products").get().stock, 4);
});
