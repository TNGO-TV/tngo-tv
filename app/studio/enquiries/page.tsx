"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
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
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    const query = filter ? `?status=${encodeURIComponent(filter)}` : "";
    const response = await fetch(`/api/studio/brand-enquiries${query}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Brand enquiries could not be loaded.");
    const payload = (await response.json()) as { enquiries: Enquiry[] };
    setEnquiries(payload.enquiries);
  }, [filter]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      void load()
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Brand enquiries could not be loaded."))
        .finally(() => setLoading(false));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [load]);

  async function changeStatus(enquiry: Enquiry, status: string) {
    setWorkingId(enquiry.id);
    setError("");
    try {
      const response = await fetch(`/api/studio/brand-enquiries/${encodeURIComponent(enquiry.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, expectedVersion: enquiry.version }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { message?: string };
        throw new Error(payload.message ?? "The enquiry could not be updated.");
      }
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The enquiry could not be updated.");
    } finally {
      setWorkingId("");
    }
  }

  return (
    <main className="enquiryStudioShell">
      <aside className="enquiryStudioRail">
        <Link className="studioBrand" href="/" aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" /><span>OPS</span>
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
          <label>Status<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All</option><option value="new">New</option><option value="reviewed">Reviewed</option><option value="forwarded">Forwarded</option><option value="closed">Closed</option><option value="spam">Spam</option></select></label>
        </header>

        {error && <div className="enquiryStudioAlert" role="alert">{error}</div>}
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
                  <dl><div><dt>From</dt><dd>{enquiry.senderName} · <a href={`mailto:${enquiry.replyEmail}`}>{enquiry.replyEmail}</a></dd></div><div><dt>Route</dt><dd>{enquiry.recipientLabel} · {enquiry.recipientEmail}</dd></div><div><dt>Received</dt><dd>{new Date(enquiry.createdAt).toLocaleString()}</dd></div></dl>
                  <footer>
                    <a href={mailto}>Prepare brand email ↗</a>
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
