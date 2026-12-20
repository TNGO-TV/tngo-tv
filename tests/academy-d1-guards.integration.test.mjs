import { loadSplitRoute } from "./support/split-route-fixture.mjs";
// Learner and payment protections on the D1 Academy (ported from the version-48/49, paywall and
// lifecycle checks that covered the pre-D1 Academy).
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("every learner mutation requires the signed-in account and a same-origin request", async () => {
  const [helper, routes, checkout, enrol, progress] = await Promise.all([
    readFile("lib/server/academy-learner.ts", "utf8"),
    readFile("lib/server/academy-d1-routes.ts", "utf8"),
    readFile("app/api/academy/courses/[courseId]/checkout/route.ts", "utf8"),
    readFile("app/api/academy/courses/[courseId]/enroll/route.ts", "utf8"),
    readFile("app/api/academy/learner/courses/[courseId]/progress/route.ts", "utf8"),
  ]);
  assert.match(helper, /if \(options\.sameOrigin\)/);
  assert.match(helper, /requireSameOrigin\(request\)/);
  assert.match(enrol, /d1EnrolRoute as POST/);
  assert.match(progress, /d1ProgressRoute\(/);
  for (const name of ["d1EnrolRoute", "d1ProgressRoute"]) {
    const body = routes
      .slice(routes.indexOf(`export async function ${name}`))
      .split("\nexport ")[0];
    assert.match(body, /requireAcademyLearner\(request,\{sameOrigin:true\}\)/, name);
    assert.match(body, /auth\.principal\.accountUserId/, name);
  }
  assert.match(
    routes,
    /const write=request\.method!=='GET';if\(write\)\{const denied=requireSameOrigin\(request\)/,
  );
  assert.match(checkout, /requireAcademyLearner\(request,\{sameOrigin:true\}\)/);
});

test("free enrolment is idempotent and refused for paid, draft and unknown courses", async (t) => {
  const { raw, learning } = await d1Fixture(t);
  const first = await learning.enrolD1Free("course", "learner");
  assert.equal((await learning.enrolD1Free("course", "learner")).enrollmentId, first.enrollmentId);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 1);
  raw.exec(
    "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status,price_minor) VALUES('paid','org_tngo','firearms-101','instructor','paid','Paid course','published',2500)",
  );
  raw.exec(
    "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('draft','org_tngo','firearms-101','instructor','draft','Draft course','draft')",
  );
  await assert.rejects(
    () => learning.enrolD1Free("paid", "learner"),
    (error) => error.status === 409,
  );
  await assert.rejects(
    () => learning.enrolD1Free("draft", "learner"),
    (error) => error.status === 404,
  );
  await assert.rejects(
    () => learning.enrolD1Free("missing", "learner"),
    (error) => error.status === 404,
  );
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 1);
});

test("progress is bounded and the learner view and library expose no media credentials", async (t) => {
  const { raw, core, learning } = await d1Fixture(t);
  raw.exec(
    "UPDATE lessons SET kind='video',mux_asset_id='mux_asset_secret',mux_playback_id='mux_playback_secret',file_key='private/key.mp4' WHERE id='lesson'",
  );
  assert.equal(await core.d1LearnerCourse("course", "learner"), null);
  await learning.enrolD1Free("course", "learner");
  for (const bad of [-1, 101, 1.5, Number.NaN])
    await assert.rejects(
      () => learning.saveD1Progress("course", "lesson", "learner", bad),
      (error) => error.status === 400,
    );
  await learning.saveD1Progress("course", "lesson", "learner", 40);
  const view = await core.d1LearnerCourse("course", "learner");
  assert.equal(view.course.modules[0].lessons[0].playback.status, "request_required");
  const library = await core.d1LearnerLibrary("learner");
  assert.deepEqual(
    library.map((course) => [course.slug, course.progressPercent]),
    [["course", 40]],
  );
  assert.doesNotMatch(
    JSON.stringify({ view, library }),
    /mux_asset_secret|mux_playback_secret|private\/key\.mp4/,
  );
});

async function paidCheckout(
  t,
  paymentIntent,
  { accountUserId = "learner", initiallyOpen = false } = {},
) {
  const f = await d1Fixture(t);
  f.raw.exec("UPDATE courses SET price_minor=2500");
  const env = {
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture",
    STRIPE_TEST_PUBLISHABLE_KEY: "pk_test_fixture",
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixture",
  };
  const stripe = await loadD1Module("lib/server/stripe-academy.ts", {
    env,
    fetch: async (url, init) => {
      assert.equal(init.method, "GET");
      assert.equal(
        url,
        "https://api.stripe.com/v1/payment_intents/pi_guard?expand%5B%5D=latest_charge",
      );
      return Response.json(paymentIntent());
    },
  });
  let session, sent;
  const fetch = async (_url, init) => {
    assert.equal(new Headers(init.headers).get("stripe-version"), "2026-03-25.dahlia");
    if (init.body) {
      const b = init.body;
      sent = b;
      session = {
        id: "cs_test_guard",
        object: "checkout.session",
        livemode: false,
        status: initiallyOpen ? "open" : "complete",
        payment_status: initiallyOpen ? "unpaid" : "paid",
        amount_total: 2500,
        currency: "usd",
        client_secret: "client_secret",
        payment_intent: "pi_guard",
        metadata: {
          tngo_flow: "academy_d1",
          checkout_id: b.get("metadata[checkout_id]"),
          course_id: b.get("metadata[course_id]"),
          account_user_id: b.get("metadata[account_user_id]"),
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
  });
  const checkout = await service.createD1Checkout({
    courseId: "course",
    email: "learner@tngo.test",
    accountUserId,
    requestKey: "12345678-1234-1234-1234-123456789012",
  });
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
  const eventCreated = Math.floor(Date.now() / 1000);
  const send = async (id, type, object) => {
    const body = JSON.stringify({
      id,
      object: "event",
      livemode: false,
      created: eventCreated,
      type,
      data: { object },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", env.STRIPE_TEST_WEBHOOK_SECRET)
      .update(`${timestamp}.${body}`)
      .digest("hex");
    return route.POST(
      new Request("https://tngo.test/api/webhooks/stripe-academy", {
        method: "POST",
        headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
        body,
      }),
    );
  };
  return { f, checkout, service, session: () => session, sent: () => sent, send };
}

test("a signed payment for the wrong amount cannot unlock a paid course", async (t) => {
  const { f, session, send } = await paidCheckout(t, () => ({
    object: "payment_intent",
    livemode: false,
    status: "succeeded",
    amount: 100,
    amount_received: 100,
    currency: "usd",
    latest_charge: { paid: true, refunded: false, amount_refunded: 0, disputed: false },
  }));
  session().amount_total = 100;
  await send("evt_wrong_amount", "checkout.session.completed", session());
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 0);
  assert.equal(await f.core.d1CourseAccess("course", "learner"), null);
});

test("a refund locks a paid course again", async (t) => {
  let charge = { paid: true, refunded: false, amount_refunded: 0, disputed: false };
  const { f, session, send } = await paidCheckout(t, () => ({
    object: "payment_intent",
    livemode: false,
    status: "succeeded",
    amount: 2500,
    amount_received: 2500,
    currency: "usd",
    latest_charge: charge,
  }));
  assert.equal((await send("evt_paid", "checkout.session.completed", session())).status, 200);
  assert.ok(await f.core.d1CourseAccess("course", "learner"));
  charge = { paid: true, refunded: true, amount_refunded: 2500, disputed: false };
  assert.equal(
    (await send("evt_refund", "charge.refunded", { object: "charge", payment_intent: "pi_guard" }))
      .status,
    200,
  );
  assert.equal(await f.core.d1CourseAccess("course", "learner"), null);
  assert.equal(f.raw.prepare("SELECT status FROM enrolments").get().status, "revoked");
});

test("checkout price, currency and return address come from the server, never the browser", async (t) => {
  const { sent } = await paidCheckout(t, () => ({}));
  assert.equal(sent().get("line_items[0][price_data][unit_amount]"), "2500");
  assert.equal(sent().get("line_items[0][price_data][currency]"), "usd");
  assert.match(
    sent().get("return_url"),
    /^https:\/\/tngo\.tv\/academy\/purchase\/course\?session_id=\{CHECKOUT_SESSION_ID\}$/,
  );
  const payment = await readFile("app/api/academy/payment/route.ts", "utf8");
  assert.match(
    payment,
    /createD1Checkout\(\{ courseId: body\.courseId, email: auth\.principal\.actor, accountUserId: auth\.principal\.accountUserId, requestKey:/,
  );
  assert.doesNotMatch(payment, /body\.(?:price|amount|currency|returnUrl)/);
});

test("the purchase return page requires sign-in and never grants access itself", async () => {
  const [page, client, payment] = await Promise.all([
    readFile("app/academy/purchase/[courseId]/page.tsx", "utf8"),
    readFile("app/academy/purchase/[courseId]/payment.tsx", "utf8"),
    readFile("app/api/academy/payment/route.ts", "utf8"),
  ]);
  assert.match(page, /await requireCustomerUser\(/);
  assert.match(payment, /requireAcademyLearner\(request, \{ sameOrigin: true \}\)/);
  assert.match(payment, /confirmD1Checkout\(confirmId, auth\.principal\.accountUserId\)/);
  assert.doesNotMatch(
    [page, client, payment].join("\n"),
    /(?:INSERT INTO|UPDATE|DELETE FROM) enrolments/i,
  );
});

test("delayed verified payment preserves its original opaque owner across auth cutover, replays once and refund revokes access", async (t) => {
  const original = "clerk:user_beforecutover",
    replacement = "trigger:aftercutover";
  let charge = { paid: true, refunded: false, amount_refunded: 0, disputed: false };
  const { f, checkout, service, session, send } = await paidCheckout(
    t,
    () => ({
      object: "payment_intent",
      livemode: false,
      status: "succeeded",
      amount: 2500,
      amount_received: 2500,
      currency: "usd",
      latest_charge: charge,
    }),
    { accountUserId: original, initiallyOpen: true },
  );
  const originalBinding = structuredClone(session().metadata);
  const rowBefore = f.raw
    .prepare("SELECT id,account_user_id,stripe_session_id FROM academy_d1_checkouts")
    .get();
  assert.equal(await f.core.d1CourseAccess("course", original), null);
  // The new provider's subject is not an authorized alias of the old subject.
  // This lane has no executable reviewed cross-provider mapping: retain the
  // original checkout binding instead of adopting it by contact address.
  await assert.rejects(
    () => service.confirmD1Checkout(checkout.sessionId, replacement),
    /not found/,
  );
  session().status = "complete";
  session().payment_status = "paid";
  for (let replay = 0; replay < 2; replay++) {
    const response = await send("evt_delayedCutover", "checkout.session.completed", session());
    assert.equal(response.status, 200, await response.clone().text());
  }
  assert.deepEqual(session().metadata, originalBinding);
  assert.deepEqual(
    f.raw.prepare("SELECT id,account_user_id,stripe_session_id FROM academy_d1_checkouts").get(),
    rowBefore,
  );
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM enrolments").get().n, 1);
  assert.equal(
    f.raw.prepare("SELECT account_user_id FROM enrolments").get().account_user_id,
    original,
  );
  assert.ok(await f.core.d1CourseAccess("course", original));
  assert.equal(await f.core.d1CourseAccess("course", replacement), null);
  assert.equal(await f.core.d1CourseAccess("course", "trigger:unrelated"), null);
  charge = { paid: true, refunded: true, amount_refunded: 2500, disputed: false };
  assert.equal(
    (
      await send("evt_cutoverRefund", "charge.refunded", {
        object: "charge",
        payment_intent: "pi_guard",
      })
    ).status,
    200,
  );
  assert.equal(await f.core.d1CourseAccess("course", original), null);
  assert.equal(await f.core.d1CourseAccess("course", replacement), null);
  assert.equal(f.raw.prepare("SELECT status FROM enrolments").get().status, "revoked");
});
