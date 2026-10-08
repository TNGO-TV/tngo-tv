"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import "./enquiries.css";

type Enquiry = {
  id: string;
  publicReference: string;
  recipientLabel: string;
  recipientEmail: string;
  senderName: string;
  replyEmail: string;
  country: string;
  subject: string;
  message: string;
  status: string;
  version: number;
  handledBy: string | null;
  handledAt: string | null;
  createdAt: string;
  channelName: string;
  channelSlug: string;
};

export default function BrandEnquiriesPage() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [deliveryNotice, setDeliveryNotice] = useState("");
  const [filter, setFilter] = useState("");
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const query = filter ? `?status=${encodeURIComponent(filter)}` : "";
    const response = await fetch(`/api/studio/brand-enquiries${query}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Brand enquiries could not be loaded.");
    const payload = (await response.json()) as { enquiries: Enquiry[] };
    if (sequence === loadSequence.current) setEnquiries(payload.enquiries);
  }, [filter]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    const sequence = loadSequence.current + 1;
    try { await load(); }
    catch (reason) {
      if (sequence === loadSequence.current) setError(reason instanceof Error ? reason.message : "Brand enquiries could not be loaded.");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => { void refresh(); });
    return () => { window.cancelAnimationFrame(frame); loadSequence.current += 1; };
  }, [refresh]);

  async function changeStatus(enquiry: Enquiry, status: string) {
    setWorkingId(enquiry.id);
    setError("");
    setDeliveryNotice("");
    try {
      const response = await fetch(`/api/studio/brand-enquiries/${encodeURIComponent(enquiry.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, expectedVersion: enquiry.version }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { message?: string };
        if (response.status === 409) {
          await load();
          throw new Error("This enquiry changed. The latest status is loaded; review it before retrying.");
        }
        throw new Error(payload.message ?? "The enquiry could not be updated.");
      }
      const result = (await response.json()) as { enquiry?: { deliveryState?: string } };
      if (result.enquiry?.deliveryState === "held_reconciliation_required") {
        setDeliveryNotice("Status saved. CRM delivery is held for reconciliation. Review does not retry delivery; confirm any existing CRM lead before resuming it.");
      } else if (result.enquiry?.deliveryState === "blocked") {
        setDeliveryNotice("Status saved. CRM delivery is blocked by the enquiry status or withdrawn consent.");
      }
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The enquiry could not be updated.");
    } finally {
      setWorkingId("");
    }
  }

  async function requestReconciliation(enquiry: Enquiry) {
    setWorkingId(enquiry.id); setError(""); setDeliveryNotice("");
    try {
      const status = await fetch(`/api/studio/odoo-enquiries/reconciliation?enquiryId=${encodeURIComponent(enquiry.id)}`, { cache: "no-store" });
      const candidate = await status.json() as { available?: boolean; eventId?: string; expectedVersion?: number; reason?: string };
      if (!status.ok || !candidate.available || !candidate.eventId || candidate.expectedVersion !== enquiry.version) {
        throw new Error(candidate.reason === "routing_unavailable" ? "CRM routing is not configured for reconciliation." : "This enquiry cannot be reconciled in its current state. Refresh and review its consent and delivery history.");
      }
      const response = await fetch("/api/studio/odoo-enquiries/reconciliation", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId: candidate.eventId, expectedVersion: enquiry.version }) });
      if (!response.ok) throw new Error("The reconciliation request could not be saved. Refresh and review the enquiry before retrying.");
      setDeliveryNotice("Reconciliation requested. Delivery remains held until the CRM worker verifies the existing lead or proves creation had not started. This request does not send a message or create a lead.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Reconciliation is unavailable."); }
    finally { setWorkingId(""); }
  }

  return (
    <main className="enquiryStudioShell">
      <aside className="enquiryStudioRail">
        <Link className="studioBrand" href="/" aria-label="TNGO TV home">
          <img src="/branding/tngo-white.png" alt="TNGO" /><span>OPS</span>
        </Link>
        <nav aria-label="Operations Room navigation">
          <Link href="/studio">Control room</Link>
          <Link href="/studio/intake">Media intake</Link>
          <Link href="/studio/partners">Partner messages</Link>
          <Link className="current" href="/studio/enquiries">Brand enquiries</Link>
        </nav>
        <div className="enquiryStudioBoundary"><b>OWNER ONLY</b><span>Personal contact details never appear on public channel pages.</span></div>
      </aside>

      <div className="enquiryStudioMain">
        <header className="enquiryStudioHeader">
          <div><p>OPERATIONS ROOM · OFFICIAL CHANNELS</p><h1>Brand enquiries</h1></div>
          <button type="button" disabled={loading || Boolean(workingId)} onClick={() => void refresh()}>Refresh enquiries</button>
          <label>Status<select disabled={Boolean(workingId)} value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All</option><option value="new">New</option><option value="reviewed">Reviewed</option><option value="forwarded">Forwarded</option><option value="closed">Closed</option><option value="spam">Spam</option></select></label>
        </header>

        {error && <div className="enquiryStudioAlert" role="alert">{error}</div>}
        {deliveryNotice && <p role="status">{deliveryNotice}</p>}
        {loading ? (
          <div className="enquiryStudioEmpty">Loading secure enquiries…</div>
        ) : enquiries.length === 0 ? (
          <div className="enquiryStudioEmpty">No enquiries match this view.</div>
        ) : (
          <section className="enquiryList" aria-label="Brand enquiries">
            {enquiries.map((enquiry) => {
              const mailto = `mailto:${enquiry.recipientEmail}?subject=${encodeURIComponent(`[${enquiry.publicReference}] ${enquiry.subject}`)}&body=${encodeURIComponent(`${enquiry.message}\n\n—\n${enquiry.senderName}\n${enquiry.replyEmail}${enquiry.country ? `\n${enquiry.country}` : ""}`)}`;
              return (
                <article key={enquiry.id}>
                  <header><div><span>{enquiry.channelName}</span><b>{enquiry.publicReference}</b></div><i className={enquiry.status}>{enquiry.status}</i></header>
                  <h2>{enquiry.subject}</h2>
                  <p>{enquiry.message}</p>
                  <dl><div><dt>From</dt><dd>{enquiry.senderName} · <a href={`mailto:${enquiry.replyEmail}`}>{enquiry.replyEmail}</a></dd></div><div><dt>Route</dt><dd>{enquiry.recipientLabel}{enquiry.recipientEmail && ` · ${enquiry.recipientEmail}`}</dd></div><div><dt>Received</dt><dd>{new Date(enquiry.createdAt).toLocaleString()}</dd></div></dl>
                  <footer>
                    {enquiry.recipientEmail && <a href={mailto}>Prepare brand email ↗</a>}
                    {enquiry.channelSlug === "tngo-originals" && enquiry.version > 1 && ["reviewed", "forwarded"].includes(enquiry.status)
                      && <button type="button" disabled={Boolean(workingId)} onClick={() => void requestReconciliation(enquiry)}>Request CRM reconciliation</button>}
                    <button type="button" disabled={workingId === enquiry.id} onClick={() => void changeStatus(enquiry, "reviewed")}>Reviewed</button>
                    <button type="button" disabled={workingId === enquiry.id} onClick={() => void changeStatus(enquiry, "forwarded")}>Forwarded</button>
                    <button type="button" disabled={workingId === enquiry.id} onClick={() => void changeStatus(enquiry, "closed")}>Close</button>
                    <button type="button" disabled={workingId === enquiry.id} onClick={() => void changeStatus(enquiry, "spam")}>Spam</button>
                  </footer>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
