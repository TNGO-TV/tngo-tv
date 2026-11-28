import { getD1 } from "../../db";
import {
  accountSiteOrigin,
  isStripeCheckoutUrl,
  stripeRequest,
  stripeTestConfigurationStatus,
} from "./stripe-academy";

export const MEMBERSHIP_PRICE_PENDING = true;
const MEMBERSHIP_PAST_DUE_GRACE_MS = 0;
const MEMBERSHIP_RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000;
export const membershipPlan = "tngo_membership";

type MembershipPrice = { id: string; lookup_key: string; type: string; livemode: boolean };

export function isMembershipPrice(price: MembershipPrice | undefined) {
  return (
    price?.lookup_key === membershipPlan &&
    price.type === "recurring" &&
    price.livemode === false &&
    /^price_[A-Za-z0-9]+$/.test(price.id)
  );
}

async function membershipPriceId() {
  const query = new URLSearchParams({
    "lookup_keys[]": membershipPlan,
    active: "true",
    type: "recurring",
    limit: "2",
  });
  const prices = await stripeRequest<{ data: MembershipPrice[]; has_more: boolean }>(
    "/v1/prices?" + query,
  );
  if (prices.has_more || prices.data.length !== 1 || !isMembershipPrice(prices.data[0]))
    throw new Error("Membership price unavailable");
  return prices.data[0].id;
}

export async function getMembership(
  accountUserId: string,
): Promise<{ active: boolean; periodEnd: string | null; cancelAtPeriodEnd: boolean }> {
  const row = await getD1()
    .withSession("first-primary")
    .prepare(
      `
    SELECT status, current_period_end AS periodEnd, cancel_at_period_end AS cancelAtPeriodEnd
    FROM memberships WHERE account_user_id=?`,
    )
    .bind(accountUserId)
    .first<{
      status: string;
      periodEnd: string | null;
      cancelAtPeriodEnd: number;
    }>();
  return {
    active: Boolean(
      row &&
      ((row.status === "active" &&
        Date.now() <
          Date.parse(row.periodEnd ?? "") +
            (row.cancelAtPeriodEnd ? 0 : MEMBERSHIP_RENEWAL_GRACE_MS)) ||
        (row.status === "past_due" &&
          MEMBERSHIP_PAST_DUE_GRACE_MS > 0 &&
          Date.now() <
            Date.parse(row.periodEnd ?? "") +
              (row.cancelAtPeriodEnd ? 0 : MEMBERSHIP_PAST_DUE_GRACE_MS))),
    ),
    periodEnd: row?.periodEnd ?? null,
    cancelAtPeriodEnd: Boolean(row?.cancelAtPeriodEnd),
  };
}

type CheckoutAttempt = { id: string; session: string | null; expires: number };
type CheckoutSession = {
  id: string;
  object: string;
  livemode: boolean;
  status: string;
  mode: string;
  client_reference_id: string;
  url: string | null;
  subscription: null | {
    id: string;
    object: string;
    livemode: boolean;
    status: string;
    metadata: { tngo_account_user_id?: string; tngo_plan_id?: string };
  };
};

function checkSession(session: CheckoutSession, account: string) {
  if (
    session.object !== "checkout.session" ||
    session.livemode !== false ||
    session.mode !== "subscription" ||
    session.client_reference_id !== account ||
    !/^cs_test_[a-zA-Z0-9]+$/.test(session.id)
  )
    throw new Error("Invalid membership session");
}

export async function cancelMembershipSubscription(id: string) {
  if (!/^sub_[A-Za-z0-9]+$/.test(id)) throw new Error("Invalid membership subscription");
  const result = await stripeRequest<{
    id: string;
    object: string;
    livemode: boolean;
    status: string;
  }>("/v1/subscriptions/" + id, { method: "DELETE" });
  if (
    result.id !== id ||
    result.object !== "subscription" ||
    result.livemode !== false ||
    result.status !== "canceled"
  )
    throw new Error("Membership cancellation unconfirmed");
}

const existingMembership = { status: 409, body: { code: "MEMBERSHIP_ALREADY_EXISTS" } };
export async function membershipCheckout(accountUserId: string) {
  if (MEMBERSHIP_PRICE_PENDING) return { status: 503, body: { message: "Membership opens soon." } };
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new Error("Membership checkout unavailable");
  const db = getD1().withSession("first-primary");
  const row = await db
    .prepare("SELECT status FROM memberships WHERE account_user_id=?")
    .bind(accountUserId)
    .first<{ status: string }>();
  if (row && row.status !== "canceled") return existingMembership;
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      "INSERT INTO membership_checkout_attempts(account_user_id,attempt_id,expires_at) VALUES(?,?,?) ON CONFLICT DO NOTHING",
    )
    .bind(accountUserId, crypto.randomUUID(), now + 7200)
    .run();
  const attempt = await db
    .prepare(
      "SELECT attempt_id AS id,expires_at AS expires,stripe_session_id AS session FROM membership_checkout_attempts WHERE account_user_id=?",
    )
    .bind(accountUserId)
    .first<CheckoutAttempt>();
  if (!attempt) throw new Error("Membership checkout unavailable");
  if (attempt.session) {
    const previous = await stripeRequest<CheckoutSession>(
      "/v1/checkout/sessions/" + attempt.session + "?expand[]=subscription",
    );
    checkSession(previous, accountUserId);
    if (previous.id !== attempt.session) throw new Error("Invalid prior checkout");
    if (
      previous.status === "open" &&
      !previous.subscription &&
      previous.url &&
      isStripeCheckoutUrl(previous.url)
    )
      return { status: 200, body: { url: previous.url } };
    if (previous.status === "complete") {
      const sub = previous.subscription;
      if (
        !sub ||
        sub.object !== "subscription" ||
        sub.livemode !== false ||
        sub.metadata?.tngo_plan_id !== membershipPlan ||
        sub.metadata.tngo_account_user_id !== accountUserId
      )
        throw new Error("Invalid prior subscription");
      if (sub.status === "incomplete") await cancelMembershipSubscription(sub.id);
      else if (!["incomplete_expired", "canceled"].includes(sub.status)) return existingMembership;
    } else if (previous.status !== "expired" || previous.subscription)
      throw new Error("Invalid prior checkout");
  }
  if (attempt.session || attempt.expires <= now + 1900) {
    const id = crypto.randomUUID();
    const expires = now + 7200;
    const updated = await db
      .prepare(
        "UPDATE membership_checkout_attempts SET attempt_id=?,expires_at=?,stripe_session_id=NULL WHERE account_user_id=? AND attempt_id=? AND stripe_session_id IS ?",
      )
      .bind(id, expires, accountUserId, attempt.id, attempt.session)
      .run();
    if (!updated.meta.changes)
      return { status: 409, body: { code: "MEMBERSHIP_CHECKOUT_CHANGED" } };
    Object.assign(attempt, { id, expires, session: null });
  }
  const returnUrl = accountSiteOrigin() + "/account/billing";
  const body = new URLSearchParams({
    mode: "subscription",
    expires_at: String(attempt.expires),
    success_url: returnUrl,
    cancel_url: returnUrl,
    "line_items[0][price]": await membershipPriceId(),
    "line_items[0][quantity]": "1",
    "subscription_data[metadata][tngo_plan_id]": membershipPlan,
    "subscription_data[metadata][tngo_account_user_id]": accountUserId,
    client_reference_id: accountUserId,
  });
  const session = await stripeRequest<CheckoutSession>("/v1/checkout/sessions", {
    method: "POST",
    body,
    headers: { "idempotency-key": `membership-checkout:${attempt.id}` },
  });
  checkSession(session, accountUserId);
  if (session.status !== "open" || !session.url || !isStripeCheckoutUrl(session.url))
    throw new Error("Invalid checkout session");
  // Publish the URL only after this exact attempt owns it. Retries share the provider idempotency key.
  const saved = await db
    .prepare(
      "UPDATE membership_checkout_attempts SET stripe_session_id=? WHERE account_user_id=? AND attempt_id=? AND (stripe_session_id IS NULL OR stripe_session_id=?)",
    )
    .bind(session.id, accountUserId, attempt.id, session.id)
    .run();
  if (!saved.meta.changes) return { status: 409, body: { code: "MEMBERSHIP_CHECKOUT_CHANGED" } };
  return { status: 200, body: { url: session.url } };
}
