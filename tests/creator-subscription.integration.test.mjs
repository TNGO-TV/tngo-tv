import assert from "node:assert/strict";
import test from "node:test";
import { creatorSubscriptionFixture } from "./support/creator-subscription-fixture.mjs";

test("Creator checkout is fixed at USD100 monthly, isolated by verified subject and idempotent across concurrent request keys", async (t) => {
  const f = await creatorSubscriptionFixture(t);
  const [a, b] = await Promise.all([
    f.start(),
    f.start({ ...f.startInput, requestId: "creator-request-fixture-002" }),
  ]);
  const one = await f.body(a),
    two = await f.body(b);
  assert.equal(one.subscriptionId, two.subscriptionId);
  assert.equal(one.checkoutUrl, two.checkoutUrl);
  assert.deepEqual(f.providerCounts(), { creates: 1, cancels: 0 });
  assert.equal(f.counts().subscriptions, 1);
  assert.equal(f.counts().receipts, 1);
  const before = await f.state();
  assert.equal(before.subscriptions[0].status, "checkout_open");
  assert.equal(before.canStart, false);
  assert.equal(before.priceMinor, 10000);
  assert.equal(before.instructorMonthlyFeeMinor, 0);
  assert.equal(before.instructorDataRateMinor, null);
  assert.equal(JSON.stringify(before).includes("cus_"), false);
});

test("disabled or live configuration and non-Creator membership cannot create recurring charges", async (t) => {
  const f = await creatorSubscriptionFixture(t);
  f.env.STRIPE_TEST_CHECKOUT_ENABLED = "false";
  assert.equal((await f.start()).status, 503);
  f.env.STRIPE_TEST_CHECKOUT_ENABLED = "true";
  f.env.STRIPE_TEST_SECRET_KEY = "sk_live_forbidden_fixture";
  assert.equal((await f.start()).status, 503);
  f.env.STRIPE_TEST_SECRET_KEY = "sk_test_creator_fixture";
  f.raw.prepare("UPDATE channels SET channel_type='instructor' WHERE id=?").run(f.channelId);
  assert.equal((await f.start()).status, 403);
  const state = await f.state();
  assert.equal(state.eligible, false);
  assert.equal(state.instructorMonthlyFeeMinor, 0);
  assert.equal(f.calls.length, 0);
  assert.equal(f.counts().subscriptions, 0);
});

test("request and account boundaries reject browser identity spoofing, plan manipulation, cross-origin actions and oversized JSON", async (t) => {
  const f = await creatorSubscriptionFixture(t);
  assert.equal((await f.routes.account.POST(f.request(f.startInput))).status, 401);
  for (const extra of [
    { amountMinor: 1 },
    { companyId: 3 },
    { accountUserId: "trigger:user_other" },
    { planId: "instructor" },
  ])
    assert.equal((await f.start({ ...f.startInput, ...extra })).status, 400);
  assert.equal((await f.start({ ...f.startInput, acceptedTerms: "other" })).status, 400);
  assert.equal(
    (await f.asUser(() => f.routes.account.POST(f.request(f.startInput, "https://evil.test"))))
      .status,
    403,
  );
  assert.equal(
    (
      await f.asUser(() =>
        f.routes.account.GET(f.request(undefined, "https://tngo.tv", "?accountUserId=other")),
      )
    ).status,
    400,
  );
  assert.equal((await f.start({ padding: "x".repeat(3000) })).status, 413);
  const other = { ...f.user, accountUserId: "trigger:user_other" };
  assert.equal(
    (await f.as(other, () => f.routes.account.POST(f.request(f.startInput)))).status,
    403,
  );
  assert.equal(f.calls.length, 0);
  assert.equal(f.counts().subscriptions, 0);
});

test("uncertain checkout creation reuses the exact provider key and holds attempts past the provider retention window", async (t) => {
  const f = await creatorSubscriptionFixture(t);
  f.control.loseCheckoutReply = true;
  assert.equal((await f.start()).status, 503);
  assert.equal(f.counts().subscriptions, 1);
  const value = await f.body(
    await f.start({ ...f.startInput, requestId: "another-request-after-timeout" }),
  );
  assert.ok(value.checkoutUrl);
  assert.equal(f.providerCounts().creates, 1);
  const row = f.raw.prepare("SELECT * FROM creator_subscriptions").get();
  assert.equal(row.status, "checkout_open");
  await t.test("old uncertain attempt cannot issue a second create", async (t) => {
    const other = await creatorSubscriptionFixture(t);
    other.control.loseCheckoutReply = true;
    assert.equal((await other.start()).status, 503);
    const at = Date.now();
    t.mock.method(Date, "now", () => at + 24 * 3600000);
    assert.equal((await other.start()).status, 409);
    assert.equal(other.providerCounts().creates, 1);
  });
});

test("signed checkout completion verifies subscription, invoice, payment and charge before billing is active", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    started = await f.body(await f.start()),
    remote = f.complete(started.subscriptionId);
  const created = Math.floor(Date.now() / 1000),
    options = { eventId: "evt_creatorPaidOnce", created };
  const first = await f.body(
    await f.notify("checkout.session.completed", remote.checkout, options),
  );
  assert.equal(first.accepted, true);
  assert.equal(first.replayed, false);
  const second = await f.body(
    await f.notify("checkout.session.completed", remote.checkout, options),
  );
  assert.equal(second.replayed, true);
  assert.deepEqual(f.counts(), { subscriptions: 1, invoices: 1, events: 1, receipts: 2 });
  const data = await f.state(),
    sub = data.subscriptions[0];
  assert.equal(sub.status, "active");
  assert.equal(sub.invoices[0].paidMinor, 10000);
  const receipt = JSON.parse(
    f.raw.prepare("SELECT payload_json FROM audit_events WHERE id LIKE 'creator_event_%'").get()
      .payload_json,
  );
  assert.equal(receipt.allocation.platformMinor, 1800);
  assert.equal(receipt.allocation.participantMinor, 8200);
  assert.equal(receipt.accountingAuthority, "tngo");
  assert.equal(receipt.remotePosting, "not_requested");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_d1_checkouts").get().n, 0);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM enrolments").get().n, 0);
  const other = await f.as({ ...f.user, accountUserId: "trigger:user_other" }, () =>
    f.deps.getCreatorSubscriptionBilling(f.db, { ...f.user, accountUserId: "trigger:user_other" }),
  );
  assert.deepEqual(other.subscriptions, []);
});

test("signature and test-mode validation happen before subscription provider reads or writes", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    remote = f.complete(s.subscriptionId),
    before = f.calls.length;
  assert.equal(
    (await f.notify("invoice.paid", remote.invoice, { validSignature: false })).status,
    401,
  );
  assert.equal((await f.notify("invoice.paid", remote.invoice, { live: true })).status, 400);
  assert.equal(f.calls.length, before);
  assert.equal(f.counts().events, 0);
});

test("foreign metadata, wrong invoice money and mismatched payment evidence fail without activation", async (t) => {
  for (const [name, mutate] of [
    ["foreign company", (r) => (r.sub.metadata.tngo_company_id = "3")],
    ["foreign account", (r) => (r.sub.metadata.tngo_account_user_id = "trigger:user_other")],
    ["wrong recurrence", (r) => (r.sub.items.data[0].price.recurring.interval = "year")],
    ["invoice currency", (r) => (r.invoice.currency = "zar")],
    ["invoice price", (r) => (r.invoice.total = 9999)],
    ["wrong service period", (r) => (r.invoice.lines.data[0].period.end -= 1)],
    ["foreign customer", (r) => (r.charge.customer = "cus_other")],
    ["wrong charge", (r) => (r.pi.latest_charge = "ch_notowned")],
    ["live provider", (r) => (r.sub.livemode = true)],
  ])
    await t.test(name, async (t) => {
      const f = await creatorSubscriptionFixture(t),
        s = await f.body(await f.start()),
        r = f.complete(s.subscriptionId);
      mutate(r);
      assert.ok((await f.notify("invoice.paid", r.invoice)).status >= 500);
      assert.equal(f.counts().events, 0);
      assert.equal(f.counts().invoices, 0);
      assert.equal((await f.state()).subscriptions[0].status, "checkout_open");
    });
});

test("failed invoice then recovery updates the same invoice, and delayed failure cannot undo current paid proof", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId, { paid: false });
  await f.body(await f.notify("invoice.payment_failed", r.invoice));
  let data = await f.state();
  assert.equal(data.subscriptions[0].status, "past_due");
  assert.equal(data.subscriptions[0].invoices[0].paidMinor, 0);
  r.invoice.status = "paid";
  r.invoice.amount_paid = 10000;
  r.invoice.amount_remaining = 0;
  r.sub.status = "active";
  r.checkout.payment_status = "paid";
  await f.body(await f.notify("invoice.paid", r.invoice));
  assert.equal((await f.state()).subscriptions[0].status, "active");
  assert.equal(f.counts().invoices, 1);
  await f.body(
    await f.notify("invoice.payment_failed", { ...r.invoice, status: "open", amount_paid: 0 }),
  );
  assert.equal((await f.state()).subscriptions[0].status, "active");
});

test("partial and full refunds reconcile cumulatively and delayed paid events cannot revive refunded value", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  await f.body(await f.notify("invoice.paid", r.invoice));
  r.charge.amount_refunded = 2500;
  await f.body(await f.notify("charge.refunded", r.charge));
  let state = await f.state();
  assert.equal(state.subscriptions[0].invoices[0].status, "partially_refunded");
  let receipts = f.raw
    .prepare("SELECT payload_json FROM audit_events WHERE id LIKE 'creator_event_%'")
    .all()
    .map((r) => JSON.parse(r.payload_json));
  assert.ok(
    receipts.some(
      (r) => r.allocation.platformMinor === 1350 && r.allocation.participantMinor === 6150,
    ),
  );
  r.charge.amount_refunded = 10000;
  await f.body(await f.notify("charge.refunded", r.charge));
  state = await f.state();
  assert.equal(state.subscriptions[0].status, "payment_refunded");
  await f.body(await f.notify("invoice.paid", r.invoice));
  state = await f.state();
  assert.equal(state.subscriptions[0].status, "payment_refunded");
  assert.equal(state.subscriptions[0].invoices[0].refundedMinor, 10000);
  receipts = f.raw
    .prepare("SELECT payload_json FROM audit_events WHERE id LIKE 'creator_event_%'")
    .all()
    .map((r) => JSON.parse(r.payload_json));
  assert.ok(
    receipts.some((r) => r.allocation.platformMinor === 0 && r.allocation.participantMinor === 0),
  );
});

test("cancellation survives an uncertain acknowledgement and remains bound to the owning account", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  await f.body(await f.notify("invoice.paid", r.invoice));
  const other = { ...f.user, accountUserId: "trigger:user_other" },
    before = f.calls.length;
  assert.equal(
    (
      await f.as(other, () =>
        f.routes.account.POST(f.request({ action: "cancel", subscriptionId: s.subscriptionId })),
      )
    ).status,
    404,
  );
  assert.equal(f.calls.length, before);
  f.control.loseCancelReply = true;
  assert.equal((await f.action("cancel", s.subscriptionId)).status, 503);
  let state = await f.state();
  assert.equal(state.subscriptions[0].cancellation, "pending");
  assert.equal(state.subscriptions[0].cancelAtPeriodEnd, false);
  // Revocation cannot prevent the same subject from stopping their existing recurring billing.
  f.raw
    .prepare(
      "UPDATE channel_memberships SET status='revoked',revoked_by='owner@fixture.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='Fixture revocation' WHERE id='creator_subscription_member'",
    )
    .run();
  await f.body(await f.action("cancel", s.subscriptionId));
  state = await f.state();
  assert.equal(state.subscriptions[0].cancelAtPeriodEnd, true);
  assert.equal(state.subscriptions[0].cancellation, "confirmed");
  assert.equal(f.providerCounts().cancels, 1);
  assert.equal(state.subscriptions[0].status, "active");
  assert.equal((await f.start()).status, 403);
});

test("canceled subscriptions cannot be revived by stale events and preserve previous invoice history", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId),
    at = Math.floor(Date.now() / 1000);
  await f.body(await f.notify("invoice.paid", r.invoice, { created: at }));
  r.sub.status = "canceled";
  await f.body(await f.notify("customer.subscription.deleted", r.sub, { created: at + 1 }));
  assert.equal((await f.state()).subscriptions[0].status, "canceled");
  r.sub.status = "active";
  await f.body(await f.notify("customer.subscription.updated", r.sub, { created: at }));
  assert.equal((await f.state()).subscriptions[0].status, "canceled");
  const second = await f.body(
    await f.start({ ...f.startInput, requestId: "creator-after-cancellation-002" }),
  );
  assert.notEqual(second.subscriptionId, s.subscriptionId);
  assert.equal(f.providerCounts().creates, 2);
  assert.equal((await f.state()).subscriptions.length, 2);
  assert.equal(f.counts().invoices, 1);
});

test("missing outbox and lost post-commit acknowledgements preserve atomic invoice and subscription evidence", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  f.control.skipOutbox = true;
  assert.equal(
    (await f.notify("invoice.paid", r.invoice, { eventId: "evt_creatorAtomic" })).status,
    503,
  );
  assert.equal(f.counts().events, 0);
  assert.equal(f.counts().invoices, 0);
  assert.equal((await f.state()).subscriptions[0].status, "checkout_open");
  f.control.skipOutbox = false;
  f.control.failAfterCommit = true;
  const saved = await f.body(
    await f.notify("invoice.paid", r.invoice, { eventId: "evt_creatorAtomic" }),
  );
  assert.equal(saved.replayed, true);
  assert.equal(f.counts().invoices, 1);
  assert.equal(f.counts().events, 1);
});

test("SQL constraints retain fixed price, company, subject, invoice identity and append-only evidence", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  await f.body(await f.notify("invoice.paid", r.invoice));
  for (const sql of [
    "UPDATE creator_subscriptions SET company_id=3,version=version+1",
    "UPDATE creator_subscriptions SET price_minor=1,version=version+1",
    "UPDATE creator_subscriptions SET account_user_id='trigger:user_other',version=version+1",
    "UPDATE creator_subscription_invoices SET refunded_minor=10001,version=version+1",
    "DELETE FROM creator_subscription_events",
    "DELETE FROM creator_subscriptions",
  ])
    assert.throws(() => f.raw.exec(sql));
});

test("existing Creator editor memberships can subscribe, while viewers cannot", async (t) => {
  const editor = await creatorSubscriptionFixture(t, { role: "brand_editor" });
  assert.equal((await editor.start()).status, 200);
  await t.test("viewer", async (t) => {
    const viewer = await creatorSubscriptionFixture(t, { role: "brand_viewer" });
    assert.equal((await viewer.start()).status, 403);
    assert.equal(viewer.calls.length, 0);
  });
});

test("signed checkout expiry permits a new attempt without erasing the original receipt", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start());
  const row = f.raw.prepare("SELECT * FROM creator_subscriptions WHERE id=?").get(s.subscriptionId);
  const checkout = f.provider.get("/v1/checkout/sessions/" + row.stripe_checkout_session_id);
  checkout.status = "expired";
  checkout.url = null;
  await f.body(await f.notify("checkout.session.expired", checkout));
  assert.equal((await f.state()).subscriptions[0].status, "checkout_expired");
  const next = await f.body(
    await f.start({ ...f.startInput, requestId: "creator-after-expiry-0002" }),
  );
  assert.notEqual(next.subscriptionId, s.subscriptionId);
  assert.equal(f.counts().subscriptions, 2);
});

test("monthly renewal creates a distinct invoice and preserves the original paid period", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    first = f.complete(s.subscriptionId);
  await f.body(await f.notify("invoice.paid", first.invoice));
  const at = Date.now();
  t.mock.method(Date, "now", () => at + 30 * 86400000);
  const renewal = f.complete(s.subscriptionId);
  // The service period moved because the provider's authoritative clock advanced.
  renewal.invoice.billing_reason = "subscription_cycle";
  renewal.invoice.id = "in_creatorrenewal";
  renewal.sub.latest_invoice = renewal.invoice.id;
  renewal.payments.data[0].invoice = renewal.invoice.id;
  renewal.payments.data[0].payment.payment_intent = "pi_creatorrenewal";
  renewal.pi.id = "pi_creatorrenewal";
  renewal.pi.latest_charge = "ch_creatorrenewal";
  renewal.charge.id = "ch_creatorrenewal";
  renewal.charge.payment_intent = renewal.pi.id;
  f.provider.set("/v1/invoices/" + renewal.invoice.id, renewal.invoice);
  f.provider.set(
    "/v1/invoice_payments?invoice=" + renewal.invoice.id + "&limit=10&status=paid",
    renewal.payments,
  );
  f.provider.set("/v1/payment_intents/" + renewal.pi.id, renewal.pi);
  f.provider.set("/v1/charges/" + renewal.charge.id, renewal.charge);
  await f.body(await f.notify("invoice.paid", renewal.invoice));
  const state = await f.state();
  assert.equal(state.subscriptions[0].status, "active");
  assert.equal(state.subscriptions[0].invoices.length, 2);
  assert.equal(f.counts().invoices, 2);
});

test("disputed recurring payments remain held and forged replays cannot alter committed receipts", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  const at = Math.floor(Date.now() / 1000),
    eventId = "evt_creatorIntegrity";
  await f.body(await f.notify("invoice.paid", r.invoice, { eventId, created: at }));
  assert.equal(
    (await f.notify("invoice.paid", { ...r.invoice, amount_total: 1 }, { eventId, created: at }))
      .status,
    503,
  );
  r.charge.disputed = true;
  await f.body(
    await f.notify("charge.dispute.created", {
      id: "dp_creator1",
      object: "dispute",
      charge: r.charge.id,
    }),
  );
  assert.equal((await f.state()).subscriptions[0].status, "payment_disputed");
  const ledger = f.raw
    .prepare("SELECT payload_json FROM audit_events WHERE id LIKE 'creator_event_%'")
    .all()
    .map((r) => JSON.parse(r.payload_json));
  assert.ok(ledger.some((r) => r.settlement === "held"));
});

test("lost cancellation evidence never replays as a confirmed paired accounting receipt", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  const at = Math.floor(Date.now() / 1000),
    eventId = "evt_creatorMissingReceipt";
  await f.body(await f.notify("invoice.paid", r.invoice, { eventId, created: at }));
  f.raw.exec("DROP TRIGGER IF EXISTS audit_events_no_delete");
  f.raw.prepare("DELETE FROM audit_events WHERE id LIKE 'creator_event_%'").run();
  assert.equal((await f.notify("invoice.paid", r.invoice, { eventId, created: at })).status, 503);
});

test("preview and unrelated invoice events cannot trigger recurring provider operations", async (t) => {
  const f = await creatorSubscriptionFixture(t);
  const response = await f.notify("invoice.upcoming", {
    id: "upcoming_in_preview",
    object: "invoice",
  });
  assert.equal(response.status, 200);
  assert.equal(f.calls.length, 0);
  assert.equal(f.counts().subscriptions, 0);
  assert.equal(f.counts().events, 0);
});

test("invoice lookup outages cannot prevent confirmation of a valid account-owned cancellation", async (t) => {
  const f = await creatorSubscriptionFixture(t),
    s = await f.body(await f.start()),
    r = f.complete(s.subscriptionId);
  await f.body(await f.notify("invoice.paid", r.invoice));
  f.control.failProviderPaths.add("/v1/invoices/" + r.invoice.id);
  f.control.failProviderPaths.add(
    "/v1/invoice_payments?invoice=" + r.invoice.id + "&limit=10&status=paid",
  );
  await f.body(await f.action("cancel", s.subscriptionId));
  const state = await f.state();
  assert.equal(state.subscriptions[0].cancellation, "confirmed");
  assert.equal(state.subscriptions[0].cancelAtPeriodEnd, true);
  assert.equal(state.subscriptions[0].invoices[0].paidMinor, 10000);
});
