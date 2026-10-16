"use client";

import { FormEvent, useId, useRef, useState } from "react";

type ContactRecipient = {
  id: string;
  label: string;
};

export function BrandContactForm({
  slug,
  brandName,
  recipients,
  officialContactUrl,
  baseline = false,
}: {
  slug: string;
  brandName: string;
  recipients: ReadonlyArray<ContactRecipient>;
  officialContactUrl: string;
  baseline?: boolean;
}) {
  const id = useId();
  const submissionKey = useRef(crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [enquiryRoute, setEnquiryRoute] = useState(recipients[0]?.id ?? "");
  const [subject, setSubject] = useState("");
  function openEnquiry(topic: string) {
    setEnquiryRoute(recipients.find(recipient => /sales/i.test(recipient.id + recipient.label))?.id ?? recipients[0]?.id ?? "");
    setSubject(topic === "Dealers" ? "Dealer enquiry" : "");
    setExpanded(true);
  }

  async function submitEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setSubmitting(true);
    setError("");
    setReference("");
    try {
      const response = await fetch(
        `/api/v1/channels/${encodeURIComponent(slug)}/contact-enquiries`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": submissionKey.current,
          },
          body: JSON.stringify({
            routeId: String(values.get("enquiryRoute") ?? ""),
            name: String(values.get("name") ?? ""),
            replyEmail: String(values.get("replyEmail") ?? ""),
            country: String(values.get("country") ?? ""),
            subject: String(values.get("subject") ?? ""),
            message: String(values.get("message") ?? ""),
            consentConfirmed: values.get("consentConfirmed") === "yes",
            website: String(values.get("website") ?? ""),
          }),
        },
      );
      const payload = (await response.json()) as { reference?: string; message?: string };
      if (!response.ok || !payload.reference) {
        throw new Error(payload.message ?? "Your enquiry could not be saved.");
      }
      setReference(payload.reference);
      form.reset();
      submissionKey.current = crypto.randomUUID();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your enquiry could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="brandContact" aria-labelledby={`${id}-heading`}>
      <div className="brandContactIntro">
        <h2 id={`${id}-heading`}>Contact {brandName}</h2>
        {baseline ? <p>Your message reaches the right team. Their email addresses stay private.</p> : <a href={officialContactUrl} target="_blank" rel="noreferrer">Visit {brandName}’s contact page</a>}
      </div>

      {baseline && <><button className="brandPhoneContact" type="button" onClick={() => openEnquiry("")}>Contact {brandName}</button><div className="brandContactActions"><button type="button" onClick={() => openEnquiry("Sales")}>Sales</button><button type="button" onClick={() => openEnquiry("Dealers")}>Dealers</button><button type="button" onClick={() => openEnquiry("")}>Send an enquiry</button></div></>}
      <details className="brandContactDetails" open={baseline ? expanded : undefined} onToggle={event => { if (baseline) setExpanded(event.currentTarget.open); }}>
      <summary>{baseline ? "Enquiry form" : "Send an enquiry"}</summary>
      <form className="brandContactForm" onSubmit={submitEnquiry}>
        <div className="brandContactSplit">
          <label>
            <span>Your name</span>
            <input name="name" autoComplete="name" maxLength={120} required />
          </label>
          <label>
            <span>Your email</span>
            <input name="replyEmail" type="email" autoComplete="email" maxLength={254} required />
          </label>
        </div>
        <div className="brandContactSplit">
          <label>
            <span>Enquiry type</span>
            <select name="enquiryRoute" value={enquiryRoute} onChange={event => setEnquiryRoute(event.target.value)} required>
              {recipients.map((recipient) => <option value={recipient.id} key={recipient.id}>{recipient.label}</option>)}
            </select>
          </label>
          <label>
            <span>Country or region</span>
            <input name="country" autoComplete="country-name" maxLength={100} />
          </label>
        </div>
        <label>
          <span>Subject</span>
          <input name="subject" value={subject} onChange={event => setSubject(event.target.value)} maxLength={160} required />
        </label>
        <label>
          <span>Message</span>
          <textarea name="message" rows={7} minLength={10} maxLength={2000} required />
        </label>
        <label className="brandContactHoneypot" aria-hidden="true">
          <span>Website</span>
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
        <label className="brandContactConsent">
          <input name="consentConfirmed" type="checkbox" value="yes" required />
          <span>Allow TNGO to store this enquiry and pass it to {brandName}.</span>
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "Sending…" : "Send enquiry"} <b>→</b>
        </button>
        {error && <small className="brandContactError" role="alert">{error}</small>}
        {reference && (
          <div className="brandContactReceipt" role="status" aria-live="polite">
            <b>Enquiry received</b>
            <span>Keep this reference: {reference}</span>
          </div>
        )}
      </form>
      </details>
    </section>
  );
}
