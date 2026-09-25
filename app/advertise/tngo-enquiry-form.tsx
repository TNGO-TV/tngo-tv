"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { TNGO_ENQUIRY_CONSENT } from "../../lib/domain/tngo-enquiries";

function responseFields(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function TngoEnquiryForm() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const retry = useRef<{ fingerprint: string; key: string } | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/tngo-enquiries", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = responseFields(await response.json());
        if (!controller.signal.aborted) setAvailable(response.ok && body?.available === true);
      }).catch(() => { if (!controller.signal.aborted) setAvailable(false); });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || available !== true) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const payload = {
      name: String(values.get("name") ?? ""), replyEmail: String(values.get("replyEmail") ?? ""),
      country: String(values.get("country") ?? ""), subject: String(values.get("subject") ?? ""),
      message: String(values.get("message") ?? ""), consentConfirmed: values.get("consentConfirmed") === "yes",
      website: String(values.get("website") ?? ""),
    };
    const fingerprint = JSON.stringify(payload);
    const key = retry.current?.fingerprint === fingerprint ? retry.current.key : crypto.randomUUID();
    retry.current = { fingerprint, key };
    submitting.current = true; setBusy(true); setError(""); setReference("");
    try {
      const response = await fetch("/api/v1/tngo-enquiries", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: fingerprint,
      });
      const body = responseFields(await response.json());
      if (!response.ok || body?.accepted !== true || typeof body.reference !== "string" || !/^TNGO-[A-Z0-9-]{8,32}$/.test(body.reference)) {
        throw new Error(response.status === 429 ? "Please wait before submitting another enquiry." : "Your enquiry could not be saved. Your entries are still here; please try again.");
      }
      setReference(body.reference); retry.current = null; form.reset();
    } catch (reason) {
      setError(reason instanceof Error && reason.message.startsWith("Please wait") ? reason.message : "Your enquiry could not be saved. Your entries are still here; please try again.");
    } finally { submitting.current = false; setBusy(false); }
  }

  return <section className="tngoEnquiryCard" aria-labelledby="tngo-enquiry-form-heading">
    <p className="tngoEnquiryEyebrow">TNGO ADVERTISING &amp; SPONSORSHIPS</p><h2 id="tngo-enquiry-form-heading">What are you planning?</h2>
    {available !== true && <p role="status">{available === null ? "Checking enquiry availability…" : "Enquiries are temporarily unavailable. Please try again later."}</p>}
    <form onSubmit={submit}><fieldset disabled={busy || available !== true}>
      <div className="tngoEnquirySplit"><label>Your name<input name="name" autoComplete="name" maxLength={120} required /></label><label>Your email<input name="replyEmail" type="email" autoComplete="email" maxLength={254} required /></label></div>
      <label>Country or region <small>Optional</small><input name="country" autoComplete="country-name" maxLength={100} /></label>
      <label>Subject<input name="subject" maxLength={160} required /></label>
      <label>Message<textarea name="message" rows={7} minLength={10} maxLength={2000} required /></label>
      <label className="tngoEnquiryTrap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <label className="tngoEnquiryConsent"><input name="consentConfirmed" type="checkbox" value="yes" required /><span>{TNGO_ENQUIRY_CONSENT}</span></label>
      <button type="submit">{busy ? "Saving your enquiry…" : "Send enquiry to TNGo →"}</button>
    </fieldset><p className="tngoEnquiryPrivacy">Your message stays private. This does not subscribe you to marketing emails.</p>
    {error && <p role="alert" className="tngoEnquiryError">{error}</p>}
    {reference && <div role="status" className="tngoEnquiryReceipt"><strong>Enquiry received</strong><span>Keep your reference: {reference}</span><p>Your enquiry has been saved for the TNGo team. This receipt does not confirm a booking or an email delivery.</p></div>}
    </form>
  </section>;
}
