"use client";

import { FormEvent, useId, useMemo, useState } from "react";

type ContactRecipient = {
  label: string;
  email: string;
};

export function BrandContactForm({
  brandName,
  recipients,
  officialContactUrl,
}: {
  brandName: string;
  recipients: ReadonlyArray<ContactRecipient>;
  officialContactUrl: string;
}) {
  const id = useId();
  const [selectedEmail, setSelectedEmail] = useState(recipients[0]?.email ?? "");
  const [prepared, setPrepared] = useState(false);
  const selectedRecipient = useMemo(
    () => recipients.find((recipient) => recipient.email === selectedEmail) ?? recipients[0],
    [recipients, selectedEmail],
  );

  function prepareEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecipient) return;

    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const replyEmail = String(values.get("replyEmail") ?? "").trim();
    const country = String(values.get("country") ?? "").trim();
    const subject = String(values.get("subject") ?? "").trim();
    const message = String(values.get("message") ?? "").trim();
    const body = [
      `Hello ${brandName} team,`,
      "",
      message,
      "",
      "—",
      `Name: ${name}`,
      `Reply email: ${replyEmail}`,
      ...(country ? [`Country or region: ${country}`] : []),
      `Enquiry route: ${selectedRecipient.label}`,
      "Prepared from the brand’s verified TNGO official channel. TNGO has not stored or sent this message.",
    ].join("\r\n");
    const emailSubject = subject || `TNGO channel enquiry for ${brandName}`;

    setPrepared(true);
    window.location.href = `mailto:${selectedRecipient.email}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(body)}`;
  }

  return (
    <section className="brandContact" aria-labelledby={`${id}-heading`}>
      <div className="brandContactIntro">
        <p>CONTACT THE OFFICIAL CHANNEL</p>
        <h2 id={`${id}-heading`}>Interested in {brandName}?</h2>
        <p className="brandContactLead">Write your enquiry here, then send it directly to the brand from your own email app.</p>
        <div className="brandContactRoute" aria-live="polite">
          <span>DIRECT ROUTE</span>
          <strong>{selectedRecipient?.email}</strong>
          <small>TNGO does not receive, store or forward your message.</small>
        </div>
        <a href={officialContactUrl} target="_blank" rel="noreferrer">Open {brandName}’s official contact page ↗</a>
      </div>

      <form className="brandContactForm" onSubmit={prepareEmail}>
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
            <select name="enquiryRoute" value={selectedEmail} onChange={(event) => setSelectedEmail(event.target.value)}>
              {recipients.map((recipient) => <option value={recipient.email} key={recipient.email}>{recipient.label}</option>)}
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
          <textarea name="message" rows={7} maxLength={2000} required />
        </label>
        <button type="submit">Prepare email to {brandName} <b>↗</b></button>
        <small>Your email app opens with this message ready for your review. Nothing is submitted automatically.</small>
        {prepared && selectedRecipient && (
          <small role="status">
            Your email app should open. If it does not, email {selectedRecipient.email} directly.
          </small>
        )}
      </form>
    </section>
  );
}
