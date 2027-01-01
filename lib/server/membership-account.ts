import { getD1 } from "../../db";
import { CommerceError } from "../domain/commerce-policy";
import {
  complimentaryMembership,
  membershipState,
  type MembershipStateRow,
} from "./membership-state";
import { stripeRequest } from "./stripe-academy";

async function accountSubscription(
  account: string,
  session = getD1().withSession("first-primary"),
) {
  return session
    .prepare(
      `SELECT stripe_customer_id AS customer,stripe_subscription_id AS subscription,
   version,status,current_period_end AS periodEnd,cancel_at_period_end AS cancelAtPeriodEnd FROM memberships WHERE account_user_id=?`,
    )
    .bind(account)
    .first<
      MembershipStateRow & {
        customer: string;
        subscription: string;
        version: number;
      }
    >();
}
type ProviderInvoice = {
  id: string;
  object: string;
  customer: string;
  subscription?: string;
  parent?: { subscription_details?: { subscription: string } };
  livemode: boolean;
  created: number;
  number: string | null;
  status: string;
  hosted_invoice_url: string | null;
};
export async function membershipAccount(account: string) {
  const session = getD1().withSession("first-primary");
  const row = await accountSubscription(account, session);
  const membership = membershipState(row);
  const gift = membership.active ? null : await complimentaryMembership(session, account);
  const invoices: {
    id: string;
    number: string;
    date: string;
    status: string;
    url: string | null;
  }[] = [];
  if (row) {
    const query = new URLSearchParams({
      customer: row.customer,
      subscription: row.subscription,
      limit: "100",
    });
    let more = true;
    while (more) {
      const page = await stripeRequest<{ data: ProviderInvoice[]; has_more: boolean }>(
        "/v1/invoices?" + query,
      );
      for (const invoice of page.data) {
        if (
          invoice.object !== "invoice" ||
          invoice.livemode !== false ||
          invoice.customer !== row.customer ||
          (invoice.parent?.subscription_details?.subscription ?? invoice.subscription) !==
            row.subscription ||
          !/^in_[a-zA-Z0-9]+$/.test(invoice.id) ||
          invoices.some((i) => i.id === invoice.id)
        )
          throw new Error("Invalid membership invoice");
        const url = invoice.hosted_invoice_url ? URL.parse(invoice.hosted_invoice_url) : null;
        invoices.push({
          id: invoice.id,
          number: invoice.number ?? invoice.id,
          date: new Date(invoice.created * 1000).toISOString(),
          status: invoice.status,
          url:
            url?.protocol === "https:" &&
            url.origin === "https://invoice.stripe.com" &&
            !url.username &&
            !url.password
              ? url.href
              : null,
        });
      }
      more = page.has_more;
      if (more) {
        const last = page.data.at(-1);
        if (!last) throw new Error("Invalid invoice page");
        query.set("starting_after", last.id);
      }
    }
  }
  return {
    ...membership,
    ...(gift ? { complimentary: gift } : {}),
    status: row?.status ?? null,
    version: row?.version ?? 0,
    invoices,
  };
}
export async function requestMembershipRenewal(account: string, action: unknown, version: unknown) {
  if ((action !== "cancel" && action !== "resume") || !Number.isSafeInteger(version))
    throw new CommerceError("INVALID_INPUT");
  const row = await accountSubscription(account);
  if (!row || row.version !== version || !["active", "past_due"].includes(row.status))
    throw new CommerceError("MEMBERSHIP_CHANGED", 409);
  const cancel = action === "cancel";
  if (Boolean(row.cancelAtPeriodEnd) === cancel) throw new CommerceError("MEMBERSHIP_CHANGED", 409);
  const observed = await stripeRequest<{
    id: string;
    customer: string;
    livemode: boolean;
    cancel_at_period_end: boolean;
  }>("/v1/subscriptions/" + encodeURIComponent(row.subscription), {
    method: "POST",
    body: new URLSearchParams({ cancel_at_period_end: String(cancel) }),
    headers: { "idempotency-key": `membership-${row.subscription}-${row.version}-${action}` },
  });
  if (
    observed.id !== row.subscription ||
    observed.customer !== row.customer ||
    observed.livemode !== false ||
    observed.cancel_at_period_end !== cancel
  )
    throw new Error("Membership update unconfirmed");
}

export async function membershipPaymentMethod(account: string, version: unknown) {
  const row = await accountSubscription(account);
  if (!row || row.version !== version) throw new CommerceError("MEMBERSHIP_CHANGED", 409);
  const returnUrl = "https://tngo.tv/account/billing";
  const session = await stripeRequest<{
    object: string;
    customer: string;
    livemode: boolean;
    url: string;
  }>("/v1/billing_portal/sessions", {
    method: "POST",
    body: new URLSearchParams({
      customer: row.customer,
      return_url: returnUrl,
      "flow_data[type]": "payment_method_update",
      "flow_data[after_completion][type]": "redirect",
      "flow_data[after_completion][redirect][return_url]": returnUrl,
    }),
  });
  const url = URL.parse(session.url);
  if (
    session.object !== "billing_portal.session" ||
    session.customer !== row.customer ||
    session.livemode !== false ||
    url?.protocol !== "https:" ||
    url.origin !== "https://billing.stripe.com" ||
    url.username ||
    url.password
  )
    throw new Error("Invalid billing portal session");
  return { url: url.href };
}
