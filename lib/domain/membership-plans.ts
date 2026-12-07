/**
 * TNGO membership plans (owner, 7 Dec 2026): $4.99 a month or $49.99 a year, paid upfront.
 * Each plan is one recurring Stripe price found by its lookup key. Checkout refuses a price whose
 * interval, amount or currency differs from this table, so the price shown is the price charged.
 */
export const MEMBERSHIP_PLANS = {
  month: {
    lookupKey: "tngo_membership",
    interval: "month",
    amountMinor: 499,
    currency: "usd",
    label: "$4.99 a month",
  },
  year: {
    lookupKey: "tngo_membership_annual",
    interval: "year",
    amountMinor: 4999,
    currency: "usd",
    label: "$49.99 a year",
  },
} as const;

export type MembershipInterval = keyof typeof MEMBERSHIP_PLANS;
export const MEMBERSHIP_INTERVALS = Object.keys(MEMBERSHIP_PLANS) as MembershipInterval[];

export function membershipInterval(value: unknown): MembershipInterval | null {
  return value === "month" || value === "year" ? value : null;
}

export function isMembershipLookupKey(value: unknown) {
  return MEMBERSHIP_INTERVALS.some((interval) => MEMBERSHIP_PLANS[interval].lookupKey === value);
}

/**
 * Owner, 7 Dec 2026: every member joins by invitation until after SHOT Show. Membership checkout
 * and verification requests need an accepted TNGO invitation (or a TNGO staff account) while this
 * is true.
 */
export const MEMBERSHIP_BY_INVITATION_ONLY = true;
export const INVITATION_REQUIRED_MESSAGE = "TNGO membership is by invitation only.";
