// Disposable provider for the membership browser walk. Every key and payment is
// generated here. The card step never reaches a remote Stripe account.
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

export function localMembershipCheckout() {
  const secret = "whsec_" + randomBytes(18).toString("hex");
  const sessions = new Map();
  const subscriptions = new Map();
  const price = {
    id: "price_monthly",
    lookup_key: "tngo_membership",
    type: "recurring",
    livemode: false,
    unit_amount: 499,
    currency: "usd",
    recurring: { interval: "month", interval_count: 1 },
  };
  return {
    bindings: {
      STRIPE_TEST_CHECKOUT_ENABLED: "true",
      STRIPE_TEST_SECRET_KEY: "sk_test_" + randomBytes(18).toString("hex"),
      STRIPE_TEST_WEBHOOK_SECRET: secret,
    },
    async respond(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (request.method === "GET" && pathname === "/v1/prices") {
        assert.equal(searchParams.get("lookup_keys[]"), price.lookup_key);
        return Response.json({ data: [price], has_more: false });
      }
      if (request.method === "POST" && pathname === "/v1/checkout/sessions") {
        const params = new URLSearchParams(await request.text());
        const account = params.get("client_reference_id");
        assert.ok(
          account && params.get("subscription_data[metadata][tngo_account_user_id]") === account,
        );
        assert.equal(params.get("mode"), "subscription");
        assert.equal(params.get("line_items[0][price]"), price.id);
        assert.equal(params.get("success_url"), "https://tngo.tv/welcome?checkout=return");
        const suffix = randomBytes(8).toString("hex");
        const id = "cs_test_" + suffix;
        sessions.set(id, { account, suffix });
        return Response.json({
          id,
          object: "checkout.session",
          livemode: false,
          status: "open",
          mode: "subscription",
          client_reference_id: account,
          url: "https://checkout.stripe.com/c/pay/" + id,
          subscription: null,
        });
      }
      const subscription = subscriptions.get(pathname.split("/").at(-1));
      if (request.method === "GET" && pathname.startsWith("/v1/subscriptions/") && subscription) {
        return Response.json(subscription);
      }
      return new Response("Unknown fixture request", { status: 404 });
    },
    async pay(page, origin) {
      const location = new URL(page.url());
      assert.equal(location.origin, "https://checkout.stripe.com");
      assert.equal(new URL(origin).hostname, "127.0.0.1");
      const { account, suffix } = sessions.get(location.pathname.split("/").at(-1));
      const now = Math.floor(Date.now() / 1000),
        end = now + 2592000;
      const id = "sub_" + suffix,
        customer = "cus_" + suffix;
      const sub = {
        id,
        object: "subscription",
        livemode: false,
        status: "active",
        customer,
        cancel_at_period_end: false,
        metadata: {
          tngo_plan_id: price.lookup_key,
          tngo_account_user_id: account,
          tngo_plan_interval: "month",
        },
        items: { has_more: false, data: [{ price, current_period_end: end }] },
        latest_invoice: {
          id: "in_" + suffix,
          object: "invoice",
          livemode: false,
          customer,
          subscription: id,
          status: "paid",
          amount_paid: 499,
          currency: "usd",
          charge: {
            id: "ch_" + suffix,
            object: "charge",
            customer,
            payment_intent: "pi_" + suffix,
            livemode: false,
            paid: true,
            captured: true,
            amount_captured: 499,
            currency: "usd",
            amount_refunded: 0,
            disputed: false,
          },
          lines: { data: [{ amount: 499, period: { end }, price: { id: price.id } }] },
        },
      };
      subscriptions.set(id, sub);
      const event = JSON.stringify({
        id: "evt_" + suffix,
        object: "event",
        type: "customer.subscription.updated",
        created: now,
        livemode: false,
        data: { object: sub },
      });
      const digest = createHmac("sha256", secret)
        .update(now + "." + event)
        .digest("hex");
      // This browser maps tngo.tv exclusively to the local worker. Posting
      // through it also exercises the application's canonical hostname.
      await page.goto("https://tngo.tv/welcome?checkout=return");
      const status = await page.evaluate(
        async ({ event, signature }) => {
          const response = await fetch("/api/webhooks/stripe-academy", {
            method: "POST",
            redirect: "error",
            credentials: "omit",
            headers: { "stripe-signature": signature, "content-type": "application/json" },
            body: event,
          });
          return response.status;
        },
        { event, signature: "t=" + now + ",v1=" + digest },
      );
      if (status !== 200) console.error("Fixture payment webhook HTTP " + status);
      assert.equal(status, 200, "Fixture payment webhook was rejected");
      await page.reload();
      await page.getByText(/Your membership is active/).waitFor();
    },
  };
}
