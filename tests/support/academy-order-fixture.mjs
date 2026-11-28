import { loadSplitRoute } from "./split-route-fixture.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load } from "../helpers/studios-fixture.mjs";
import { seedPublishedPaidCourseWithCommerce } from "./academy-commerce-fixture.mjs";

export { load };

/** Real migrated native commerce; only webhook signature/provider reads are stubbed. */
export async function createNativeOrderFixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys = ON");
  const root = new URL("../../drizzle/", import.meta.url);
  for (const file of (await readdir(root)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort()) {
    raw.exec(await readFile(new URL(file, root), "utf8"));
  }
  seedPublishedPaidCourseWithCommerce(raw);
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { success: true, results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    withSession: () => db,
    async batch(statements) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.run());
        raw.exec("COMMIT");
        return result;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const sourceModule = await load("lib/server/academy-order-source.ts", cryptoHelpers);
  const source = sourceModule.createCommittedAcademyOrderSource({ db });
  const objects = new Map();
  let sequence = 0;
  const retrieveStripeTestObject = async (path) => {
    const object = objects.get(path.split("/").at(-1).split("?")[0]);
    assert.ok(object, "Unknown provider object");
    return structuredClone(object);
  };
  // The webhook first offers every event to the D1 Academy checkout handler (real module).
  const academyD1 = await load("lib/server/academy-d1.ts", {
    getD1: () => db,
    AcademyLearnerInputError: class AcademyLearnerInputError extends Error {},
  });
  const academyD1Checkout = await load("lib/server/academy-d1-checkout.ts", {
    ...cryptoHelpers,
    ...academyD1,
    env: {},
    getD1: () => db,
    requireStripeTestApiKey: () => "local-only",
    accountSiteOrigin: () => "https://tngo.tv",
    retrieveStripeTestObject,
  });
  const webhook = await loadSplitRoute(
    "app/api/webhooks/stripe-academy/route.ts",
    "lib/server/stripe-webhook",
    {
      ...cryptoHelpers,
      getD1: () => db,
      fulfilD1PaymentEvent: academyD1Checkout.fulfilD1PaymentEvent,
      processCreatorSubscriptionWebhook: async () => null,
      apiError: (code, message, status) => Response.json({ error: { code, message } }, { status }),
      requireStripeTestWebhookSecret: () => "local-only",
      verifyStripeTestWebhook: async () => true,
      retrieveStripeTestObject,
      StripeAcademyError: class StripeAcademyError extends Error {},
    },
  );
  const order = (id) => raw.prepare("SELECT * FROM academy_checkout_orders WHERE id = ?").get(id);
  async function createOrder(options = {}) {
    const suffix = String(++sequence);
    const id = options.id ?? `academy_checkout_fixture_${suffix}`;
    const account = options.accountUserId ?? `clerk:fixture_${suffix}`;
    const email = `learner${suffix}@fixture.test`;
    const original = {
      version: 1,
      organizationId: "org_tngo",
      courseId: "stripe_paid_course",
      courseSlug: "stripe-paid-course",
      courseTitle: "Stripe Paid Course",
      accountUserId: account,
      userEmail: email,
      provider: "stripe",
      mode: "test",
      priceMinor: 2500,
      currency: "USD",
      commerceVersion: 1,
    };
    raw
      .prepare(
        `INSERT INTO academy_checkout_orders
      (id, organization_id, course_id, account_user_id, user_email, price_minor,
       create_idempotency_key, create_request_sha256)
      VALUES (?, 'org_tngo', 'stripe_paid_course', ?, ?, 2500, ?, ?)`,
      )
      .run(
        id,
        account,
        email,
        `create-${suffix}`,
        await cryptoHelpers.sha256Hex(JSON.stringify(original)),
      );
    if (options.status !== "creating") {
      raw
        .prepare(
          `UPDATE academy_checkout_orders SET status = 'open',
        stripe_checkout_session_id = ?, checkout_url = ?, version = version + 1,
        updated_at = ? WHERE id = ?`,
        )
        .run(
          `cs_test_fixture${suffix}`,
          `https://checkout.stripe.com/c/pay/fixture${suffix}`,
          new Date().toISOString(),
          id,
        );
    }
    return order(id);
  }
  async function dispatch(type, providerObject, expectedStatus = "applied") {
    objects.set(providerObject.id, structuredClone(providerObject));
    const eventId = `evt_fixture${++sequence}`;
    const response = await webhook.POST(
      new Request("https://fixture.test/api/webhooks/stripe-academy", {
        method: "POST",
        headers: { "stripe-signature": "fixture", "content-type": "application/json" },
        body: JSON.stringify({
          object: "event",
          id: eventId,
          type,
          livemode: false,
          created: Math.floor(Date.now() / 1000),
          data: { object: { id: providerObject.id } },
        }),
      }),
    );
    const receipt = await response.json();
    assert.equal(response.status, 200, JSON.stringify(receipt));
    assert.equal(receipt.status, expectedStatus, JSON.stringify(receipt));
    return receipt;
  }
  async function pay(id) {
    const row = order(id);
    return dispatch("checkout.session.completed", {
      id: row.stripe_checkout_session_id,
      object: "checkout.session",
      livemode: false,
      mode: "payment",
      status: "complete",
      payment_status: "paid",
      client_reference_id: row.id,
      metadata: {
        academy_order_id: row.id,
        academy_course_id: row.course_id,
        academy_account_user_id: row.account_user_id,
      },
      amount_total: row.price_minor,
      currency: "usd",
      payment_intent: `pi_fixture${++sequence}`,
    });
  }
  async function refund(id, amount, refundId, expectedStatus = "applied") {
    const row = order(id);
    return dispatch(
      "refund.created",
      {
        id: refundId ?? `re_fixture${++sequence}`,
        object: "refund",
        status: "succeeded",
        amount: amount ?? row.price_minor,
        currency: "usd",
        payment_intent: row.stripe_payment_intent_id,
      },
      expectedStatus,
    );
  }
  async function dispute(id, status = "needs_response") {
    const row = order(id);
    return dispatch(
      status === "needs_response" ? "charge.dispute.created" : "charge.dispute.closed",
      {
        id: `dp_fixture${++sequence}`,
        object: "dispute",
        livemode: false,
        status,
        amount: row.price_minor,
        currency: "usd",
        payment_intent: row.stripe_payment_intent_id,
        charge: `ch_fixture${++sequence}`,
      },
    );
  }
  const snapshotNative = () =>
    Object.fromEntries(
      [
        "academy_checkout_orders",
        "academy_payment_events",
        "academy_entitlements",
        "academy_enrollments",
        "audit_events",
      ].map((table) => [table, raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
    );
  return {
    raw,
    db,
    createOrder,
    pay,
    refund,
    dispute,
    order,
    snapshotNative,
    source,
    sourceModule,
    cryptoHelpers,
  };
}
