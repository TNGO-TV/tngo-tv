import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const policy = await load("lib/domain/commerce-policy.ts");

test("all revenue categories use 18% of gross before costs and preserve exact minor-unit conservation", () => {
  for (const kind of policy.REVENUE_KINDS) {
    for (const gross of [0, 1, 2, 3, 25, 99, 101, 2500, 10000, 10001, Number.MAX_SAFE_INTEGER]) {
      const actual = policy.allocateGrossRevenue(kind, gross);
      assert.equal(actual.platformMinor, Number((BigInt(gross) * 18n + 50n) / 100n));
      assert.equal(actual.platformMinor + actual.participantMinor, gross);
      assert.equal(actual.rateBasisPoints, 1800);
      assert.equal(actual.currency, "USD");
    }
  }
});

test("partial refunds reconcile cumulatively without partition rounding profit and full refunds leave zero", () => {
  for (let gross = 1; gross < 600; gross++) {
    let refunded = 0,
      platformReversed = 0,
      participantReversed = 0;
    const initial = policy.allocateGrossRevenue("merchandise", gross);
    while (refunded < gross) {
      const amount = Math.min(gross - refunded, (refunded % 17) + 1);
      const delta = policy.allocateRevenueRefund("merchandise", gross, refunded, amount);
      refunded += amount;
      platformReversed += delta.platformReversalMinor;
      participantReversed += delta.participantReversalMinor;
      assert.equal(delta.platformReversalMinor + delta.participantReversalMinor, amount);
      assert.deepEqual(
        delta.remaining,
        policy.allocateGrossRevenue("merchandise", gross, refunded),
      );
      assert.equal(initial.platformMinor - platformReversed, delta.remaining.platformMinor);
    }
    assert.equal(platformReversed, initial.platformMinor);
    assert.equal(participantReversed, initial.participantMinor);
  }
  const one = policy.allocateRevenueRefund("course", 99, 0, 70);
  const first = policy.allocateRevenueRefund("course", 99, 0, 30);
  const second = policy.allocateRevenueRefund("course", 99, 30, 40);
  assert.equal(
    one.platformReversalMinor,
    first.platformReversalMinor + second.platformReversalMinor,
  );
});

test("creator and instructor terms preserve approved pricing without inventing data rates or other subscriptions", () => {
  const creator = policy.commercialTerms("creator"),
    instructor = policy.commercialTerms("instructor");
  assert.deepEqual(creator.monthlyFee, { status: "specified", amountMinor: 10000 });
  assert.deepEqual(instructor.monthlyFee, { status: "not_charged", amountMinor: 0 });
  assert.deepEqual(instructor.dataCharge, {
    basis: "per_booking",
    status: "unconfigured",
    rateMinor: null,
  });
  assert.equal(creator.merchandiseEnabled, true);
  assert.equal(instructor.merchandiseEnabled, true);
  for (const audience of ["brand", "business", "personal"])
    assert.equal(policy.commercialTerms(audience).monthlyFee.amountMinor, null);
  assert.equal(creator.collection, "not_activated");
  assert.equal(policy.commercialPolicySummary().accountingAuthority, "tngo");
});

test("money, category and refund inputs reject ambiguity, floating amounts and overflow", () => {
  for (const value of [
    -1,
    1.1,
    NaN,
    Infinity,
    "100",
    null,
    undefined,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(() => policy.allocateGrossRevenue("course", value), /INVALID_MINOR_UNITS/);
    if (value !== undefined)
      assert.throws(() => policy.allocateGrossRevenue("course", 100, value), /INVALID_MINOR_UNITS/);
  }
  assert.throws(() => policy.allocateGrossRevenue("unknown", 100), /INVALID_REVENUE_KIND/);
  assert.throws(() => policy.commercialTerms("admin"), /INVALID_AUDIENCE/);
  assert.throws(() => policy.allocateGrossRevenue("course", 100, 101), /REFUND_EXCEEDS_GROSS/);
  assert.throws(() => policy.allocateRevenueRefund("course", 100, 99, 2), /REFUND_EXCEEDS_GROSS/);
});
