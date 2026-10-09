"use client";
import { useCallback, useEffect, useState } from "react";
import "./advertising-accounting.css";
type Bill = { id: string; headline: string; status: string; amountMinor: number; totalMinor: number | null; currency: string; checkoutUrl: string | null;
  refundedMinor: number; invoice: boolean; creditNote: boolean; createdAt: string };
type Reviewed = { messageId: string; messageVersion: number; contentSha256: string; headline: string };
type Sponsor = { channelId: string; channelName: string; accountUserId: string; email: string };
const money = (minor: number | null) => minor === null ? "Pending" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
const labels: Record<string, string> = { creating: "Creating in Odoo", quoted: "Ready to pay", payment_pending: "Payment pending", paid: "Paid", partially_refunded: "Partly refunded", refunded: "Refunded", disputed: "Disputed" };
const messages: Record<string, string> = {
  SPONSOR_MESSAGE_NOT_APPROVED: "That sponsor message is not approved at its current version.",
  SPONSOR_NOT_ELIGIBLE: "That sponsor is not an active verified channel admin.",
  SPONSOR_BILL_INVALID: "Check the sponsor, message and amount (at least $1.00).",
  SPONSOR_PAYMENT_UNVERIFIED: "The payment could not be verified. Nothing was recorded.",
  ODOO_SYNC_BUSY: "Odoo is being updated for this bill. Try again in a moment.",
};
type Json = Record<string, unknown>;
async function call(endpoint: string, method: string, body?: unknown): Promise<Json> {
  const response = await fetch(endpoint, { method, cache: "no-store", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const value = await response.json().catch(() => ({})) as Json;
  if (!response.ok) throw Object.assign(new Error(String(value.code ?? "FAILED")), { code: String(value.code ?? "FAILED"), status: response.status });
  return value;
}

/** Test-site sponsor billing: Stripe takes the payment, Odoo keeps the books. Hidden where not configured. */
export function SponsorBillingPanel({ owner = false }: { owner?: boolean }) {
  const endpoint = owner ? "/api/studio/sponsor-billing" : "/api/account/sponsor-billing";
  const [bills, setBills] = useState<Bill[] | null>(null), [hidden, setHidden] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [reviewed, setReviewed] = useState<Reviewed[]>([]), [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [message, setMessage] = useState(""), [sponsor, setSponsor] = useState(""), [amount, setAmount] = useState("");
  const load = useCallback(async () => {
    try {
      const value = await call(endpoint, "GET"); setBills(value.records as Bill[]);
      if (owner) { const options = await call("/api/studio/advertising-accounting", "GET").catch((): Json => ({})); setReviewed((options.reviewed as Reviewed[] | undefined) ?? []); setSponsors((options.sponsors as Sponsor[] | undefined) ?? []); }
    } catch (reason) { if ((reason as { status?: number }).status === 404) setHidden(true); else setError("Sponsor billing could not load. Refresh to try again."); }
  }, [endpoint, owner]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  async function act(action: string, body: Record<string, unknown>, done: string) {
    if (busy) return; setBusy(true); setError(""); setNotice("");
    try { const result = await call(endpoint, "POST", { action, ...body }); setNotice(done); await load(); return result; }
    catch (reason) { setError(messages[(reason as { code?: string }).code ?? ""] ?? "That did not work. Refresh and try again."); }
    finally { setBusy(false); }
  }
  async function download(id: string, kind: "invoice" | "credit") {
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: kind, id }) });
      if (!response.ok || response.headers.get("content-type") !== "application/pdf") throw new Error();
      const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
      link.href = url; link.download = `tngo-sponsorship-${kind}.pdf`; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("The PDF is not available yet. Refresh and try again."); } finally { setBusy(false); }
  }
  if (hidden) return null;
  const chosen = reviewed.find(r => r.messageId === message), who = sponsors.find(s => s.channelId + "|" + s.accountUserId === sponsor);
  const cents = Math.round(Number(amount) * 100);
  return <section className="adAccounting" aria-labelledby="sponsor-billing-heading">
    <p className="studioKicker">TEST BILLING · STRIPE PAYMENT · ODOO ACCOUNTING</p>
    <h2 id="sponsor-billing-heading">{owner ? "Bill a sponsor" : "Sponsorship invoices"}</h2>
    {error && <p role="alert" className="adAccountingError">{error}</p>}{notice && <p role="status">{notice}</p>}
    {owner && <form onSubmit={event => { event.preventDefault(); if (chosen && who && cents >= 100) void act("create", { messageId: chosen.messageId, messageVersion: chosen.messageVersion, contentSha256: chosen.contentSha256,
      sponsorChannelId: who.channelId, sponsorAccountUserId: who.accountUserId, amountMinor: cents, idempotencyKey: "bill-" + chosen.messageId.slice(-12) + "-" + chosen.messageVersion + "-" + cents + "-" + who.channelId.slice(-12) }, "Quotation created in Odoo. The sponsor can now pay it."); }}>
      <label>Approved sponsor message<select value={message} onChange={event => setMessage(event.target.value)} disabled={busy}><option value="">Choose…</option>
        {reviewed.map(r => <option key={r.messageId} value={r.messageId}>{r.headline}</option>)}</select></label>
      <label>Sponsor<select value={sponsor} onChange={event => setSponsor(event.target.value)} disabled={busy}><option value="">Choose…</option>
        {sponsors.map(s => <option key={s.channelId + s.accountUserId} value={s.channelId + "|" + s.accountUserId}>{s.channelName} ({s.email})</option>)}</select></label>
      <label>Price (USD)<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} disabled={busy} placeholder="250.00"/></label>
      <button type="submit" disabled={busy || !chosen || !who || !(cents >= 100)}>Create quotation in Odoo</button>
    </form>}
    {bills === null ? <p role="status">Loading…</p> : !bills.length ? <p>No sponsorship invoices yet.</p> : <ul className="adAccountingRecords">{bills.map(bill => <li key={bill.id}>
      <h3>{bill.headline}</h3>
      <p><strong>{money(bill.totalMinor ?? bill.amountMinor)}</strong> USD · {labels[bill.status] ?? bill.status}{bill.refundedMinor ? ` · refunded ${money(bill.refundedMinor)}` : ""}</p>
      {!owner && bill.status === "quoted" && <button disabled={busy} onClick={async () => { const result = await act("pay", { id: bill.id }, "Opening secure test checkout…"); if (typeof result?.checkoutUrl === "string") window.location.assign(result.checkoutUrl); }}>Pay with card (test)</button>}
      {!owner && bill.checkoutUrl && <p><a href={bill.checkoutUrl} rel="noreferrer">Open test checkout</a></p>}
      {["payment_pending", "paid", "partially_refunded", "refunded"].includes(bill.status) && <button disabled={busy} onClick={() => void act("refresh", { id: bill.id }, "Payment status checked.")}>Refresh payment status</button>}
      {!owner && bill.invoice && <button disabled={busy} onClick={() => void download(bill.id, "invoice")}>Download invoice PDF</button>}
      {!owner && bill.creditNote && <button disabled={busy} onClick={() => void download(bill.id, "credit")}>Download credit note PDF</button>}
    </li>)}</ul>}
    <p className="adAccountingNote">Test mode only. Payments use Stripe test cards; invoices and credit notes come from Odoo.</p>
  </section>;
}
