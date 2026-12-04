import { loadSplitRoute } from "./split-route-fixture.mjs";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import { createNativeOrderFixture, load } from "./academy-order-fixture.mjs";
import { insert } from "../helpers/studios-fixture.mjs";
export async function creatorSubscriptionFixture(t, { role = "brand_admin" } = {}) {
  const native = await createNativeOrderFixture(t),
    raw = native.raw;
  const user = {
    accountUserId: "clerk:user_creatorfixture",
    email: "creator@subscription.test",
    provider: "clerk",
  };
  const channelId = "creator_subscription_fixture";
  insert(raw, "channels", {
    id: channelId,
    organization_id: "org_tngo",
    slug: "creator-subscription-fixture",
    name: "Creator fixture",
    channel_type: "creator",
    verification_status: "verified",
    publishing_status: "active",
  });
  insert(raw, "channel_studio_workspaces", {
    channel_id: channelId,
    organization_id: "org_tngo",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "creator-fixture-v1",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
  });
  insert(raw, "channel_invitations", {
    id: "creator_subscription_invitation",
    organization_id: "org_tngo",
    channel_id: channelId,
    invited_email: user.email,
    role,
    token_sha256: "a".repeat(64),
    status: "accepted",
    accepted_by: user.email,
    accepted_at: new Date().toISOString(),
  });
  insert(raw, "channel_memberships", {
    id: "creator_subscription_member",
    organization_id: "org_tngo",
    channel_id: channelId,
    user_email: user.email,
    account_user_id: user.accountUserId,
    role,
    status: "active",
    invitation_id: "creator_subscription_invitation",
    activated_by: "owner@fixture.test",
    activated_at: new Date().toISOString(),
  });
  const control = {
    skipOutbox: false,
    failAfterCommit: false,
    beforeBatch: null,
    failProvider: false,
    loseCheckoutReply: false,
    loseCancelReply: false,
    failProviderPaths: new Set(),
  };
  let tail = Promise.resolve();
  const db = {
    prepare: native.db.prepare,
    withSession: () => db,
    batch(statements) {
      const pending = tail.then(async () => {
        const hook = control.beforeBatch;
        control.beforeBatch = null;
        if (hook) await hook();
        raw.exec("BEGIN IMMEDIATE");
        try {
          const result = [];
          for (const s of statements)
            result.push(
              control.skipOutbox && s.sql.includes("INSERT INTO outbox_events")
                ? { meta: { changes: 0 } }
                : await s.run(),
            );
          raw.exec("COMMIT");
          if (control.failAfterCommit) {
            control.failAfterCommit = false;
            throw Error("Synthetic acknowledgement failure");
          }
          return result;
        } catch (error) {
          if (raw.isTransaction) raw.exec("ROLLBACK");
          throw error;
        }
      });
      tail = pending.catch(() => {});
      return pending;
    },
  };
  const env = {
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_SECRET_KEY: "sk_test_creator_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_creator_fixture",
  };
  const applyStripeAdaptivePricing = (body) => {
    body.set("adaptive_pricing[enabled]", "false");
    return body;
  };
  const deps = {
    AsyncLocalStorage,
    getD1: () => db,
    ...native.cryptoHelpers,
    env,
    applyStripeAdaptivePricing,
  };
  for (const file of [
    "lib/domain/commerce-policy.ts",
    "lib/server/customer-context.ts",
    "lib/server/request.ts",
    "lib/server/stripe-academy.ts",
    "lib/server/stripe-creator-subscription.ts",
    "lib/server/creator-subscription-evidence.ts",
    "lib/server/json-body.ts",
    "lib/server/creator-subscriptions.ts",
    "lib/server/creator-subscription-http.ts",
  ])
    Object.assign(deps, await load(file, deps));
  // The webhook first offers every event to the D1 Academy checkout handler (real module).
  const academyD1 = await load("lib/server/academy-d1.ts", {
    getD1: deps.getD1,
    AcademyLearnerInputError: class AcademyLearnerInputError extends Error {},
  });
  const academyD1Checkout = await load("lib/server/academy-d1-checkout.ts", {
    ...academyD1,
    env: {},
    getD1: deps.getD1,
    sha256Hex: deps.sha256Hex,
    requireStripeTestApiKey: () => "local-only",
    accountSiteOrigin: () => "https://tngo.tv",
    retrieveStripeTestObject: (...args) => deps.retrieveStripeTestObject(...args),
  });
  const routes = {
    account: await load("app/api/account/subscription/route.ts", deps),
    webhook: await loadSplitRoute(
      "app/api/webhooks/stripe-academy/route.ts",
      "lib/server/stripe-webhook",
      {
        ...Object.fromEntries(
          [
            "getD1",
            "sha256Hex",
            "apiError",
            "requireStripeTestWebhookSecret",
            "retrieveStripeTestObject",
            "StripeAcademyError",
            "verifyStripeTestWebhook",
            "processCreatorSubscriptionWebhook",
          ].map((k) => [k, deps[k]]),
        ),
        fulfilD1PaymentEvent: academyD1Checkout.fulfilD1PaymentEvent,
      },
    ),
  };
  const provider = new Map(),
    calls = [],
    idempotency = new Map();
  let creates = 0,
    cancels = 0,
    eventSequence = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    assert.equal(new URL(url).origin, "https://api.stripe.com");
    assert.equal(init.headers.authorization, "Bearer " + env.STRIPE_TEST_SECRET_KEY);
    assert.equal(init.headers["stripe-version"], "2025-06-30.basil");
    assert.ok(init.signal);
    assert.equal(init.cache, "no-store");
    const path = new URL(url).pathname + new URL(url).search;
    calls.push({
      path,
      method: init.method,
      body: init.body ? new URLSearchParams(init.body) : null,
      key: init.headers["idempotency-key"],
    });
    if (control.failProvider || control.failProviderPaths.has(path))
      throw Error("Synthetic provider unavailable");
    if (path === "/v1/checkout/sessions" && init.method === "POST") {
      const key = init.headers["idempotency-key"],
        b = new URLSearchParams(init.body);
      if (idempotency.has(key)) return Response.json(idempotency.get(key));
      creates++;
      assert.equal(b.get("mode"), "subscription");
      assert.equal(b.get("line_items[0][price_data][unit_amount]"), "10000");
      assert.equal(b.get("line_items[0][price_data][recurring][interval]"), "month");
      assert.equal(b.get("automatic_tax[enabled]"), "false");
      assert.equal(b.get("allow_promotion_codes"), "false");
      assert.equal(b.get("success_url"), "https://tngo.tv/account/billing");
      assert.equal(b.get("cancel_url"), "https://tngo.tv/account/billing");
      const metadata = Object.fromEntries(
        [...b].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v]),
      );
      for (const [k, v] of Object.entries(metadata))
        assert.equal(b.get("subscription_data[metadata][" + k + "]"), v);
      const value = {
        id: "cs_test_creator" + creates,
        object: "checkout.session",
        livemode: false,
        mode: "subscription",
        status: "open",
        payment_status: "unpaid",
        client_reference_id: b.get("client_reference_id"),
        metadata,
        amount_total: 10000,
        amount_subtotal: 10000,
        currency: "usd",
        total_details: { amount_tax: 0, amount_discount: 0, amount_shipping: 0 },
        url: "https://checkout.stripe.com/c/pay/creator" + creates,
        customer: null,
        subscription: null,
      };
      provider.set("/v1/checkout/sessions/" + value.id, value);
      idempotency.set(key, structuredClone(value));
      if (control.loseCheckoutReply) {
        control.loseCheckoutReply = false;
        throw Error("Synthetic lost checkout acknowledgement");
      }
      return Response.json(value);
    }
    if (path.startsWith("/v1/subscriptions/") && init.method === "POST") {
      const key = init.headers["idempotency-key"],
        value = provider.get(path);
      assert.equal(new URLSearchParams(init.body).get("cancel_at_period_end"), "true");
      assert.ok(value);
      if (!idempotency.has(key)) {
        cancels++;
        value.cancel_at_period_end = true;
        idempotency.set(key, structuredClone(value));
      }
      if (control.loseCancelReply) {
        control.loseCancelReply = false;
        throw Error("Synthetic lost cancellation acknowledgement");
      }
      return Response.json(idempotency.get(key));
    }
    assert.ok(provider.has(path), "Unexpected provider path " + path);
    return Response.json(provider.get(path));
  });
  const as = (account, fn) =>
    deps.withCustomerContext({ user: account, clerkSessionPresent: true }, fn);
  const asUser = (fn) => as(user, fn);
  const request = (body, origin = "https://tngo.tv", suffix = "") =>
    new Request("https://tngo.tv/api/account/subscription" + suffix, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", origin },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const startInput = {
    action: "start",
    acceptedTerms: deps.CREATOR_SUBSCRIPTION_PLAN_ID,
    requestId: "creator-request-fixture-001",
  };
  const start = (input = startInput) => asUser(() => routes.account.POST(request(input)));
  const body = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  const state = () => asUser(async () => body(await routes.account.GET(request())));
  const action = (name, id) =>
    asUser(() => routes.account.POST(request({ action: name, subscriptionId: id })));
  function complete(id, { paid = true, periodOffset = 0 } = {}) {
    const row = raw.prepare("SELECT * FROM creator_subscriptions WHERE id=?").get(id);
    const checkout = provider.get("/v1/checkout/sessions/" + row.stripe_checkout_session_id);
    const suffix = row.stripe_checkout_session_id.replace("cs_test_", ""),
      start = Math.floor(Date.now() / 1000) - 100 + periodOffset,
      end = start + 30 * 86400;
    const subId = "sub_" + suffix,
      customerId = "cus_" + suffix,
      invoiceId = "in_" + suffix + "p" + periodOffset;
    checkout.status = "complete";
    checkout.payment_status = paid ? "paid" : "unpaid";
    checkout.customer = customerId;
    checkout.subscription = subId;
    checkout.url = null;
    const sub = {
      id: subId,
      object: "subscription",
      livemode: false,
      metadata: checkout.metadata,
      currency: "usd",
      customer: customerId,
      status: paid ? "active" : "past_due",
      cancel_at_period_end: false,
      trial_end: null,
      automatic_tax: { enabled: false },
      latest_invoice: invoiceId,
      items: {
        object: "list",
        has_more: false,
        data: [
          {
            id: "si_" + suffix,
            quantity: 1,
            current_period_start: start,
            current_period_end: end,
            price: {
              id: "price_" + suffix,
              unit_amount: 10000,
              currency: "usd",
              type: "recurring",
              recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
            },
          },
        ],
      },
    };
    const invoice = {
      id: invoiceId,
      object: "invoice",
      livemode: false,
      parent: { type: "subscription_details", subscription_details: { subscription: subId } },
      customer: customerId,
      currency: "usd",
      subtotal: 10000,
      total: 10000,
      amount_due: 10000,
      amount_paid: paid ? 10000 : 0,
      amount_remaining: paid ? 0 : 10000,
      starting_balance: 0,
      collection_method: "charge_automatically",
      billing_reason: periodOffset ? "subscription_cycle" : "subscription_create",
      status: paid ? "paid" : "open",
      automatic_tax: { enabled: false },
      discounts: [],
      lines: {
        object: "list",
        has_more: false,
        data: [
          {
            id: "il_" + suffix,
            amount: 10000,
            currency: "usd",
            quantity: 1,
            period: { start, end },
          },
        ],
      },
    };
    const piId = "pi_" + suffix + "p" + periodOffset,
      chId = "ch_" + suffix + "p" + periodOffset;
    const payments = {
      object: "list",
      has_more: false,
      data: [
        {
          id: "inpay_" + suffix,
          object: "invoice_payment",
          livemode: false,
          invoice: invoiceId,
          status: "paid",
          amount_paid: 10000,
          currency: "usd",
          payment: { type: "payment_intent", payment_intent: piId },
        },
      ],
    };
    const pi = {
      id: piId,
      object: "payment_intent",
      livemode: false,
      customer: customerId,
      amount: 10000,
      amount_received: 10000,
      currency: "usd",
      status: "succeeded",
      latest_charge: chId,
    };
    const charge = {
      id: chId,
      object: "charge",
      livemode: false,
      customer: customerId,
      payment_intent: piId,
      amount: 10000,
      currency: "usd",
      paid: true,
      status: "succeeded",
      amount_refunded: 0,
      disputed: false,
    };
    provider.set("/v1/subscriptions/" + subId, sub);
    provider.set("/v1/invoices/" + invoiceId, invoice);
    provider.set("/v1/invoice_payments?invoice=" + invoiceId + "&limit=10&status=paid", payments);
    provider.set("/v1/payment_intents/" + piId, pi);
    provider.set("/v1/charges/" + chId, charge);
    return { checkout, sub, invoice, payments, pi, charge };
  }
  async function notify(
    type,
    object,
    {
      eventId = "evt_creator" + ++eventSequence,
      created = Math.floor(Date.now() / 1000),
      validSignature = true,
      live = false,
    } = {},
  ) {
    const at = Math.floor(Date.now() / 1000),
      rawBody = JSON.stringify({
        id: eventId,
        object: "event",
        type,
        created,
        livemode: live,
        data: { object },
      });
    const sig = createHmac("sha256", env.STRIPE_TEST_WEBHOOK_SECRET)
      .update(at + "." + rawBody)
      .digest("hex");
    return routes.webhook.POST(
      new Request("https://tngo.tv/api/webhooks/stripe-academy", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": "t=" + at + ",v1=" + (validSignature ? sig : "0".repeat(64)),
        },
        body: rawBody,
      }),
    );
  }
  const counts = () => ({
    subscriptions: raw.prepare("SELECT count(*) n FROM creator_subscriptions").get().n,
    invoices: raw.prepare("SELECT count(*) n FROM creator_subscription_invoices").get().n,
    events: raw.prepare("SELECT count(*) n FROM creator_subscription_events").get().n,
    receipts: raw
      .prepare("SELECT count(*) n FROM outbox_events WHERE topic='tngo.creator.billing.inactive'")
      .get().n,
  });
  return {
    ...native,
    db,
    user,
    channelId,
    control,
    env,
    deps,
    routes,
    provider,
    calls,
    as,
    asUser,
    request,
    startInput,
    start,
    state,
    action,
    body,
    complete,
    notify,
    counts,
    providerCounts: () => ({ creates, cancels }),
  };
}
