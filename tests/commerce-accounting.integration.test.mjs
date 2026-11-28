import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";
import { createNativeOrderFixture, load } from "./support/academy-order-fixture.mjs";

const owner = "owner@commerce.test",
  ownerId = "clerk:user_commerceowner";
async function fixture(t) {
  const f = await createNativeOrderFixture(t);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES ('commerce_owner','org_tngo',?,'owner','active')",
    )
    .run(owner);
  const control = { beforeBatch: null, failAt: -1, skipAt: -1, commitThenThrow: false };
  let tail = Promise.resolve();
  const db = {
    ...f.db,
    withSession: () => db,
    batch(statements) {
      const pending = tail.then(async () => {
        const hook = control.beforeBatch;
        control.beforeBatch = null;
        if (hook) await hook();
        f.raw.exec("BEGIN IMMEDIATE");
        try {
          const results = [];
          for (let i = 0; i < statements.length; i++) {
            if (i === control.failAt) throw new Error("Synthetic storage failure");
            results.push(
              i === control.skipAt ? { meta: { changes: 0 } } : await statements[i].run(),
            );
          }
          f.raw.exec("COMMIT");
          if (control.commitThenThrow) {
            control.commitThenThrow = false;
            throw new Error("Synthetic acknowledgement timeout");
          }
          return results;
        } catch (error) {
          if (f.raw.isTransaction) f.raw.exec("ROLLBACK");
          throw error;
        }
      });
      tail = pending.catch(() => {});
      return pending;
    },
  };
  const dependencies = {
    AsyncLocalStorage,
    getD1: () => db,
    ...f.cryptoHelpers,
    ...f.sourceModule,
  };
  for (const file of [
    "lib/domain/commerce-policy.ts",
    "lib/server/customer-context.ts",
    "lib/server/request.ts",
    "lib/server/studio.ts",
    "lib/server/json-body.ts",
    "lib/server/commerce-accounting.ts",
    "lib/server/customer-billing.ts",
  ])
    Object.assign(dependencies, await load(file, dependencies));
  const route = await load("app/api/studio/commerce/route.ts", dependencies);
  const billingRoute = await load("app/api/account/billing/route.ts", dependencies);
  const asOwner = (callback) =>
    dependencies.withCustomerContext(
      {
        user: { email: owner, accountUserId: ownerId },
        clerkSessionPresent: true,
        canUseOwnerMembership: true,
      },
      callback,
    );
  const asUser = (id, callback) =>
    dependencies.withCustomerContext(
      { user: { email: "same@example.test", accountUserId: id }, clerkSessionPresent: true },
      callback,
    );
  const dashboard = () =>
    asOwner(() => dependencies.getCommerceAccountingDashboard(db, owner, ownerId));
  const input = async (id) => {
    const data = await dashboard(),
      item = data.orders.find((item) => item.orderId === id);
    assert.ok(item);
    return {
      action: "prepare",
      orderId: id,
      sourceVersion: item.sourceVersion,
      sourceSha256: item.sourceSha256,
      preparationScope: data.preparationScope,
    };
  };
  const prepare = (value) =>
    asOwner(() => dependencies.prepareCommerceAccounting(db, value, owner, ownerId));
  const counts = () => ({
    audit: f.raw
      .prepare("SELECT count(*) AS n FROM audit_events WHERE action='commerce.accounting.prepared'")
      .get().n,
    outbox: f.raw
      .prepare(
        "SELECT count(*) AS n FROM outbox_events WHERE topic='tngo.accounting.prepare.inactive'",
      )
      .get().n,
  });
  return {
    ...f,
    db,
    dependencies,
    control,
    route,
    billingRoute,
    asOwner,
    asUser,
    dashboard,
    input,
    prepare,
    counts,
  };
}
const req = (method, value, origin = "https://tngo.tv") =>
  new Request("https://tngo.tv/api/studio/commerce", {
    method,
    headers: { origin, "content-type": "application/json" },
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
  });

test("committed order produces one idempotent 18% receipt with matched audit/outbox and no payment mutations", async (t) => {
  const f = await fixture(t),
    order = await f.createOrder();
  await f.pay(order.id);
  const nativeBefore = f.snapshotNative();
  delete nativeBefore.audit_events;
  const input = await f.input(order.id);
  const results = await Promise.all([f.prepare(input), f.prepare(input)]);
  assert.equal(results.filter((result) => !result.replayed).length, 1);
  assert.deepEqual(f.counts(), { audit: 1, outbox: 1 });
  const receipt = results[0].receipt;
  assert.equal(receipt.allocation.platformMinor, 450);
  assert.equal(receipt.allocation.participantMinor, 2050);
  assert.equal(receipt.settlement, "unreleased");
  assert.equal(receipt.remotePosting, "not_requested");
  assert.equal(receipt.companyId, 1);
  const row = f.raw
    .prepare(
      "SELECT a.payload_json=audit.payload_json AS identical FROM outbox_events a JOIN audit_events audit ON audit.id=a.id WHERE a.id=?",
    )
    .get(receipt.id);
  assert.equal(row.identical, 1);
  const nativeAfter = f.snapshotNative();
  delete nativeAfter.audit_events;
  assert.deepEqual(nativeAfter, nativeBefore);
});

test("full refund and disputes append new snapshots without posting or reviving access", async (t) => {
  for (const lifecycle of ["refund", "dispute"])
    await t.test(lifecycle, async (t) => {
      const f = await fixture(t),
        order = await f.createOrder();
      await f.pay(order.id);
      const paid = await f.prepare(await f.input(order.id));
      await f[lifecycle](order.id);
      const changed = await f.prepare(await f.input(order.id));
      assert.notEqual(changed.receipt.id, paid.receipt.id);
      assert.deepEqual(f.counts(), { audit: 2, outbox: 2 });
      assert.equal(changed.receipt.settlement, lifecycle === "refund" ? "refunded" : "held");
      assert.equal(changed.receipt.allocation.platformMinor, lifecycle === "refund" ? 0 : 450);
      assert.equal(changed.receipt.allocation.participantMinor, lifecycle === "refund" ? 0 : 2050);
      assert.equal(
        f.raw.prepare("SELECT count(*) AS n FROM academy_entitlements WHERE status='active'").get()
          .n,
        0,
      );
      assert.equal((await f.prepare(await f.input(order.id))).replayed, true);
    });
});

test("caller cannot alter money, company, policy, source digest or owner preparation scope", async (t) => {
  const f = await fixture(t),
    order = await f.createOrder();
  await f.pay(order.id);
  const input = await f.input(order.id);
  for (const change of [
    { amountMinor: 1 },
    { companyId: 3 },
    { policyId: "free" },
    { sourceSha256: "b".repeat(64) },
    { sourceVersion: 99 },
    { preparationScope: "c".repeat(64) },
  ]) {
    await assert.rejects(f.prepare({ ...input, ...change }));
  }
  assert.deepEqual(f.counts(), { audit: 0, outbox: 0 });
  await assert.rejects(
    f.asUser("clerk:user_rogue", () =>
      f.dependencies.getCommerceAccountingDashboard(f.db, owner, "clerk:user_rogue"),
    ),
    /OWNER_REQUIRED/,
  );
});

test("missing outbox and failed atomic batches cannot leave orphan accounting receipts", async (t) => {
  for (const failure of ["failAt", "skipAt"])
    await t.test(failure, async (t) => {
      const f = await fixture(t),
        order = await f.createOrder();
      await f.pay(order.id);
      const input = await f.input(order.id);
      f.control[failure] = 1;
      await assert.rejects(f.prepare(input), /ACCOUNTING_PREPARATION_UNAVAILABLE/);
      assert.deepEqual(f.counts(), { audit: 0, outbox: 0 });
    });
});

test("uncertain post-commit acknowledgement reconciles to the existing receipt", async (t) => {
  const f = await fixture(t),
    order = await f.createOrder();
  await f.pay(order.id);
  const input = await f.input(order.id);
  f.control.commitThenThrow = true;
  assert.equal((await f.prepare(input)).replayed, true);
  assert.deepEqual(f.counts(), { audit: 1, outbox: 1 });
});

test("refund or owner revocation between read and write aborts the entire preparation", async (t) => {
  for (const race of ["refund", "revoke"])
    await t.test(race, async (t) => {
      const f = await fixture(t),
        order = await f.createOrder();
      await f.pay(order.id);
      const input = await f.input(order.id);
      f.control.beforeBatch =
        race === "refund"
          ? () => f.refund(order.id)
          : () =>
              f.raw
                .prepare(
                  "UPDATE organization_memberships SET status='inactive' WHERE id='commerce_owner'",
                )
                .run();
      await assert.rejects(
        f.prepare(input),
        race === "refund" ? /ORDER_CHANGED/ : /OWNER_REQUIRED/,
      );
      assert.deepEqual(f.counts(), { audit: 0, outbox: 0 });
    });
});

test("billing only returns the exact account subject and never provider secrets or another customer's order", async (t) => {
  const f = await fixture(t);
  const own = await f.createOrder({ accountUserId: "clerk:user_customer1" });
  const other = await f.createOrder({ accountUserId: "clerk:user_customer2" });
  await f.pay(own.id);
  await f.pay(other.id);
  const data = await f.dependencies.getCustomerBillingHistory(f.db, "clerk:user_customer1");
  assert.deepEqual(
    data.orders.map((order) => order.orderId),
    [own.id],
  );
  assert.equal(data.orders[0].paymentVerified, true);
  assert.equal(data.orders[0].amountMinor, 2500);
  assert.equal(data.invoices.status, "not_connected");
  assert.doesNotMatch(
    JSON.stringify(data),
    /learner\d@|cs_test_|pi_fixture|checkout\.stripe|create_request|user_customer2/,
  );
  await assert.rejects(
    f.dependencies.getCustomerBillingHistory(f.db, "owner@example.test"),
    /ACCOUNT_REQUIRED/,
  );
});

test("HTTP routes enforce verified identity, cross-origin denial, body limits and private responses", async (t) => {
  const f = await fixture(t),
    order = await f.createOrder({ accountUserId: "clerk:user_customer1" });
  await f.pay(order.id);
  const input = await f.input(order.id);
  assert.equal((await f.route.GET(req("GET"))).status, 401);
  assert.equal(
    (await f.asOwner(() => f.route.POST(req("POST", input, "https://evil.example")))).status,
    403,
  );
  assert.equal(
    (await f.asOwner(() => f.route.POST(req("POST", { ...input, padding: "x".repeat(3000) }))))
      .status,
    413,
  );
  const prepared = await f.asOwner(() => f.route.POST(req("POST", input)));
  assert.equal(prepared.status, 201);
  assert.equal(prepared.headers.get("cache-control"), "private, no-store");
  const anonymous = await f.billingRoute.GET(new Request("https://tngo.tv/api/account/billing"));
  assert.equal(anonymous.status, 401);
  const rejected = await f.asUser("clerk:user_customer1", () =>
    f.billingRoute.GET(
      new Request("https://tngo.tv/api/account/billing?account=clerk:user_customer2"),
    ),
  );
  assert.equal(rejected.status, 400);
  const own = await f.asUser("clerk:user_customer1", () =>
    f.billingRoute.GET(new Request("https://tngo.tv/api/account/billing")),
  );
  assert.equal(own.status, 200);
  assert.equal(own.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(
    (await own.json()).orders.map((order) => order.orderId),
    [order.id],
  );
});
