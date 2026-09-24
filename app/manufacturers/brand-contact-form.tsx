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
}: {
  slug: string;
  brandName: string;
  recipients: ReadonlyArray<ContactRecipient>;
  officialContactUrl: string;
}) {
  const id = useId();
  const submissionKey = useRef(crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");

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
        <p>CONTACT THE OFFICIAL CHANNEL</p>
        <h2 id={`${id}-heading`}>Interested in {brandName}?</h2>
        <p className="brandContactLead">
          Send a secure enquiry from this channel. TNGO records the message for accountable routing to the official brand team.
        </p>
        <div className="brandContactRoute">
          <span>SECURE TNGO ENQUIRY</span>
          <strong>One form. One receipt. The correct official channel.</strong>
          <small>Your contact details are visible only inside TNGO Operations and are never published.</small>
        </div>
        <a href={officialContactUrl} target="_blank" rel="noreferrer">Open {brandName}’s official contact page ↗</a>
      </div>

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
            <select name="enquiryRoute" defaultValue={recipients[0]?.id ?? ""} required>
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
          <input name="subject" maxLength={160} required />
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
          <span>I consent to TNGO securely storing and routing this enquiry to {brandName}’s official channel team.</span>
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "Submitting securely…" : `Submit for routing to ${brandName}`} <b>→</b>
        </button>
        <small>TNGO does not publish your message or add you to a marketing list.</small>
        {error && <small className="brandContactError" role="alert">{error}</small>}
        {reference && (
          <div className="brandContactReceipt" role="status" aria-live="polite">
            <b>Enquiry received</b>
            <span>Keep this reference: {reference}</span>
          </div>
        )}
      </form>
    </section>
  );
}
