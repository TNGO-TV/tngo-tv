import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getCommunityVerification } from "./community-verification";
import {
  accountSiteOrigin,
  isStripeCheckoutUrl,
  stripeRequest,
  stripeTestConfigurationStatus,
} from "./stripe-academy";

export const MEMBERSHIP_PRICE_PENDING = true;
export const membershipPlan = "tngo_membership";

export function membershipPriceId() {
  const price = (env as typeof env & { STRIPE_TEST_MEMBERSHIP_PRICE_ID?: string })
    .STRIPE_TEST_MEMBERSHIP_PRICE_ID;
  if (!price || !/^price_[A-Za-z0-9]+$/.test(price))
    throw new Error("Membership price unavailable");
  return price;
}

export async function getMembership(
  accountUserId: string,
): Promise<{ active: boolean; periodEnd: string | null; cancelAtPeriodEnd: boolean }> {
  const row = await getD1()
    .withSession("first-primary")
    .prepare(
      `
    SELECT m.status, m.current_period_end AS periodEnd, m.cancel_at_period_end AS cancelAtPeriodEnd,
      v.status AS verification, v.expires_at AS verificationExpires
    FROM memberships m LEFT JOIN community_verifications v USING(account_user_id)
    WHERE m.account_user_id=?`,
    )
    .bind(accountUserId)
    .first<{
      status: string;
      periodEnd: string | null;
      cancelAtPeriodEnd: number;
      verification: string | null;
      verificationExpires: string | null;
    }>();
  return {
    active: Boolean(
      row &&
      row.verification === "approved" &&
      Date.parse(row.verificationExpires ?? "") > Date.now() &&
      row.status === "active" &&
      Date.parse(row.periodEnd ?? "") > Date.now(),
    ),
    periodEnd: row?.periodEnd ?? null,
    cancelAtPeriodEnd: Boolean(row?.cancelAtPeriodEnd),
  };
}

export async function membershipCheckout(accountUserId: string) {
  if (MEMBERSHIP_PRICE_PENDING) return { status: 503, body: { message: "Membership opens soon." } };
  if (!(await getCommunityVerification(accountUserId)).verified)
    return { status: 403, body: { code: "VERIFICATION_REQUIRED" } };
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new Error("Membership checkout unavailable");
  const row = await getD1()
    .withSession("first-primary")
    .prepare("SELECT status, version FROM memberships WHERE account_user_id=?")
    .bind(accountUserId)
    .first<{ status: string; version: number }>();
  if (row && !["canceled", "unpaid"].includes(row.status))
    return { status: 409, body: { code: "MEMBERSHIP_ALREADY_EXISTS" } };
  const returnUrl = accountSiteOrigin() + "/account/billing";
  const body = new URLSearchParams({
    mode: "subscription",
    success_url: returnUrl,
    cancel_url: returnUrl,
    "line_items[0][price]": membershipPriceId(),
    "line_items[0][quantity]": "1",
    "subscription_data[metadata][tngo_plan_id]": membershipPlan,
    "subscription_data[metadata][tngo_account_user_id]": accountUserId,
    client_reference_id: accountUserId,
  });
  const session = await stripeRequest<{ id: string; livemode: boolean; url: string }>(
    "/v1/checkout/sessions",
    {
      method: "POST",
      body,
      headers: { "idempotency-key": `membership-checkout:${accountUserId}:${row?.version ?? 0}` },
    },
  );
  if (
    session.livemode !== false ||
    !session.id?.startsWith("cs_test_") ||
    !isStripeCheckoutUrl(session.url)
  )
    throw new Error("Invalid checkout session");
  return { status: 200, body: { url: session.url } };
}
