import { logError } from "../../../lib/server/log";
import CreatorSubscriptionPanel from "./subscription-panel";
import { getD1 } from "../../../db";
import { getCustomerBillingHistory } from "../../../lib/server/customer-billing";
import { requireCustomerUser } from "../../customer-auth";
import { PageHead } from "../../ui/page-head";
import "./billing.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Billing history | TNGO TV",
  robots: { index: false, follow: false },
};
const labels: Record<string, string> = {
  creating: "Preparing checkout",
  open: "Checkout open",
  processing: "Payment pending",
  paid: "Payment confirmed",
  expired: "Checkout expired",
  failed: "Payment failed",
  refunded: "Refunded",
  disputed: "Under review",
  verification_pending: "Payment confirmation pending",
};
const money = (minor: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
const day = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};
type Row = { key: string; text: string; href?: string };

/** Billing history: one line per course order, then the membership and creator subscriptions. */
export default async function BillingPage() {
  const user = await requireCustomerUser("/account/billing");
  let rows: Row[];
  try {
    const billing = await getCustomerBillingHistory(
      getD1().withSession("first-primary"),
      user.accountUserId,
    );
    rows = billing.orders.map((order) => ({
      key: order.orderId,
      href: order.statusHref,
      text: [
        order.title,
        labels[order.status] ?? "Status unavailable",
        day(order.createdAt),
        money(order.amountMinor) +
          (order.refundedMinor ? ` (${money(order.refundedMinor)} refunded)` : ""),
      ].join("  ·  "),
    }));
    if (!rows.length) rows = [{ key: "none", text: "You have no course orders yet." }];
    if (billing.hasMore) rows.push({ key: "more", text: "Showing your latest 50 orders." });
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.billing.render", error);
    rows = [
      { key: "error", text: "Your billing history could not load.", href: "/account/billing" },
    ];
  }
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        narrow
        crumbs={[{ label: "Account", href: "/account" }, { label: "Billing" }]}
        eyebrow="Member account"
        title="Billing"
      >
        <div className="tv-actions mt-6">
          <a className="tv-btn-ghost" href="/account">
            Your account
          </a>
          <a className="tv-btn-ghost" href="/account/invoices">
            Invoices
          </a>
        </div>
      </PageHead>
      <section className="tv-section" aria-labelledby="billing-history">
        <div className="tv-container tv-container--narrow">
          <h2 id="billing-history" className="tv-h2">
            Course orders
          </h2>
          <ul className="mt-6 grid gap-3">
            {rows.map((row) => (
              <li key={row.key} className="tv-panel text-sm text-white">
                {row.href ? (
                  <a href={row.href} className="hover:text-tv-lime">
                    {row.text}
                  </a>
                ) : (
                  row.text
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="tv-section">
        <div className="tv-container tv-container--narrow">
          <CreatorSubscriptionPanel />
        </div>
      </section>
    </main>
  );
}
