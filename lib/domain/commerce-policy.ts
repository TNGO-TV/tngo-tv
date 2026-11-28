/** Versioned TNGo commercial rules. Money is always integer USD minor units. */
export const COMMERCIAL_POLICY_ID = "tngo-gross-18-v1";
export const PLATFORM_RATE_BASIS_POINTS = 1800;
export const REVENUE_KINDS = [
  "course",
  "booking",
  "merchandise",
  "publication",
  "advertising",
  "creator_subscription",
  "other",
] as const;
export type RevenueKind = (typeof REVENUE_KINDS)[number];
export type CommercialAudience = "brand" | "creator" | "instructor" | "business" | "personal";

export class CommerceError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}
export function assertMinorUnits(value: unknown): asserts value is number {
  if (!Number.isSafeInteger(value) || Number(value) < 0)
    throw new CommerceError("INVALID_MINOR_UNITS");
}
export function commercialTerms(audience: CommercialAudience) {
  if (!["brand", "creator", "instructor", "business", "personal"].includes(audience))
    throw new CommerceError("INVALID_AUDIENCE");
  return {
    policyId: COMMERCIAL_POLICY_ID,
    audience,
    currency: "USD" as const,
    platformRateBasisPoints: PLATFORM_RATE_BASIS_POINTS,
    revenueBasis: "gross_before_costs" as const,
    monthlyFee:
      audience === "creator"
        ? { status: "specified" as const, amountMinor: 10000 }
        : audience === "instructor"
          ? { status: "not_charged" as const, amountMinor: 0 }
          : { status: "unconfigured" as const, amountMinor: null },
    dataCharge: {
      basis: audience === "instructor" ? ("per_booking" as const) : ("unconfigured" as const),
      status: "unconfigured" as const,
      rateMinor: null,
    },
    merchandiseEnabled: audience === "creator" || audience === "instructor",
    collection: "not_activated" as const,
  };
}
export function allocateGrossRevenue(kind: RevenueKind, grossMinor: number, refundedMinor = 0) {
  if (!REVENUE_KINDS.includes(kind)) throw new CommerceError("INVALID_REVENUE_KIND");
  assertMinorUnits(grossMinor);
  assertMinorUnits(refundedMinor);
  if (refundedMinor > grossMinor) throw new CommerceError("REFUND_EXCEEDS_GROSS");
  const netGrossMinor = grossMinor - refundedMinor;
  // BigInt avoids overflow before division; half-up rounding happens once on
  // remaining gross, so refund partition/order cannot create rounding profits.
  const platformMinor = Number(
    (BigInt(netGrossMinor) * BigInt(PLATFORM_RATE_BASIS_POINTS) + BigInt(5000)) / BigInt(10000),
  );
  return {
    policyId: COMMERCIAL_POLICY_ID,
    kind,
    currency: "USD" as const,
    rateBasisPoints: PLATFORM_RATE_BASIS_POINTS,
    grossMinor,
    refundedMinor,
    netGrossMinor,
    platformMinor,
    participantMinor: netGrossMinor - platformMinor,
  };
}
export function allocateRevenueRefund(
  kind: RevenueKind,
  grossMinor: number,
  previouslyRefundedMinor: number,
  refundMinor: number,
) {
  assertMinorUnits(previouslyRefundedMinor);
  assertMinorUnits(refundMinor);
  const before = allocateGrossRevenue(kind, grossMinor, previouslyRefundedMinor);
  if (refundMinor > before.netGrossMinor) throw new CommerceError("REFUND_EXCEEDS_GROSS");
  const after = allocateGrossRevenue(kind, grossMinor, previouslyRefundedMinor + refundMinor);
  return {
    refundMinor,
    platformReversalMinor: before.platformMinor - after.platformMinor,
    participantReversalMinor: before.participantMinor - after.participantMinor,
    remaining: after,
  };
}
export function commercialPolicySummary() {
  return {
    policyId: COMMERCIAL_POLICY_ID,
    platformRateBasisPoints: PLATFORM_RATE_BASIS_POINTS,
    revenueBasis: "gross_before_costs" as const,
    rounding: "half_up_on_remaining_gross" as const,
    revenueKinds: [...REVENUE_KINDS],
    creator: commercialTerms("creator"),
    instructor: commercialTerms("instructor"),
    accountingAuthority: "tngo" as const,
    paymentsMode: "test_only" as const,
    taxCalculation: "configuration_required" as const,
  };
}
