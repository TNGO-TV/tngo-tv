import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";
import { createNativeOrderFixture, load } from "./support/academy-order-fixture.mjs";
const actor = "owner@partial.test",
  account = "clerk:user_partialowner";
async function fixture(t) {
  const f = await createNativeOrderFixture(t);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES ('partial_owner','org_tngo',?,'owner','active')",
    )
    .run(actor);
  const control = { beforeBatch: null, skipAt: -1, failAt: -1, loseAck: false };
  let tail = Promise.resolve();
  f.db.batch = (statements) => {
    const pending = tail.then(async () => {
      const hook = control.beforeBatch;
      control.beforeBatch = null;
      if (hook) await hook();
      f.raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (let i = 0; i < statements.length; i++) {
          if (i === control.failAt) throw Error("Synthetic refund storage failure");
          results.push(
            i === control.skipAt
              ? { success: true, meta: { changes: 0 } }
              : await statements[i].run(),
          );
        }
        f.raw.exec("COMMIT");
        if (control.loseAck) {
          control.loseAck = false;
          throw Error("Synthetic lost acknowledgement");
        }
        return results;
      } catch (error) {
        if (f.raw.isTransaction) f.raw.exec("ROLLBACK");
        throw error;
      }
    });
    tail = pending.catch(() => {});
    return pending;
  };
  const deps = { AsyncLocalStorage, ...f.cryptoHelpers, ...f.sourceModule };
  for (const file of [
    "lib/domain/commerce-policy.ts",
    "lib/server/customer-context.ts",
    "lib/server/commerce-accounting.ts",
    "lib/server/customer-billing.ts",
  ])
    Object.assign(deps, await load(file, deps));
  const asOwner = (callback) =>
    deps.withCustomerContext(
      {
        user: { email: actor, accountUserId: account },
        clerkSessionPresent: true,
        canUseOwnerMembership: true,
      },
      callback,
    );
  const dashboard = () => asOwner(() => deps.getCommerceAccountingDashboard(f.db, actor, account));
  const prepare = async (id) => {
    const d = await dashboard(),
      o = d.orders.find((x) => x.orderId === id);
    assert.ok(o);
    return asOwner(() =>
      deps.prepareCommerceAccounting(
        f.db,
        {
          action: "prepare",
          orderId: id,
          sourceVersion: o.sourceVersion,
          sourceSha256: o.sourceSha256,
          preparationScope: d.preparationScope,
        },
        actor,
        account,
      ),
    );
  };
  // Recovery-corruption probes deliberately remove only append-only audit guards
  // in this isolated in-memory database; production schema is never changed.
  const corruptAuditForRecovery = () => {
    for (const row of f.raw
      .prepare(
        "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_events'",
      )
      .all()) {
      if (/BEFORE\s+(UPDATE|DELETE)/i.test(row.sql))
        f.raw.exec('DROP TRIGGER "' + row.name.replaceAll('"', '""') + '"');
    }
  };
  const appliedRefunds = () =>
    f.raw
      .prepare(
        "SELECT object_id FROM academy_payment_events WHERE status='applied' AND outcome_code IN ('partial_refund_recorded','full_refund_revoked') ORDER BY object_id",
      )
      .all();
  return {
    ...f,
    control,
    deps,
    asOwner,
    dashboard,
    prepare,
    appliedRefunds,
    corruptAuditForRecovery,
  };
}
test("actual partial-refund webhook retains access and durable18%remaining-gross allocation", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  const paid = await f.prepare(o.id),
    oldPayload = f.raw
      .prepare("SELECT payload_json FROM audit_events WHERE id=?")
      .get(paid.receipt.id).payload_json;
  const refund = await f.refund(o.id, 501, "re_partialOne");
  assert.equal(refund.outcome, "partial_refund_recorded");
  assert.equal(f.order(o.id).status, "paid");
  assert.equal(
    f.raw
      .prepare("SELECT status FROM academy_entitlements WHERE source_reference=?")
      .get("academy_checkout:" + o.id).status,
    "active",
  );
  const source = await f.source.get(o.id);
  assert.equal(source.refundedMinor, 501);
  assert.match(source.refundEvidenceSha256, /^[a-f0-9]{64}$/);
  const result = await f.prepare(o.id);
  assert.equal(result.receipt.allocation.platformMinor, 360);
  assert.equal(result.receipt.allocation.participantMinor, 1639);
  assert.equal(result.receipt.allocation.netGrossMinor, 1999);
  assert.equal(
    result.receipt.allocation.platformMinor + result.receipt.allocation.participantMinor + 501,
    2500,
  );
  assert.equal(
    f.raw.prepare("SELECT payload_json FROM audit_events WHERE id=?").get(paid.receipt.id)
      .payload_json,
    oldPayload,
  );
  assert.equal((await f.prepare(o.id)).replayed, true);
});
test("multiple exact partial refunds revoke only when cumulative verified amount reaches full gross", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  await f.refund(o.id, 700, "re_partialFirst");
  await f.refund(o.id, 800, "re_partialSecond");
  assert.equal((await f.source.get(o.id)).refundedMinor, 1500);
  assert.equal(f.order(o.id).status, "paid");
  await f.refund(o.id, 1000, "re_partialFinal");
  const source = await f.source.get(o.id);
  assert.equal(source.refundedMinor, 2500);
  assert.equal(source.nativePaymentStatus, "refunded");
  const result = await f.prepare(o.id);
  assert.equal(result.receipt.settlement, "refunded");
  assert.equal(result.receipt.allocation.platformMinor, 0);
  assert.equal(result.receipt.allocation.participantMinor, 0);
  assert.equal(
    f.raw
      .prepare("SELECT status FROM academy_entitlements WHERE source_reference=?")
      .get("academy_checkout:" + o.id).status,
    "revoked",
  );
  assert.equal(f.appliedRefunds().length, 3);
});
test("different delivery events for the same immutable refund do not double deduct", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  await f.refund(o.id, 501, "re_samePartial");
  const version = f.order(o.id).version;
  const replay = await f.refund(o.id, 501, "re_samePartial", "ignored");
  assert.equal(replay.outcome, "refund_already_recorded");
  assert.equal(f.order(o.id).version, version);
  assert.equal((await f.source.get(o.id)).refundedMinor, 501);
  assert.equal(f.appliedRefunds().length, 1);
});
test("changed successful refund identity and cumulative over-refund cannot change money", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  await f.refund(o.id, 501, "re_sameAmount");
  const version = f.order(o.id).version;
  await assert.rejects(f.refund(o.id, 502, "re_sameAmount"));
  const rejected = await f.refund(o.id, 2000, "re_overAmount", "ignored");
  assert.equal(rejected.outcome, "refund_amount_invalid");
  assert.equal(f.order(o.id).version, version);
  assert.equal((await f.source.get(o.id)).refundedMinor, 501);
  assert.equal(f.appliedRefunds().length, 1);
});
test("partial refund keeps a dispute hold and eventual full refund still clears allocation", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  await f.dispute(o.id);
  await f.refund(o.id, 500, "re_disputePartial");
  const held = await f.prepare(o.id);
  assert.equal(held.receipt.settlement, "held");
  assert.equal(held.receipt.allocation.platformMinor, 360);
  await f.refund(o.id, 2000, "re_disputeFinal");
  assert.equal((await f.prepare(o.id)).receipt.settlement, "refunded");
});
test("refund transaction failure and missing paired audit roll back all partial effects", async (t) => {
  for (const mode of ["fail", "skip"]) {
    const f = await fixture(t),
      o = await f.createOrder();
    await f.pay(o.id);
    const before = f.snapshotNative();
    f.control[mode === "fail" ? "failAt" : "skipAt"] = 2;
    await assert.rejects(f.refund(o.id, 501, "re_rollback" + mode));
    assert.deepEqual(f.snapshotNative(), before);
  }
});
test("lost acknowledgement converges to one applied refund and one financial snapshot", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  f.control.loseAck = true;
  const r = await f.refund(o.id, 501, "re_lostPartial");
  assert.equal(r.status, "applied");
  assert.equal(f.appliedRefunds().length, 1);
  await f.refund(o.id, 501, "re_lostPartial", "ignored");
  const receipt = await f.prepare(o.id);
  assert.equal(receipt.receipt.allocation.refundedMinor, 501);
  assert.equal((await f.prepare(o.id)).replayed, true);
});
test("missing or mismatched partial audit evidence never supplies an authoritative source", async (t) => {
  for (const corrupt of [
    (f, id) =>
      f.raw
        .prepare(
          "DELETE FROM audit_events WHERE entity_id=? AND action='academy.checkout.partially_refunded'",
        )
        .run(id),
    (f, id) =>
      f.raw
        .prepare(
          "UPDATE audit_events SET payload_json=json_set(payload_json,'$.amountMinor',3000) WHERE entity_id=? AND action='academy.checkout.partially_refunded'",
        )
        .run(id),
    (f, id) =>
      f.raw
        .prepare(
          "UPDATE audit_events SET payload_json=json_set(payload_json,'$.paymentIntentId','pi_other') WHERE entity_id=? AND action='academy.checkout.partially_refunded'",
        )
        .run(id),
  ]) {
    const f = await fixture(t),
      o = await f.createOrder();
    await f.pay(o.id);
    await f.refund(o.id, 501, "re_corruptPartial");
    f.corruptAuditForRecovery();
    corrupt(f, o.id);
    assert.equal(await f.source.get(o.id), null);
    await assert.rejects(f.refund(o.id, 100, "re_afterCorrupt"));
  }
});
test("refund evidence changed between source read and accounting batch cannot be allocated", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  await f.refund(o.id, 501, "re_changedPartial");
  f.corruptAuditForRecovery();
  f.control.beforeBatch = () =>
    f.raw
      .prepare(
        "UPDATE audit_events SET payload_json=json_set(payload_json,'$.amountMinor',502) WHERE entity_id=? AND action='academy.checkout.partially_refunded'",
      )
      .run(o.id);
  await assert.rejects(f.prepare(o.id), /ORDER_CHANGED/);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM audit_events WHERE action='commerce.accounting.prepared'")
      .get().n,
    0,
  );
});
test("legacy full-refund source retains its original canonical shape and allocation", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  await f.refund(o.id);
  const source = await f.source.get(o.id);
  assert.equal(Object.hasOwn(source, "refundedMinor"), false);
  assert.equal(Object.hasOwn(source, "refundEvidenceSha256"), false);
  const receipt = await f.prepare(o.id);
  assert.equal(receipt.receipt.allocation.refundedMinor, 2500);
});

test("concurrent distinct partial refunds retry against the new version without losing or doubling money", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  const requests = [
    [700, "re_parallelOne"],
    [800, "re_parallelTwo"],
  ];
  const results = await Promise.allSettled(
    requests.map(([amount, id]) => f.refund(o.id, amount, id)),
  );
  for (let i = 0; i < results.length; i++)
    if (results[i].status === "rejected") await f.refund(o.id, ...requests[i]);
  assert.equal((await f.source.get(o.id)).refundedMinor, 1500);
  assert.equal(f.appliedRefunds().length, 2);
  const receipt = await f.prepare(o.id);
  assert.equal(receipt.receipt.allocation.netGrossMinor, 1000);
  assert.equal(receipt.receipt.allocation.platformMinor, 180);
  assert.equal(receipt.receipt.allocation.participantMinor, 820);
});
test("concurrent delivery of the same refund converges to one amount and one applied receipt", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  const results = await Promise.allSettled([
    f.refund(o.id, 501, "re_parallelSame"),
    f.refund(o.id, 501, "re_parallelSame"),
  ]);
  assert.ok(results.some((x) => x.status === "fulfilled"));
  await f.refund(o.id, 501, "re_parallelSame", "ignored");
  assert.equal((await f.source.get(o.id)).refundedMinor, 501);
  assert.equal(f.appliedRefunds().length, 1);
});
test("full refund preserves an existing owner revocation and cannot revive access", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder();
  await f.pay(o.id);
  f.raw
    .prepare(
      "UPDATE academy_entitlements SET status='revoked',revoked_by=?,revoked_at=?,updated_at=?,version=version+1 WHERE source_reference=?",
    )
    .run(actor, new Date().toISOString(), new Date().toISOString(), "academy_checkout:" + o.id);
  const before = f.raw
    .prepare("SELECT * FROM academy_entitlements WHERE source_reference=?")
    .get("academy_checkout:" + o.id);
  await f.refund(o.id, 500, "re_ownerPartial");
  await f.refund(o.id, 2000, "re_ownerFull");
  assert.deepEqual(
    f.raw
      .prepare("SELECT * FROM academy_entitlements WHERE source_reference=?")
      .get("academy_checkout:" + o.id),
    before,
  );
  assert.equal((await f.source.get(o.id)).refundedMinor, 2500);
  assert.equal((await f.prepare(o.id)).receipt.settlement, "refunded");
});
test("skipped order compare-and-swap cannot commit either partial or full refund evidence", async (t) => {
  for (const amount of [501, 2500]) {
    const f = await fixture(t),
      o = await f.createOrder();
    await f.pay(o.id);
    const before = f.snapshotNative();
    f.control.skipAt = 1;
    await assert.rejects(f.refund(o.id, amount, "re_cas" + amount));
    assert.deepEqual(f.snapshotNative(), before);
  }
});
test("customer billing exposes only this account's independently verified cumulative refund", async (t) => {
  const f = await fixture(t),
    o = await f.createOrder({ accountUserId: account });
  await f.pay(o.id);
  await f.refund(o.id, 501, "re_billingPartial");
  const history = await f.deps.getCustomerBillingHistory(f.db, account);
  assert.equal(history.orders.length, 1);
  assert.equal(history.orders[0].refundedMinor, 501);
  assert.equal(history.orders[0].paymentVerified, true);
  assert.equal(history.orders[0].status, "paid");
  assert.deepEqual(
    (await f.deps.getCustomerBillingHistory(f.db, "clerk:user_someoneelse")).orders,
    [],
  );
  f.corruptAuditForRecovery();
  f.raw
    .prepare(
      "DELETE FROM audit_events WHERE entity_id=? AND action='academy.checkout.partially_refunded'",
    )
    .run(o.id);
  const unavailable = (await f.deps.getCustomerBillingHistory(f.db, account)).orders[0];
  assert.equal(unavailable.refundedMinor, null);
  assert.equal(unavailable.paymentVerified, false);
  assert.equal(unavailable.status, "verification_pending");
});
