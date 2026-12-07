import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { resolve, dirname } from "node:path";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";

async function fixture(t, { priceConfigured = false, pastDueGrace = 0 } = {}) {
  const f = await d1Fixture(t);
  f.db.withSession = () => f.db;
  const key = crypto.randomUUID();
  const env = {
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
  };
  globalThis[key] = { env, db: f.db };
  t.after(() => delete globalThis[key]);
  const output = await build({
    stdin: {
      contents: `export {POST as webhook} from "./app/api/webhooks/stripe-academy/route";
      export {POST as checkout} from "./app/api/account/subscription/membership/route";
      export {withCustomerContext} from "./lib/server/customer-context";
      export {getMembership} from "./lib/server/membership";`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    plugins: [
      fixtureLoggerPlugin,
      {
        name: "bindings",
        setup(builder) {
          {
            builder.onLoad({ filter: /[\/]membership(?:-state)?\.ts$/ }, async ({ path }) => {
              const source = await readFile(path, "utf8");
              return {
                loader: "ts",
                contents: source
                  .replace(
                    "MEMBERSHIP_PRICE_PENDING = false",
                    priceConfigured
                      ? "MEMBERSHIP_PRICE_PENDING = false"
                      : "MEMBERSHIP_PRICE_PENDING = true",
                  )
                  .replace(
                    "MEMBERSHIP_PAST_DUE_GRACE_MS = 0",
                    "MEMBERSHIP_PAST_DUE_GRACE_MS = " + pastDueGrace,
                  ),
              };
            });
          }
          builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "env",
            namespace: "bindings",
          }));
          builder.onResolve({ filter: /^\./ }, (args) =>
            resolve(dirname(args.importer), args.path) === resolve("db")
              ? { path: "db", namespace: "bindings" }
              : undefined,
          );
          builder.onLoad({ filter: /.*/, namespace: "bindings" }, (args) => ({
            contents:
              args.path === "env"
                ? `export const env=globalThis[${JSON.stringify(key)}].env`
                : `export const getD1=()=>globalThis[${JSON.stringify(key)}].db;export const getDb=()=>{throw Error()}`,
          }));
        },
      },
    ],
  });
  const api = await import(
    "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
  );
  const account = "clerk:member_fixture",
    now = Math.floor(Date.now() / 1000),
    end = now + 86400;
  const sub = {
    id: "sub_fixture",
    object: "subscription",
    livemode: false,
    status: "active",
    customer: "cus_fixture",
    cancel_at_period_end: false,
    metadata: { tngo_plan_id: "tngo_membership", tngo_account_user_id: account },
    items: {
      data: [
        {
          price: {
            id: "price_fixture",
            lookup_key: "tngo_membership",
            type: "recurring",
            livemode: false,
            unit_amount: 499,
            currency: "usd",
            recurring: { interval: "month", interval_count: 1 },
          },
          current_period_end: end,
        },
      ],
      has_more: false,
    },
    latest_invoice: {
      id: "in_fixture",
      object: "invoice",
      livemode: false,
      customer: "cus_fixture",
      subscription: "sub_fixture",
      status: "paid",
      amount_paid: 1234,
      currency: "usd",
      charge: {
        id: "ch_fixture",
        object: "charge",
        customer: "cus_fixture",
        payment_intent: "pi_fixture",
        livemode: false,
        paid: true,
        captured: true,
        amount_captured: 1234,
        currency: "usd",
        amount_refunded: 0,
        disputed: false,
      },
      lines: { data: [{ amount: 1234, period: { end }, price: { id: "price_fixture" } }] },
    },
  };
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(
      String(url),
      "https://api.stripe.com/v1/subscriptions/sub_fixture?expand[]=latest_invoice",
    );
    return Response.json(sub);
  });
  const event = {
    id: "evt_Member1",
    object: "event",
    type: "customer.subscription.updated",
    created: now,
    livemode: false,
    data: { object: sub },
  };
  async function deliver(value = event, valid = true) {
    const body = JSON.stringify(value),
      signature = createHmac("sha256", valid ? env.STRIPE_TEST_WEBHOOK_SECRET : "invalid")
        .update(now + "." + body)
        .digest("hex");
    return api.webhook(
      new Request("https://tngo.tv/api/webhooks/stripe-academy", {
        method: "POST",
        headers: { "stripe-signature": "t=" + now + ",v1=" + signature },
        body,
      }),
    );
  }
  // Membership is by invitation only: the fixture member holds an accepted invitation.
  const email = "member@fixture.test";
  f.raw
    .prepare(
      "INSERT INTO invitations(id,email,role,token_hash,status,expires_at,invited_by,accepted_user_id,accepted_at,claim_id,created_at,updated_at) VALUES('invite_fixture',?,'viewer',?,'accepted','2099-01-01T00:00:00.000Z','owner',?,'2026-12-07T00:00:00.000Z','claim_fixture','2026-12-07T00:00:00.000Z','2026-12-07T00:00:00.000Z')",
    )
    .run(email, "a".repeat(64), account);
  function checkout(body, origin = "https://tngo.tv", user = { accountUserId: account, email }) {
    return api.withCustomerContext({ user, clerkSessionPresent: true }, () =>
      api.checkout(
        new Request("https://tngo.tv/api/account/subscription/membership", {
          method: "POST",
          headers: { origin },
          body: JSON.stringify(body),
        }),
      ),
    );
  }
  function verify() {
    f.raw
      .prepare(
        "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES(?,'Member',?,?)",
      )
      .run(account, now, now);
    f.raw
      .prepare(
        "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES(?,'approved',1,?,?,'reviewer','assisted_identity_review','private',?)",
      )
      .run(account, now, now, new Date(end * 1000).toISOString());
  }
  return { ...f, api, account, sub, event, deliver, checkout, fetch, verify, end };
}

test("signed payment activates unverified membership and replay preserves the receipt and version", async (t) => {
  const f = await fixture(t);
  const status = () => f.api.getMembership(f.account);
  assert.equal((await f.deliver(f.event, false)).status, 401);
  assert.equal(f.fetch.mock.callCount(), 0);
  assert.equal((await status()).active, false);
  assert.equal((await f.deliver()).status, 200);
  assert.equal((await status()).active, true);
  f.verify();
  assert.deepEqual(await status(), {
    active: true,
    periodEnd: new Date(f.end * 1000).toISOString(),
    cancelAtPeriodEnd: false,
  });
  assert.equal((await f.deliver()).status, 200);
  assert.equal(f.raw.prepare("SELECT version FROM memberships").get().version, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM membership_events").get().n, 1);
  assert.equal(f.fetch.mock.callCount(), 1);
  f.raw.exec("UPDATE community_verifications SET status='revoked'");
  assert.equal((await status()).active, true);
  f.raw.exec("UPDATE memberships SET current_period_end='2000-01-01T00:00:00.000Z'");
  assert.equal((await status()).active, false);
});

test("checkout enforces account and origin and refuses pending pricing even if the client claims payment", async (t) => {
  const f = await fixture(t);
  const claim = {
    paid: true,
    status: "active",
    price: 1,
    currency: "USD",
    return_url: "https://fixture.invalid",
  };
  assert.equal((await f.checkout(claim, "https://tngo.tv", null)).status, 401);
  assert.equal((await f.checkout(claim, "https://fixture.invalid")).status, 403);
  const response = await f.checkout(claim);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { message: "Membership opens soon." });
  assert.equal(f.fetch.mock.callCount(), 0);
  for (const table of ["memberships", "membership_events"])
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM " + table).get().n, 0);
});

test("a signed-in unverified account can start Checkout once the owner configures pricing", async (t) => {
  const f = await fixture(t, { priceConfigured: true });
  const checkoutUrl = "https://checkout.stripe.com/c/pay/cs_test_fixture";
  f.fetch.mock.mockImplementation(async (url, init) => {
    const target = new URL(url);
    if (target.pathname === "/v1/prices") {
      assert.equal(target.searchParams.get("lookup_keys[]"), "tngo_membership");
      return Response.json({ data: [f.sub.items.data[0].price], has_more: false });
    }
    assert.equal(target.pathname, "/v1/checkout/sessions");
    assert.equal(init.body.get("line_items[0][price]"), f.sub.items.data[0].price.id);
    assert.equal(init.body.get("client_reference_id"), f.account);
    return Response.json({
      id: "cs_test_fixture",
      object: "checkout.session",
      mode: "subscription",
      client_reference_id: f.account,
      status: "open",
      livemode: false,
      url: checkoutUrl,
    });
  });
  const response = await f.checkout({});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { url: checkoutUrl });
  assert.equal(f.fetch.mock.callCount(), 2);
  assert.equal((await f.api.getMembership(f.account)).active, false);
});

test("renewal follows the activated subscription through draft, failure and payment", async (t) => {
  const f = await fixture(t);
  const send = async (id, type = "customer.subscription.updated") => {
    const object =
      type === "invoice.paid"
        ? {
            ...f.sub.latest_invoice,
            parent: { subscription_details: { subscription: f.sub.id, metadata: f.sub.metadata } },
          }
        : f.sub;
    assert.equal((await f.deliver({ ...f.event, id, type, data: { object } })).status, 200);
  };
  f.sub.latest_invoice.status = "draft";
  await send("evt_FirstDraft");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM memberships").get().n, 0);
  f.sub.latest_invoice.status = "paid";
  await send("evt_FirstPaid");
  f.sub.items.data[0].current_period_end += 86400;
  f.sub.latest_invoice.status = "draft";
  await send("evt_Rollover");
  assert.deepEqual(await f.api.getMembership(f.account), {
    active: true,
    periodEnd: new Date((f.end + 86400) * 1000).toISOString(),
    cancelAtPeriodEnd: false,
  });
  f.sub.status = "past_due";
  await send("evt_Failed");
  assert.equal((await f.api.getMembership(f.account)).active, false);
  f.sub.status = "unpaid";
  await send("evt_Unpaid");
  assert.equal((await f.api.getMembership(f.account)).active, false);
  f.sub.status = "active";
  f.sub.latest_invoice.status = "paid";
  f.sub.latest_invoice.lines.data[0].period.end += 86400;
  await send("evt_Renewed", "invoice.paid");
  assert.equal((await f.api.getMembership(f.account)).active, true);
});

test("abandoned checkout can be retried without creating two live subscriptions", async (t) => {
  const f = await fixture(t, { priceConfigured: true });
  const sessions = new Map(),
    subscriptions = new Map();
  const idem = new Map();
  const price = f.sub.items.data[0].price;
  f.fetch.mock.mockImplementation(async (url, init) => {
    const path = new URL(url).pathname;
    if (path === "/v1/prices") return Response.json({ data: [price], has_more: false });
    if (path === "/v1/checkout/sessions") {
      const key = init.headers["idempotency-key"];
      if (!idem.has(key)) {
        const id = "cs_test_" + (sessions.size + 1);
        const session = {
          id,
          object: "checkout.session",
          mode: "subscription",
          client_reference_id: f.account,
          livemode: false,
          status: "open",
          subscription: null,
          url: "https://checkout.stripe.com/c/pay/" + id,
        };
        sessions.set(id, session);
        idem.set(key, id);
      }
      return Response.json(sessions.get(idem.get(key)));
    }
    const id = path.split("/").at(-1);
    if (sessions.has(id)) return Response.json(sessions.get(id));
    const sub = subscriptions.get(id);
    assert.ok(sub);
    if (init.method === "DELETE") sub.status = "canceled";
    return Response.json(sub);
  });
  const first = await Promise.all([f.checkout({}), f.checkout({})]);
  assert.deepEqual(
    first.map((r) => r.status),
    [200, 200],
  );
  assert.deepEqual(await first[0].json(), await first[1].json());
  assert.equal(sessions.size, 1);
  const abandoned = structuredClone(f.sub);
  abandoned.status = "incomplete";
  abandoned.id = "sub_abandoned";
  abandoned.latest_invoice = null;
  subscriptions.set(abandoned.id, abandoned);
  Object.assign(sessions.get("cs_test_1"), {
    status: "complete",
    subscription: abandoned,
    url: null,
  });
  assert.equal(
    (await f.deliver({ ...f.event, id: "evt_Abandoned", data: { object: abandoned } })).status,
    200,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM memberships").get().n, 0);
  assert.equal((await f.checkout({})).status, 200);
  assert.equal(abandoned.status, "canceled");
  assert.equal(sessions.size, 2);
  subscriptions.set(f.sub.id, f.sub);
  Object.assign(sessions.get("cs_test_2"), { status: "complete", subscription: f.sub, url: null });
  assert.equal((await f.checkout({})).status, 409);
  assert.equal((await f.deliver()).status, 200);
  assert.equal((await f.api.getMembership(f.account)).active, true);
  f.sub.status = "unpaid";
  assert.equal((await f.deliver({ ...f.event, id: "evt_Unpaid" })).status, 200);
  assert.equal((await f.checkout({})).status, 409);
  assert.equal(sessions.size, 2);
});

test("a competing paid subscription is canceled and a failed cancellation is retried on replay", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.deliver()).status, 200);
  const other = structuredClone(f.sub);
  other.id = "sub_duplicate";
  other.latest_invoice.subscription = other.id;
  const invoice = other.latest_invoice;
  invoice.currency = "usd";
  invoice.charge = {
    id: "ch_duplicate",
    object: "charge",
    customer: other.customer,
    payment_intent: "pi_duplicate",
    livemode: false,
    paid: true,
    captured: true,
    amount_captured: invoice.amount_paid,
    currency: "usd",
    amount_refunded: 0,
    disputed: false,
  };
  const refund = {
    id: "re_duplicate",
    object: "refund",
    status: "succeeded",
    charge: invoice.charge.id,
    amount: invoice.amount_paid,
    currency: "usd",
  };
  let cancellations = 0,
    refundAttempts = 0,
    issued = 0;
  f.fetch.mock.mockImplementation(async (url, init) => {
    const path = new URL(url).pathname;
    if (path === "/v1/invoices/" + invoice.id) return Response.json(invoice);
    if (path === "/v1/refunds") {
      if (init?.method !== "POST") return Response.json({ data: [refund], has_more: false });
      assert.equal(init.headers["idempotency-key"], "membership-duplicate-refund:" + other.id);
      assert.equal(init.body.get("charge"), invoice.charge.id);
      assert.equal(Number(init.body.get("amount")), invoice.amount_paid);
      refundAttempts++;
      if (refundAttempts === 1) return new Response(null, { status: 503 });
      issued++;
      invoice.charge.amount_refunded = invoice.amount_paid;
      // Lost acknowledgement after Stripe accepted the refund.
      return new Response(null, { status: 503 });
    }
    assert.equal(path, "/v1/subscriptions/" + other.id);
    if (init.method === "DELETE") {
      cancellations++;
      if (cancellations === 1) return new Response(null, { status: 503 });
      other.status = "canceled";
      other.latest_invoice = null;
    }
    return Response.json(other);
  });
  const event = { ...f.event, id: "evt_Duplicate", data: { object: structuredClone(other) } };
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.ok((await f.deliver(event)).status >= 500);
    assert.equal(
      f.raw
        .prepare(
          "SELECT count(*) n FROM audit_events WHERE action='membership.duplicate_cancelled'",
        )
        .get().n,
      0,
    );
  }
  assert.equal((await f.deliver(event)).status, 200);
  assert.equal((await f.deliver(event)).status, 200);
  assert.equal(other.status, "canceled");
  assert.equal(cancellations, 2);
  assert.equal(refundAttempts, 2);
  assert.equal(issued, 1);
  assert.deepEqual(
    f.raw
      .prepare(
        "SELECT entity_id,payload_json FROM audit_events WHERE action='membership.duplicate_cancelled'",
      )
      .all()
      .map((r) => [r.entity_id, JSON.parse(r.payload_json)]),
    [[other.id, { refundedAmount: invoice.amount_paid }]],
  );
  assert.deepEqual(
    f.raw
      .prepare("SELECT stripe_subscription_id FROM memberships")
      .all()
      .map((r) => r.stripe_subscription_id),
    [f.sub.id],
  );
});

test("active renewal tolerates one day of webhook delay while an unpaid membership ends immediately", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.deliver()).status, 200);
  const now = t.mock.method(Date, "now", () => (f.end + 1) * 1000);
  assert.equal((await f.api.getMembership(f.account)).active, true);
  now.mock.mockImplementation(() => (f.end + 86400 + 1) * 1000);
  assert.equal((await f.api.getMembership(f.account)).active, false);
  now.mock.restore();
  f.sub.status = "unpaid";
  assert.equal((await f.deliver({ ...f.event, id: "evt_Unpaid" })).status, 200);
  t.mock.method(Date, "now", () => (f.end + 1) * 1000);
  assert.equal((await f.api.getMembership(f.account)).active, false);
});

for (const [type, object] of [
  [
    "refund.created",
    {
      id: "re_fixture",
      object: "refund",
      charge: "ch_fixture",
      payment_intent: "pi_fixture",
      status: "succeeded",
      amount: 1234,
    },
  ],
  [
    "charge.dispute.created",
    { id: "dp_fixture", object: "dispute", charge: "ch_fixture", payment_intent: "pi_fixture" },
  ],
]) {
  test(type + " ends membership immediately and later delivery cannot reactivate it", async (t) => {
    const f = await fixture(t, { priceConfigured: true });
    f.verify();
    assert.equal((await f.deliver()).status, 200);
    const charge = f.sub.latest_invoice.charge;
    const dispute = type === "charge.dispute.created";
    charge.amount_refunded = dispute ? 0 : 1234;
    const next = structuredClone(f.sub);
    next.id = "sub_rejoined";
    next.latest_invoice.id = "in_rejoined";
    next.latest_invoice.subscription = next.id;
    Object.assign(next.latest_invoice.charge, {
      id: "ch_rejoined",
      payment_intent: "pi_rejoined",
      amount_refunded: 0,
    });
    let cancellations = 0;
    f.fetch.mock.mockImplementation(async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/v1/subscriptions/sub_rejoined") return Response.json(next);
      if (path === "/v1/invoices")
        return Response.json({ data: [f.sub.latest_invoice], has_more: false });
      if (path === "/v1/charges/ch_fixture") return Response.json(charge);
      if (path === "/v1/prices")
        return Response.json({ data: [f.sub.items.data[0].price], has_more: false });
      if (path === "/v1/checkout/sessions")
        return Response.json({
          id: "cs_test_rejoin",
          object: "checkout.session",
          livemode: false,
          client_reference_id: f.account,
          mode: "subscription",
          status: "open",
          url: "https://checkout.stripe.com/c/pay/cs_test_rejoin",
        });
      assert.equal(path, "/v1/subscriptions/sub_fixture");
      if (init?.method === "DELETE") {
        if (++cancellations === 1) return new Response(null, { status: 503 });
        f.sub.status = "canceled";
      }
      return Response.json(f.sub);
    });
    const reversal = {
      ...f.event,
      id: "evt_Reversal",
      type,
      data: { object: { ...object, livemode: false } },
    };
    assert.equal((await f.deliver(reversal, false)).status, 401);
    assert.equal((await f.api.getMembership(f.account)).active, true);
    assert.ok((await f.deliver(reversal)).status >= 500);
    assert.equal((await f.api.getMembership(f.account)).active, false);
    assert.equal((await f.deliver(reversal)).status, 200);
    assert.equal((await f.api.getMembership(f.account)).active, false);
    assert.equal((await f.deliver(reversal)).status, 200);
    assert.equal(
      (await f.deliver({ ...f.event, id: "evt_Late", created: f.event.created + 1 })).status,
      200,
    );
    assert.equal((await f.api.getMembership(f.account)).active, false);
    assert.equal(f.sub.status, "canceled");
    assert.equal(cancellations, 2);
    assert.equal((await f.checkout({})).status, dispute ? 409 : 200);
    if (!dispute) {
      assert.equal(
        (
          await f.deliver({
            ...f.event,
            id: "evt_Rejoin",
            created: f.event.created + 2,
            data: { object: next },
          })
        ).status,
        200,
      );
      assert.equal((await f.api.getMembership(f.account)).active, true);
      assert.equal(
        (await f.deliver({ ...f.event, id: "evt_OldCanceled", created: f.event.created + 3 }))
          .status,
        200,
      );
      assert.equal(
        f.raw.prepare("SELECT stripe_subscription_id FROM memberships").get()
          .stripe_subscription_id,
        next.id,
      );
      assert.equal((await f.api.getMembership(f.account)).active, true);
    }
    assert.equal(
      f.raw
        .prepare("SELECT count(*) n FROM audit_events WHERE action=?")
        .get(dispute ? "membership.disputed" : "membership.refunded").n,
      1,
    );
  });
}
test("signed cancellation keeps verified access through the exact period end", async (t) => {
  const f = await fixture(t);
  f.verify();
  f.sub.cancel_at_period_end = true;
  assert.equal((await f.deliver()).status, 200);
  f.raw.exec("UPDATE community_verifications SET expires_at='2100-01-01'");
  assert.equal((await f.api.getMembership(f.account)).cancelAtPeriodEnd, true);
  const clock = t.mock.method(Date, "now", () => f.end * 1000 - 1);
  assert.equal((await f.api.getMembership(f.account)).active, true);
  clock.mock.mockImplementation(() => f.end * 1000);
  assert.equal((await f.api.getMembership(f.account)).active, false);
});
for (const finalStatus of ["unpaid", "canceled"]) {
  test(
    "configured grace expires before Stripe marks the subscription " + finalStatus,
    async (t) => {
      const f = await fixture(t, { pastDueGrace: 1000 });
      f.verify();
      assert.equal((await f.deliver()).status, 200);
      f.sub.status = "past_due";
      f.sub.latest_invoice.status = "open";
      f.sub.latest_invoice.amount_paid = 0;
      const invoice = {
        ...f.sub.latest_invoice,
        parent: { subscription_details: { metadata: f.sub.metadata, subscription: f.sub.id } },
      };
      assert.equal(
        (
          await f.deliver({
            ...f.event,
            id: "evt_Failed",
            type: "invoice.payment_failed",
            data: { object: invoice },
          })
        ).status,
        200,
      );
      f.raw.exec("UPDATE community_verifications SET expires_at='2100-01-01'");
      const clock = t.mock.method(Date, "now", () => f.end * 1000 + 999);
      assert.equal((await f.api.getMembership(f.account)).active, true);
      clock.mock.mockImplementation(() => f.end * 1000 + 1000);
      assert.equal((await f.api.getMembership(f.account)).active, false);
      clock.mock.restore();
      f.sub.status = finalStatus;
      assert.equal(
        (await f.deliver({ ...f.event, id: "evt_End", created: f.event.created + 1 })).status,
        200,
      );
      assert.equal((await f.api.getMembership(f.account)).active, false);
    },
  );
}

test("partial refunds and full refunds of older payments record only the receipt", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.deliver()).status, 200);
  const charge = f.sub.latest_invoice.charge;
  f.fetch.mock.mockImplementation(async (url) => {
    if (new URL(url).pathname === "/v1/invoices")
      return Response.json({ data: [{ ...f.sub.latest_invoice, id: "in_new" }], has_more: false });
    assert.equal(new URL(url).pathname, "/v1/charges/ch_fixture");
    return Response.json(charge);
  });
  charge.amount_refunded = 1;
  const refund = {
    ...f.event,
    id: "evt_Part",
    type: "refund.updated",
    data: {
      object: {
        id: "re_test",
        object: "refund",
        livemode: false,
        status: "succeeded",
        charge: charge.id,
        payment_intent: charge.payment_intent,
        amount: 1,
      },
    },
  };
  assert.equal((await f.deliver(refund)).status, 200);
  assert.equal((await f.api.getMembership(f.account)).active, true);
  f.raw.exec(
    "INSERT INTO membership_payments SELECT 'ch_new','pi_new','in_new','2099-01-01',amount,stripe_subscription_id,account_user_id FROM membership_payments",
  );
  charge.amount_refunded = 1234;
  assert.equal((await f.deliver({ ...refund, id: "evt_Old" })).status, 200);
  assert.equal((await f.api.getMembership(f.account)).active, true);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM membership_events").get().n, 3);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM membership_reversals").get().n, 0);
});

test("the yearly plan checks out at $49.99 a year and the monthly plan at $4.99 a month", async (t) => {
  const f = await fixture(t, { priceConfigured: true });
  const month = f.sub.items.data[0].price;
  const year = {
    ...month,
    id: "price_yearly",
    lookup_key: "tngo_membership_annual",
    unit_amount: 4999,
    recurring: { interval: "year", interval_count: 1 },
  };
  const catalogue = { tngo_membership: month, tngo_membership_annual: year };
  const created = [];
  f.fetch.mock.mockImplementation(async (url, init) => {
    const target = new URL(url);
    if (target.pathname === "/v1/prices")
      return Response.json({
        data: [catalogue[target.searchParams.get("lookup_keys[]")]],
        has_more: false,
      });
    assert.equal(target.pathname, "/v1/checkout/sessions");
    created.push(init.body);
    return Response.json({
      id: "cs_test_yearly",
      object: "checkout.session",
      mode: "subscription",
      client_reference_id: f.account,
      status: "open",
      livemode: false,
      url: "https://checkout.stripe.com/c/pay/cs_test_yearly",
    });
  });
  assert.equal((await f.checkout({ plan: "lifetime" })).status, 400);
  assert.equal((await f.checkout({ plan: 12 })).status, 400);
  assert.equal(f.fetch.mock.callCount(), 0);
  const response = await f.checkout({ plan: "year" });
  assert.equal(response.status, 200);
  assert.equal(created[0].get("line_items[0][price]"), "price_yearly");
  assert.equal(created[0].get("metadata[tngo_plan_interval]"), "year");
  assert.equal(created[0].get("subscription_data[metadata][tngo_plan_id]"), "tngo_membership");
  assert.equal(created[0].get("subscription_data[metadata][tngo_plan_interval]"), "year");
});

test("a Stripe price that differs from the advertised plan is refused", async (t) => {
  for (const change of [
    { unit_amount: 999 },
    { currency: "eur" },
    { recurring: { interval: "year", interval_count: 1 } },
    { recurring: { interval: "month", interval_count: 3 } },
  ]) {
    const f = await fixture(t, { priceConfigured: true });
    const price = { ...f.sub.items.data[0].price, ...change };
    f.fetch.mock.mockImplementation(async (url) => {
      assert.equal(new URL(url).pathname, "/v1/prices");
      return Response.json({ data: [price], has_more: false });
    });
    assert.equal((await f.checkout({})).status, 503, JSON.stringify(change));
    assert.equal(f.fetch.mock.callCount(), 1);
  }
});

test("switching plan closes the open checkout before a new one starts", async (t) => {
  const f = await fixture(t, { priceConfigured: true });
  const month = f.sub.items.data[0].price;
  const year = {
    ...month,
    id: "price_yearly",
    lookup_key: "tngo_membership_annual",
    unit_amount: 4999,
    recurring: { interval: "year", interval_count: 1 },
  };
  const sessions = new Map();
  const expired = [];
  f.fetch.mock.mockImplementation(async (url, init) => {
    const target = new URL(url);
    if (target.pathname === "/v1/prices")
      return Response.json({
        data: [target.searchParams.get("lookup_keys[]") === "tngo_membership" ? month : year],
        has_more: false,
      });
    if (target.pathname === "/v1/checkout/sessions") {
      const id = "cs_test_" + (sessions.size + 1);
      sessions.set(id, {
        id,
        object: "checkout.session",
        mode: "subscription",
        client_reference_id: f.account,
        livemode: false,
        status: "open",
        subscription: null,
        metadata: { tngo_plan_interval: init.body.get("metadata[tngo_plan_interval]") },
        url: "https://checkout.stripe.com/c/pay/" + id,
      });
      return Response.json(sessions.get(id));
    }
    const [, , , , id, action] = target.pathname.split("/");
    const session = sessions.get(id);
    assert.ok(session);
    if (action === "expire") {
      assert.equal(init.method, "POST");
      expired.push(id);
      session.status = "expired";
      session.url = null;
    }
    return Response.json(session);
  });
  const monthly = await (await f.checkout({})).json();
  assert.equal(monthly.url, "https://checkout.stripe.com/c/pay/cs_test_1");
  assert.equal((await (await f.checkout({ plan: "month" })).json()).url, monthly.url);
  assert.equal(sessions.size, 1);
  const yearly = await (await f.checkout({ plan: "year" })).json();
  assert.deepEqual(expired, ["cs_test_1"]);
  assert.equal(yearly.url, "https://checkout.stripe.com/c/pay/cs_test_2");
  assert.equal(sessions.get("cs_test_2").metadata.tngo_plan_interval, "year");
});

test("a paid yearly subscription activates the same membership", async (t) => {
  const f = await fixture(t);
  Object.assign(f.sub.items.data[0].price, {
    id: "price_yearly",
    lookup_key: "tngo_membership_annual",
  });
  f.sub.latest_invoice.lines.data[0].price.id = "price_yearly";
  assert.equal((await f.deliver()).status, 200);
  assert.equal((await f.api.getMembership(f.account)).active, true);
  f.sub.items.data[0].price.lookup_key = "someone_elses_plan";
  assert.ok((await f.deliver({ ...f.event, id: "evt_Foreign" })).status >= 400);
});

test("membership checkout is by invitation only", async (t) => {
  const f = await fixture(t, { priceConfigured: true });
  const stranger = { accountUserId: "clerk:stranger", email: "stranger@fixture.test" };
  const refused = await f.checkout({}, "https://tngo.tv", stranger);
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), {
    code: "INVITATION_REQUIRED",
    message: "TNGO membership is by invitation only.",
  });
  // The invitation must belong to this account and this email.
  const borrowed = await f.checkout({}, "https://tngo.tv", {
    ...stranger,
    email: "member@fixture.test",
  });
  assert.equal(borrowed.status, 403);
  assert.equal(f.fetch.mock.callCount(), 0);
});
