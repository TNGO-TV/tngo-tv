import { loadSplitRoute } from "./support/split-route-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
async function setup(t) {
  const f = await d1Fixture(t);
  f.raw.exec(
    "INSERT INTO billing_availability(id,instructor_account_user_id,title,starts_at,ends_at,amount_minor) VALUES('slot','trigger:user_Creator','Session','2099-01-01T10:00:00Z','2099-01-01T11:00:00Z',10000)",
  );
  f.raw.exec(
    "INSERT INTO billing_orders(id,kind,account_user_id,beneficiary_account_user_id,slot_id,title,amount_minor,status,stripe_payment_intent_id) VALUES('order','booking','trigger:user_Customer','trigger:user_Creator','slot','Session',10000,'paid','pi_Payout')",
  );
  f.raw.exec(
    "INSERT INTO billing_settlements(id,order_id,account_user_id,amount_minor) VALUES('settlement','order','trigger:user_Creator',8200)",
  );
  f.raw.exec(
    "INSERT INTO billing_connect_accounts(account_user_id,stripe_account_id) VALUES('trigger:user_Creator','acct_Creator')",
  );
  const calls = [];
  let race = false;
  const CommerceError = class extends Error {
    constructor(code, status = 400) {
      super(code);
      this.status = status;
    }
  };
  const retrieveStripeTestObject = async (path) =>
    path.startsWith("/v1/accounts/")
      ? { id: "acct_Creator", payouts_enabled: true, charges_enabled: true }
      : path.startsWith("/v1/payment_intents/")
        ? { livemode: false, latest_charge: "ch_Payout" }
        : { livemode: false, refunded: false, disputed: false, amount_refunded: 0 };
  const billingStripe = async (path, params, key) => {
    calls.push({ path, params, key });
    if (path === "/v1/transfers") {
      if (race)
        f.raw.exec(
          "UPDATE billing_orders SET status='refunded';UPDATE billing_settlements SET status='held'",
        );
      return { id: "tr_Payout", livemode: false };
    }
    return { id: "trr_Payout", livemode: false };
  };
  const core = await loadD1Module("lib/server/billing-settlements.ts", {
    CommerceError,
    billingStripe,
    stripePaymentUrl: (x) => x,
    billingAccount: (x) => x,
    retrieveStripeTestObject,
  });
  return { ...f, core, calls, setRace: () => (race = true) };
}
test("Connect transfer uses recorded share and is replay-safe", async (t) => {
  const f = await setup(t);
  await f.core.payBillingSettlement(f.db, "settlement");
  assert.equal(f.calls[0].params.amount, "8200");
  assert.equal(f.calls[0].params.destination, "acct_Creator");
  assert.equal(f.calls[0].params.source_transaction, "ch_Payout");
  assert.equal(f.calls[0].key, "settlement");
  assert.equal(f.raw.prepare("SELECT status FROM billing_settlements").get().status, "transferred");
  await f.core.payBillingSettlement(f.db, "settlement");
  assert.equal(f.calls.length, 1);
});
test("refund before payout denies Stripe transfer; refund racing provider success reverses it", async (t) => {
  const f = await setup(t);
  f.raw.exec(
    "UPDATE billing_orders SET status='refunded';UPDATE billing_settlements SET status='held'",
  );
  await assert.rejects(() => f.core.payBillingSettlement(f.db, "settlement"), /PAYOUT_UNAVAILABLE/);
  assert.equal(f.calls.length, 0);
  f.raw.exec(
    "UPDATE billing_orders SET status='paid';UPDATE billing_settlements SET status='prepared'",
  );
  f.setRace();
  await f.core.payBillingSettlement(f.db, "settlement");
  assert.equal(f.calls[1].path, "/v1/transfers/tr_Payout/reversals");
  assert.equal(f.raw.prepare("SELECT status FROM billing_settlements").get().status, "reversed");
});
test("signed transfer reconciliation validates beneficiary and amount and recovers lost response", async (t) => {
  const f = await setup(t);
  f.raw.exec("UPDATE billing_settlements SET status='transferring'");
  const x = {
    id: "tr_Payout",
    livemode: false,
    destination: "acct_Creator",
    amount: 8200,
    currency: "usd",
    reversed: false,
    metadata: { billing_settlement_id: "settlement" },
  };
  await assert.rejects(
    () => f.core.applyBillingTransfer(f.db, { ...x, amount: 1 }),
    /PAYOUT_MISMATCH/,
  );
  await f.core.applyBillingTransfer(f.db, x);
  assert.equal(
    f.raw.prepare("SELECT stripe_transfer_id FROM billing_settlements").get().stripe_transfer_id,
    "tr_Payout",
  );
  f.raw.exec(
    "UPDATE billing_orders SET status='disputed';UPDATE billing_settlements SET status='held'",
  );
  await f.core.applyBillingTransfer(f.db, x);
  assert.equal(f.raw.prepare("SELECT status FROM billing_settlements").get().status, "reversed");
});
test("Stripe wrapper accepts real opaque mixed-case IDs and rejects live responses and foreign paths", async (t) => {
  const original = globalThis.fetch;
  t.after(() => (globalThis.fetch = original));
  const requests = [];
  let live = false;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return Response.json({ id: "in_MixedCase", livemode: live });
  };
  const CommerceError = class extends Error {
    constructor(code, status = 400) {
      super(code);
      this.status = status;
    }
  };
  const stripe = await loadD1Module("lib/server/billing-stripe.ts", {
    logStripeFailure: (await loadD1Module("lib/server/stripe-academy.ts")).logStripeFailure,
    requireStripeTestApiKey: () => ["sk", "test", "fixture"].join("_"),
    CommerceError,
  });
  await stripe.billingStripe("/v1/invoices/in_MixedCase/finalize", {}, "operation");
  assert.equal(requests[0].url, "https://api.stripe.com/v1/invoices/in_MixedCase/finalize");
  assert.equal(requests[0].options.headers["idempotency-key"], "operation");
  live = true;
  await assert.rejects(
    () => stripe.billingStripe("/v1/refunds", {}, "refund"),
    /LIVE_PAYMENT_FORBIDDEN/,
  );
  await assert.rejects(
    () => stripe.billingStripe("https://foreign.invalid/v1/refunds", {}, "foreign"),
    /INVALID_STRIPE_REQUEST/,
  );
  assert.throws(
    () => stripe.stripePaymentUrl("https://foreign.invalid/pay"),
    /PAYMENT_UNAVAILABLE/,
  );
});
test("creator invoice list preserves recipient isolation and does not invoke owner payout authority", async (t) => {
  const f = await setup(t);
  assert.equal((await f.core.listBillingSettlements(f.db, "trigger:user_Creator")).length, 1);
  assert.equal((await f.core.listBillingSettlements(f.db, "trigger:user_Other")).length, 0);
  const docs = await loadD1Module("lib/server/billing-documents.ts");
  let user = { accountUserId: "trigger:user_Creator", email: "creator@example.invalid" };
  const route = await loadSplitRoute("app/api/billing/[scope]/route.ts", "lib/server/billing", {
    ...f.core,
    ...docs,
    getD1: () => ({ ...f.db, withSession: () => f.db }),
    getCustomerContext: () => ({ user }),
    requireSameOrigin: () => null,
    requireStudioOwner: async () => ({ response: new Response(null, { status: 403 }) }),
    CommerceError: class extends Error {},
  });
  const params = { params: Promise.resolve({ scope: "creator-settlements" }) };
  const response = await route.GET(
    new Request("https://tngo.tv/api/billing/creator-settlements"),
    params,
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).rows.length, 1);
  const document = await route.GET(
    new Request("https://tngo.tv/api/billing/creator-settlements?document=settlement"),
    params,
  );
  assert.equal(document.headers.get("content-type"), "application/pdf");
  user = { accountUserId: "trigger:user_Other", email: "other@example.invalid" };
  assert.equal(
    (
      await route.GET(
        new Request("https://tngo.tv/api/billing/creator-settlements?document=settlement"),
        params,
      )
    ).status,
    404,
  );
  assert.equal(f.calls.length, 0);
});
test("account invoices include the signed-in creator payable records and documents", async (t) => {
  const f = await setup(t);
  const docs = await loadD1Module("lib/server/billing-documents.ts");
  const policy = await loadD1Module("lib/domain/commerce-policy.ts");
  const native = await loadD1Module("lib/server/native-billing.ts", policy);
  const route = await loadSplitRoute("app/api/billing/[scope]/route.ts", "lib/server/billing", {
    ...f.core,
    ...(await loadD1Module("lib/domain/page-cursor.ts")),
    ...docs,
    ...native,
    getD1: () => ({ ...f.db, withSession: () => f.db }),
    getCustomerContext: () => ({
      user: { accountUserId: "trigger:user_Creator", email: "creator@example.invalid" },
    }),
    CommerceError: class extends Error {},
  });
  const params = { params: Promise.resolve({ scope: "invoices" }) };
  const response = await route.GET(new Request("https://tngo.tv/api/billing/invoices"), params);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).rows[0].id, "settlement");
  const document = await route.GET(
    new Request("https://tngo.tv/api/billing/invoices?document=settlement"),
    params,
  );
  assert.equal(document.status, 200);
  assert.equal(document.headers.get("content-type"), "application/pdf");
});
test("billing request parsing bounds chunked bodies and rejects malformed input", async () => {
  const policy = await loadD1Module("lib/domain/commerce-policy.ts");
  const { readBillingInput } = await loadD1Module("lib/server/billing-input.ts", policy);
  assert.deepEqual(
    await readBillingInput(
      new Request("https://tngo.tv/api/billing/bookings", {
        method: "POST",
        body: '{"action":"pay"}',
      }),
    ),
    { action: "pay" },
  );
  let cancelled = false;
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(8193));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    () =>
      readBillingInput(
        new Request("https://tngo.tv/api/billing/bookings", {
          method: "POST",
          body,
          duplex: "half",
        }),
      ),
    (e) => e.status === 413,
  );
  assert.equal(cancelled, true);
  for (const value of ["[]", "null", "{"])
    await assert.rejects(
      () =>
        readBillingInput(
          new Request("https://tngo.tv/api/billing/bookings", { method: "POST", body: value }),
        ),
      (e) => e.status === 400,
    );
});
