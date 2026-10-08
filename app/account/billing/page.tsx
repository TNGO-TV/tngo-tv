import CreatorSubscriptionPanel from "./subscription-panel";
import { getD1 } from "../../../db";
import { getCustomerNativeInvoiceHistory } from "../../../lib/server/odoo-native-invoices";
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
  let nativeInvoices;
  try { nativeInvoices = await getCustomerNativeInvoiceHistory(getD1().withSession("first-primary"), user.accountUserId); }
  catch { nativeInvoices = null; }
  return <><SiteHeader /><main className="customerBilling">
    <a href="/account">← Your account</a><p className="billingEyebrow">Your TNGO account</p><h1>Billing history</h1>
    <p>View your course orders and payment status.</p>
    <p className="billingNotice">Beta checkout uses test payments. No live payment is collected.</p>
    <section aria-labelledby="billing-orders"><h2 id="billing-orders">Course orders</h2>
      {billing.orders.length ? <ul>{billing.orders.map(order => <li key={order.orderId}>
        <div><h3>{order.title}</h3><p>{labels[order.status] ?? "Status unavailable"}</p><small>{order.createdAt}</small></div>
        <div><strong>{money(order.amountMinor)}</strong><span>USD · test order</span><a href={order.statusHref}>View order →</a></div>
      </li>)}</ul> : <p>You have no course orders yet.</p>}
      {billing.hasMore && <p>Showing your latest 50 orders.</p>}
    </section>
    <CreatorSubscriptionPanel />
    <section aria-labelledby="billing-native-invoices"><h2 id="billing-native-invoices">Odoo invoice records</h2>
      <p>Verified observations for your Creator subscription. Account balances and invoice downloads are not connected.</p>
      {!nativeInvoices ? <p role="alert">Invoice records could not load. Your subscription controls remain available. <a href="/account/billing">Reload invoice records</a></p>
        : !nativeInvoices.records.length ? <p>No Creator invoice records are available yet.</p>
        : <ul>{nativeInvoices.records.map(record => <li key={record.invoiceId}>
          {record.native ? <>
            <div><h3>{record.native.number ?? "Invoice awaiting a number"}</h3>
              <p>{record.native.state === "posted" ? "Posted in Odoo" : record.native.state === "cancel" ? "Canceled in Odoo" : "Draft in Odoo"}</p>
              <p>{record.native.reconciliation === "matched" ? "Payment records match this observation."
                : record.native.reconciliation === "held" ? "Payment reconciliation is on hold." : "Payment reconciliation is pending."}</p>
              {record.status === "source_changed" && <p>A newer payment update needs invoice reconciliation.</p>}
              <small>Observed {record.native.observedAt}</small></div>
            <div><strong>{money(record.native.totalMinor)}</strong><span>USD · test-source invoice</span>
              <span>Remaining on invoice: {money(record.native.residualMinor)}</span>
              <span>Posted credit notes: {money(record.native.refundedMinor)}</span></div>
          </> : <div><h3>Invoice not linked</h3><p>A verified Odoo invoice has not been linked to this subscription period.</p></div>}
        </li>)}</ul>}
      {nativeInvoices?.hasMore && <p>Showing your latest 50 invoice records.</p>}
    </section>
  </main></>;
}
