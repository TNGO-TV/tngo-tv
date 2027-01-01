import { loadSplitRoute } from "./support/split-route-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
const account = "trigger:user_Customer",
  instructor = "trigger:user_Instructor";
async function setup(t) {
  const f = await d1Fixture(t);
  const calls = [];
  let refunded = 0;
  const CommerceError = class extends Error {
    constructor(code, status = 400) {
      super(code);
      this.code = code;
      this.status = status;
    }
  };
  const policy = await loadD1Module("lib/domain/commerce-policy.ts");
  const billingStripe = async (path, params, key) => {
    calls.push({ path, params, key });
    if (path === "/v1/checkout/sessions")
      return {
        id: "cs_test_Billing",
        livemode: false,
        url: "https://checkout.stripe.com/c/pay/cs_test_Billing",
      };
    if (path === "/v1/refunds") return { id: "re_Billing", livemode: false };
    return { id: "other", livemode: false };
  };
  const retrieveStripeTestObject = async (path) =>
    path.startsWith("/v1/payment_intents/")
      ? {
          id: "pi_Billing",
          livemode: false,
          amount_received: 12500,
          currency: "usd",
          status: "succeeded",
          latest_charge: "ch_Billing",
        }
      : {
          id: "ch_Billing",
          livemode: false,
          payment_intent: "pi_Billing",
          amount: 12500,
          currency: "usd",
          amount_refunded: refunded,
          disputed: false,
        };
  const core = await loadD1Module("lib/server/native-billing.ts", {
    ...policy,
    CommerceError,
    billingStripe,
    stripePaymentUrl: (v) => v,
    retrieveStripeTestObject,
  });
  await core.addAvailability(f.db, instructor, {
    title: "Session",
    starts: "2099-01-01T10:00:00Z",
    ends: "2099-01-01T11:00:00Z",
    amountMinor: 12500,
  });
  const slot = f.raw.prepare("SELECT id FROM billing_availability").get().id;
  return { ...f, core, calls, slot, setRefund: (v) => (refunded = v) };
}
const event = (order, extra = {}) => ({
  id: "evt_Billing",
  type: "checkout.session.completed",
  livemode: false,
  dataObject: {
    id: "cs_test_Billing",
    livemode: false,
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    payment_intent: "pi_Billing",
    client_reference_id: order,
    metadata: { billing_order_id: order, billing_account: account },
    amount_total: 12500,
    currency: "usd",
    ...extra,
  },
});
test("real migrations enforce slots, money, overlap and concurrent reservations", async (t) => {
  const f = await setup(t);
  await assert.rejects(() =>
    f.core.addAvailability(f.db, instructor, {
      title: "Session",
      starts: "2099-01-01T10:30:00Z",
      ends: "2099-01-01T11:30:00Z",
      amountMinor: 100,
    }),
  );
  const result = await Promise.allSettled([
    f.core.reserveBooking(f.db, account, f.slot),
    f.core.reserveBooking(f.db, "trigger:user_Other", f.slot),
  ]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await f.core.listAvailability(f.db)).length, 0);
  assert.throws(() => f.raw.prepare("UPDATE billing_orders SET amount_minor=-1").run());
  assert.throws(() => f.raw.prepare("UPDATE billing_orders SET mode='live'").run());
});
test("server sets amount, currency and return URLs; foreign accounts cannot pay or cancel", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await assert.rejects(
    () => f.core.startBillingPayment(f.db, order, "trigger:user_Other", "other@example.invalid"),
    /ORDER_NOT_FOUND/,
  );
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  const call = f.calls[0];
  assert.equal(call.params["line_items[0][price_data][unit_amount]"], "12500");
  assert.equal(call.params["line_items[0][price_data][currency]"], "usd");
  assert.equal(call.params.success_url, "https://tngo.tv/account/bookings");
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "open");
  await assert.rejects(
    () => f.core.cancelBillingOrder(f.db, order, "trigger:user_Other"),
    /ORDER_NOT_FOUND/,
  );
});
test("only matching verified payment events mark paid; replay is idempotent and hash conflicts fail", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  await assert.rejects(
    () => f.core.applyBillingEvent(f.db, event(order, { amount_total: 1 }), "a".repeat(64)),
    /PAYMENT_MISMATCH/,
  );
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "open");
  await f.core.applyBillingEvent(f.db, event(order), "b".repeat(64));
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "paid");
  assert.equal(
    f.raw.prepare("SELECT amount_minor FROM billing_settlements").get().amount_minor,
    10250,
  );
  assert.equal((await f.core.applyBillingEvent(f.db, event(order), "b".repeat(64))).replayed, true);
  await assert.rejects(
    () => f.core.applyBillingEvent(f.db, event(order), "c".repeat(64)),
    /EVENT_CONFLICT/,
  );
});
test("refund request awaits webhook, revokes settlement, and late success cannot restore payment", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  await f.core.applyBillingEvent(f.db, event(order), "a".repeat(64));
  await f.core.cancelBillingOrder(f.db, order, account);
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "refunding");
  await f.core.applyBillingEvent(
    f.db,
    {
      id: "evt_Refund",
      type: "charge.refunded",
      livemode: false,
      dataObject: {
        id: "ch_Billing",
        livemode: false,
        payment_intent: "pi_Billing",
        amount_refunded: 12500,
        refunded: true,
        currency: "usd",
      },
    },
    "b".repeat(64),
  );
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "refunded");
  assert.equal(f.raw.prepare("SELECT status FROM billing_settlements").get().status, "held");
  await f.core.applyBillingEvent(f.db, { ...event(order), id: "evt_Late" }, "c".repeat(64));
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "refunded");
});
test("current Stripe refund proof prevents a delayed success from granting payment", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  f.setRefund(12500);
  await f.core.applyBillingEvent(f.db, event(order), "a".repeat(64));
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "refunded");
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM billing_settlements").get().n, 0);
});
test("advertising uses owner-recorded amount and a scoped invoice record", async (t) => {
  const f = await setup(t);
  const invoice = await f.core.createAdvertisingInvoice(f.db, {
    account,
    title: "Advertising",
    amountMinor: 15000,
  });
  const orders = await f.core.billingOrders(f.db, account);
  assert.equal(orders.find((o) => o.id === invoice.id).amount_minor, 15000);
  assert.equal((await f.core.billingOrders(f.db, "trigger:user_Other")).length, 0);
  await assert.rejects(
    () =>
      f.core.createAdvertisingInvoice(f.db, { account, title: "Advertising", amountMinor: 1.5 }),
    /INVALID_PRICE/,
  );
  assert.throws(
    () => f.raw.prepare("UPDATE billing_orders SET amount_minor=1 WHERE id=?").run(invoice.id),
    /Immutable order terms/,
  );
});
test("refund and dispute events cannot target an unrelated payment", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  await f.core.applyBillingEvent(f.db, event(order), "a".repeat(64));
  const wrong = {
    ...event(order),
    id: "evt_Other",
    type: "charge.refunded",
    dataObject: {
      ...event(order).dataObject,
      payment_intent: "pi_Other",
      amount_refunded: 12500,
      refunded: true,
    },
  };
  await assert.rejects(
    () => f.core.applyBillingEvent(f.db, wrong, "b".repeat(64)),
    /PAYMENT_MISMATCH/,
  );
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "paid");
  const live = event(order, { livemode: true });
  await assert.rejects(
    () => f.core.applyBillingEvent(f.db, live, "c".repeat(64)),
    /LIVE_PAYMENT_FORBIDDEN/,
  );
});
test("signed-out routes and non-owner writes deny before account data access", async (t) => {
  const f = await setup(t);
  let user = null,
    denied = 0;
  const documents = await loadD1Module("lib/server/billing-documents.ts");
  const deps = {
    ...f.core,
    ...documents,
    getD1: () => ({ ...f.db, withSession: () => f.db }),
    getCustomerContext: () => ({ user }),
    requireSameOrigin: () => null,
    requireStudioOwner: async () => ({ response: new Response(null, { status: 403 }) }),
    requireAcademyStudio: async () => ({ response: new Response(null, { status: 403 }) }),
    CommerceError: class extends Error {},
    connectBillingAccount: () => {
      denied++;
    },
    listBillingSettlements: async () => [],
    payBillingSettlement: () => {
      denied++;
    },
  };
  const route = await loadSplitRoute(
    "app/api/billing/[scope]/route.ts",
    "lib/server/billing",
    deps,
  );
  for (const scope of [
    "bookings",
    "instructor",
    "advertising",
    "advertising-studio",
    "invoices",
    "settlements",
    "enquiries",
  ])
    assert.equal(
      (
        await route.GET(new Request("https://tngo.tv/api/billing/" + scope), {
          params: Promise.resolve({ scope }),
        })
      ).status,
      401,
    );
  user = { accountUserId: account, email: "customer@example.invalid" };
  assert.equal(
    (
      await route.POST(
        new Request("https://tngo.tv/api/billing/advertising-studio", {
          method: "POST",
          body: JSON.stringify({ action: "create", account, amountMinor: 1, title: "Advertising" }),
        }),
        { params: Promise.resolve({ scope: "advertising-studio" }) },
      )
    ).status,
    403,
  );
  assert.equal(denied, 0);
  const invoice = await f.core.createAdvertisingInvoice(f.db, {
    account: "trigger:user_Other",
    title: "Advertising",
    amountMinor: 100,
  });
  assert.equal(
    (
      await route.GET(new Request("https://tngo.tv/api/billing/invoices?document=" + invoice.id), {
        params: Promise.resolve({ scope: "invoices" }),
      })
    ).status,
    404,
  );
});
test("CSV formula prefixes and invoice text cannot become executable document syntax", async () => {
  const d = await loadD1Module("lib/server/billing-documents.ts");
  assert.match(
    d.billingCsv([{ title: " =1+1", message: '"quoted"\nline' }], ["title", "message"]),
    /"'=1\+1"/,
  );
  const bytes = d.billingInvoicePdf({
    id: "invoice",
    title: "A (title) \\ end",
    amount_minor: 15000,
    currency: "USD",
    status: "open",
    created_at: "2026-10-27",
  });
  assert.match(new TextDecoder().decode(bytes), /^%PDF-1.4/);
  assert.match(new TextDecoder().decode(bytes), /USD 150.00/);
});
test("checkout expiry retains Stripe minimum headroom after reservation latency", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  const remaining = Number(f.calls[0].params.expires_at) - Math.floor(Date.now() / 1000);
  assert.ok(
    remaining >= 1800 && remaining <= 86400,
    "expiry must remain inside the provider creation window",
  );
});
test("cancelling a creation frees availability and expires a racing provider response instead of returning its URL", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  const policy = await loadD1Module("lib/domain/commerce-policy.ts");
  const calls = [];
  let service;
  const billingStripe = async (path) => {
    calls.push(path);
    if (path === "/v1/checkout/sessions") {
      await service.cancelBillingOrder(f.db, order, account);
      return {
        id: "cs_test_Race",
        livemode: false,
        url: "https://checkout.stripe.com/c/pay/cs_test_Race",
      };
    }
    return { id: "cs_test_Race", livemode: false };
  };
  service = await loadD1Module("lib/server/native-billing.ts", {
    ...policy,
    billingStripe,
    stripePaymentUrl: (v) => v,
  });
  await assert.rejects(
    () => service.startBillingPayment(f.db, order, account, "customer@example.invalid"),
    /ORDER_NOT_PAYABLE/,
  );
  assert.equal(f.raw.prepare("SELECT status FROM billing_orders").get().status, "cancelled");
  assert.ok(calls.includes("/v1/checkout/sessions/cs_test_Race/expire"));
  assert.equal((await service.listAvailability(f.db)).length, 1);
});
test("booking cancellation cannot refund a sponsor invoice and sponsor refunds require owner authority", async (t) => {
  const f = await setup(t);
  const policy = await loadD1Module("lib/domain/commerce-policy.ts");
  let calls = 0;
  const service = await loadD1Module("lib/server/native-billing.ts", {
    ...policy,
    billingStripe: async () => {
      calls++;
      return { id: "re_Invoice", livemode: false };
    },
  });
  const reader = await loadD1Module("lib/server/billing-input.ts", policy);
  const invoice = await service.createAdvertisingInvoice(f.db, {
    account,
    title: "Advertising",
    amountMinor: 10000,
  });
  f.raw
    .prepare(
      "UPDATE billing_orders SET status='paid',stripe_payment_intent_id='pi_Advertising' WHERE id=?",
    )
    .run(invoice.id);
  const route = await loadSplitRoute("app/api/billing/[scope]/route.ts", "lib/server/billing", {
    ...policy,
    ...service,
    ...reader,
    getD1: () => ({ ...f.db, withSession: () => f.db }),
    getCustomerContext: () => ({
      user: { accountUserId: account, email: "customer@example.invalid" },
    }),
    requireSameOrigin: () => null,
  });
  for (const [scope, status] of [
    ["bookings", 404],
    ["advertising", 400],
  ]) {
    const r = await route.POST(
      new Request("https://tngo.tv/api/billing/" + scope, {
        method: "POST",
        body: JSON.stringify({ action: "cancel", id: invoice.id }),
      }),
      { params: Promise.resolve({ scope }) },
    );
    assert.equal(r.status, status);
  }
  assert.equal(calls, 0);
  assert.equal(
    f.raw.prepare("SELECT status FROM billing_orders WHERE id=?").get(invoice.id).status,
    "paid",
  );
});
test("terminal provider failure releases unpaid reservations and invoice voids close unpaid records", async (t) => {
  const f = await setup(t);
  const order = await f.core.reserveBooking(f.db, account, f.slot);
  await f.core.startBillingPayment(f.db, order, account, "customer@example.invalid");
  await f.core.applyBillingEvent(
    f.db,
    {
      ...event(order, { payment_status: "unpaid" }),
      id: "evt_Failed",
      type: "checkout.session.async_payment_failed",
    },
    "a".repeat(64),
  );
  assert.equal(
    f.raw.prepare("SELECT status FROM billing_orders WHERE id=?").get(order).status,
    "failed",
  );
  assert.equal((await f.core.listAvailability(f.db)).length, 1);
  const invoice = await f.core.createAdvertisingInvoice(f.db, {
    account,
    title: "Advertising",
    amountMinor: 10000,
  });
  f.raw
    .prepare("UPDATE billing_orders SET status='open',stripe_invoice_id='in_Invoice' WHERE id=?")
    .run(invoice.id);
  await f.core.applyBillingEvent(
    f.db,
    {
      id: "evt_Void",
      type: "invoice.voided",
      livemode: false,
      dataObject: {
        id: "in_Invoice",
        livemode: false,
        status: "void",
        metadata: { billing_order_id: invoice.id, billing_account: account },
      },
    },
    "b".repeat(64),
  );
  assert.equal(
    f.raw.prepare("SELECT status FROM billing_orders WHERE id=?").get(invoice.id).status,
    "cancelled",
  );
});
test("new account and booking routes survive sign-in returns without permitting external redirects", async () => {
  const auth = await loadD1Module("lib/auth/billing-return.ts");
  for (const path of [
    "/account/bookings",
    "/account/advertising",
    "/account/invoices",
    "/instructors/book",
  ]) {
    assert.equal(auth.safeAccountReturnTo(path), path);
    assert.equal(auth.safeAccountReturnTo(path + "?page=2"), path + "?page=2");
  }
  for (const value of [
    "https://foreign.invalid/account/invoices",
    "//foreign.invalid/instructors/book",
    "/\\foreign.invalid/account/bookings",
  ])
    assert.equal(auth.safeAccountReturnTo(value), "/account");
});

test("billing login bridge survives the existing account return policy", async () => {
  const legacy = await loadD1Module("lib/auth/customer.ts", { PAYWALL_ENFORCED: false });
  const billing = await loadD1Module("lib/auth/billing-return.ts", {
    accountReturnTo: legacy.safeAccountReturnTo,
  });
  for (const path of [
    "/account/bookings",
    "/account/advertising",
    "/account/invoices",
    "/instructors/book",
  ]) {
    const bridge = billing.billingSignInDestination(path);
    assert.equal(legacy.safeAccountReturnTo(bridge), bridge);
    assert.equal(
      billing.billingAccountDestination(new URL(bridge, "https://tngo.tv").search),
      path,
    );
  }
  assert.equal(
    billing.billingAccountDestination(
      "?billing_return_to=https://foreign.invalid/account/bookings",
    ),
    null,
  );
});
