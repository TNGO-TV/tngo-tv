import { complimentaryMembership, getMembership as readMembership } from "./membership-state";
import { getD1 } from "../../db";
import {
  MEMBERSHIP_PLANS,
  isMembershipLookupKey,
  type MembershipInterval,
} from "../domain/membership-plans";
import {
  accountSiteOrigin,
  isStripeCheckoutUrl,
  stripeRequest,
  stripeTestConfigurationStatus,
} from "./stripe-academy";

export { MEMBERSHIP_PAST_DUE_GRACE_MS } from "./membership-state";

export const MEMBERSHIP_PRICE_PENDING = false;
export const membershipPlan = "tngo_membership";

type MembershipPrice = { id: string; lookup_key: string; type: string; livemode: boolean };
type CatalogPrice = MembershipPrice & {
  unit_amount: number | null;
  currency: string;
  recurring: { interval: string; interval_count: number } | null;
};

/** Monthly and yearly memberships are the same membership; only the billing period differs. */
export function isMembershipPrice(price: MembershipPrice | undefined) {
  return (
    isMembershipLookupKey(price?.lookup_key) &&
    price!.type === "recurring" &&
    price!.livemode === false &&
    /^price_[A-Za-z0-9]+$/.test(price!.id)
  );
}

async function membershipPriceId(interval: MembershipInterval) {
  const plan = MEMBERSHIP_PLANS[interval];
  const query = new URLSearchParams({
    "lookup_keys[]": plan.lookupKey,
    active: "true",
    type: "recurring",
    limit: "2",
  });
  const prices = await stripeRequest<{ data: CatalogPrice[]; has_more: boolean }>(
    "/v1/prices?" + query,
  );
  const price = prices.data[0];
  if (
    prices.has_more ||
    prices.data.length !== 1 ||
    !isMembershipPrice(price) ||
    price.lookup_key !== plan.lookupKey ||
    price.unit_amount !== plan.amountMinor ||
    price.currency !== plan.currency ||
    price.recurring?.interval !== plan.interval ||
    price.recurring.interval_count !== 1
  )
    throw new Error("Membership price unavailable");
  return price.id;
}

export async function getMembership(accountUserId: string) {
  return readMembership(getD1(), accountUserId);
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
  metadata?: { tngo_plan_interval?: string } | null;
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

async function expireCheckoutSession(id: string, account: string) {
  const expired = await stripeRequest<CheckoutSession>(`/v1/checkout/sessions/${id}/expire`, {
    method: "POST",
  });
  checkSession(expired, account);
  if (expired.id !== id || expired.status !== "expired" || expired.subscription)
    throw new Error("Checkout session not expired");
  return expired;
}

const existingMembership = { status: 409, body: { code: "MEMBERSHIP_ALREADY_EXISTS" } };
/** Where Stripe sends the member back to after checkout. */
export type MembershipReturnPath = "/account/billing" | "/welcome";

export async function membershipCheckout(
  accountUserId: string,
  interval: MembershipInterval = "month",
  returnPath: MembershipReturnPath = "/account/billing",
) {
  if (MEMBERSHIP_PRICE_PENDING) return { status: 503, body: { message: "Membership opens soon." } };
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new Error("Membership checkout unavailable");
  const db = getD1().withSession("first-primary");
  const row = await db
    .prepare("SELECT status FROM memberships WHERE account_user_id=?")
    .bind(accountUserId)
    .first<{ status: string }>();
  if (row && row.status !== "canceled") return existingMembership;
  if (await complimentaryMembership(db, accountUserId)) return existingMembership;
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
    let previous = await stripeRequest<CheckoutSession>(
      "/v1/checkout/sessions/" + attempt.session + "?expand[]=subscription",
    );
    checkSession(previous, accountUserId);
    if (previous.id !== attempt.session) throw new Error("Invalid prior checkout");
    // Changing plan while a checkout is open closes that checkout first, so one account can
    // never pay for both plans.
    if (
      previous.status === "open" &&
      !previous.subscription &&
      (previous.metadata?.tngo_plan_interval ?? "month") !== interval
    )
      previous = await expireCheckoutSession(previous.id, accountUserId);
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
  const returnUrl =
    accountSiteOrigin() +
    (returnPath === "/welcome" ? "/welcome?checkout=return" : "/account/billing");
  const body = new URLSearchParams({
    mode: "subscription",
    expires_at: String(attempt.expires),
    success_url: returnUrl,
    cancel_url: returnUrl,
    "line_items[0][price]": await membershipPriceId(interval),
    "line_items[0][quantity]": "1",
    "metadata[tngo_plan_interval]": interval,
    "subscription_data[metadata][tngo_plan_id]": membershipPlan,
    "subscription_data[metadata][tngo_plan_interval]": interval,
    "subscription_data[metadata][tngo_account_user_id]": accountUserId,
    client_reference_id: accountUserId,
  });
  const session = await stripeRequest<CheckoutSession>("/v1/checkout/sessions", {
    method: "POST",
    body,
    headers: { "idempotency-key": `membership-checkout:${attempt.id}:${interval}` },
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
