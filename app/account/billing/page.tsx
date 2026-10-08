import CreatorSubscriptionPanel from "./subscription-panel";
import NativeInvoicePanel from "./native-invoice-panel";
import { getD1 } from "../../../db";
import { getCustomerBillingHistory } from "../../../lib/server/customer-billing";
import { requireCustomerUser } from "../../customer-auth";
import { SiteHeader } from "../../site-header";
import "./billing.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Billing history | TNGO", robots: { index: false, follow: false } };
const labels: Record<string, string> = { creating: "Preparing checkout", open: "Checkout open", processing: "Payment pending",
  paid: "Payment confirmed", expired: "Checkout expired", failed: "Payment failed", refunded: "Refunded",
  disputed: "Under review", verification_pending: "Payment confirmation pending" };
const money = (minor: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
export default async function BillingPage() {
  const user = await requireCustomerUser("/account/billing");
  let billing;
  try { billing = await getCustomerBillingHistory(getD1().withSession("first-primary"), user.accountUserId); }
  catch { return <><SiteHeader /><main className="customerBilling"><a href="/account">← Your account</a><h1>Billing history</h1>
    <p role="alert">Your billing history could not load.</p><a href="/account/billing">Try again</a></main></>; }
  return <><SiteHeader /><main className="customerBilling">
    <a href="/account">← Your account</a><p className="billingEyebrow">Your TNGO account</p><h1>Billing history</h1>
    <p>View your course orders and payment status.</p>
    <p className="billingNotice">Beta checkout uses test payments. No live payment is collected.</p>
    <section aria-labelledby="billing-orders"><h2 id="billing-orders">Course orders</h2>
      {billing.orders.length ? <ul>{billing.orders.map(order => <li key={order.orderId}>
        <div><h3>{order.title}</h3><p>{labels[order.status] ?? "Status unavailable"}</p><small>{order.createdAt}</small></div>
        <div><strong>{money(order.amountMinor)}</strong><span>USD · test order</span>{order.refundedMinor !== null && order.refundedMinor > 0 && <span>{money(order.refundedMinor)} refunded</span>}<a href={order.statusHref}>View order →</a></div>
      </li>)}</ul> : <p>You have no course orders yet.</p>}
      {billing.hasMore && <p>Showing your latest 50 orders.</p>}
    </section>
    <CreatorSubscriptionPanel />
    <NativeInvoicePanel />
  </main></>;
}
