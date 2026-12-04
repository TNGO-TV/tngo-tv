import { loadSplitRoute } from "./support/split-route-fixture.mjs";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
test("signed Stripe test webhook is the only paid enrolment authority", async (t) => {
  const f = await d1Fixture(t);
  f.raw.exec("UPDATE courses SET price_minor=2500");
  const env = {
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture",
    STRIPE_TEST_PUBLISHABLE_KEY: "pk_test_fixture",
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixture",
  };
  const stripe = await loadD1Module("lib/server/stripe-academy.ts", { env });
  let session;
  const fetch = async (url, init) => {
    if (init.body) {
      const b = init.body;
      assert.equal(b.get("ui_mode"), "elements");
      assert.equal(b.get("adaptive_pricing[enabled]"), "false");
      session = {
        id: "cs_test_D1",
        object: "checkout.session",
        livemode: false,
        status: "open",
        payment_status: "unpaid",
        amount_total: 2500,
        currency: "usd",
        client_secret: "client_secret",
        payment_intent: "pi_D1",
        metadata: {
          tngo_flow: "academy_d1",
          checkout_id: b.get("metadata[checkout_id]"),
          course_id: "course",
          account_user_id: "learner",
        },
      };
    }
    return Response.json(session);
  };
  const service = await loadD1Module("lib/server/academy-d1-checkout.ts", {
    ...f.deps,
    ...f.core,
    ...stripe,
    env,
    fetch,
    sha256Hex: f.sha256Hex,
    retrieveStripeTestObject: async () => ({
      object: "payment_intent",
      livemode: false,
      status: "succeeded",
      amount: 2500,
      amount_received: 2500,
      currency: "usd",
      latest_charge: { paid: true, refunded: false, amount_refunded: 0, disputed: false },
    }),
  });
  const checkout = await service.createD1Checkout({
    courseId: "course",
    email: "learner@tngo.test",
    accountUserId: "learner",
    requestKey: "12345678-1234-1234-1234-123456789012",
  });
  assert.equal(checkout.email, "learner@tngo.test");
  await assert.rejects(
    () => service.confirmD1Checkout(checkout.sessionId, "learner"),
    /processing/,
  );
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 0);
  session.status = "complete";
  session.payment_status = "paid";
  const event = {
    id: "evt_D1",
    object: "event",
    livemode: false,
    created: Math.floor(Date.now() / 1000),
    type: "checkout.session.completed",
    data: { object: session },
  };
  const body = JSON.stringify(event),
    timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", env.STRIPE_TEST_WEBHOOK_SECRET)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  const route = await loadSplitRoute(
    "app/api/webhooks/stripe-academy/route.ts",
    "lib/server/stripe-webhook",
    {
      ...stripe,
      getD1: () => f.db,
      sha256Hex: f.sha256Hex,
      fulfilD1PaymentEvent: service.fulfilD1PaymentEvent,
      apiError: (code, message, status) => Response.json({ code, message }, { status }),
    },
  );
  const request = (sig) =>
    new Request("https://tngo.test/api/webhooks/stripe-academy", {
      method: "POST",
      headers: { "stripe-signature": sig },
      body,
    });
  assert.equal((await route.POST(request("invalid"))).status, 401);
  assert.equal((await route.POST(request(`t=${timestamp},v1=${signature}`))).status, 200);
  assert.equal((await route.POST(request(`t=${timestamp},v1=${signature}`))).status, 200);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 1);
  assert.equal((await service.confirmD1Checkout(checkout.sessionId, "learner")).enrolled, true);
  await assert.rejects(
    () => service.confirmD1Checkout(checkout.sessionId, "intruder"),
    /not found/,
  );
  session.livemode = true;
  await assert.rejects(
    () =>
      service.fulfilD1PaymentEvent(
        { id: "evt_live", type: event.type, objectId: session.id, dataObject: session },
        "different",
      ),
    /unavailable/,
  );
});
test("certificate PDF escapes text and has valid byte offsets", async () => {
  const { academyCertificatePdf } = await loadD1Module("lib/server/academy-certificate-pdf.ts");
  const text = new TextDecoder().decode(
    academyCertificatePdf({
      title: "Course (A)",
      learner: "Learner",
      id: "cert",
      issuedAt: "2026-10-27",
    }),
  );
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.includes("Course \\(A\\)"));
  const offset = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(offset, offset + 4), "xref");
});
