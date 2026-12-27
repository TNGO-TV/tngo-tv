"use client";

import React, { useRef, useState } from "react";
import Link from "../../visitor-navigation";
import { SHOT_BONUS_SPONSOR } from "../../../lib/domain/calendar-2027";
import { botCheckMessage, TurnstileField, useTurnstile } from "../../turnstile-field";

const CATEGORIES = [
  "Sport Shooting",
  "Hunting",
  "Fishing",
  "Outdoor Adventure",
  "Exhibition / Trade Show",
] as const;

type EventSubmitFormProps = {
  initialOrg?: string;
  invitedBy?: string;
};

export function EventSubmitForm(props: EventSubmitFormProps) {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? (
    <VerifiedEventSubmitForm {...props} />
  ) : (
    <EventSubmitFormInner {...props} />
  );
}

function VerifiedEventSubmitForm(props: EventSubmitFormProps) {
  const verification = useTurnstile();
  return <EventSubmitFormInner {...props} verification={verification} />;
}

function EventSubmitFormInner({
  initialOrg = "",
  invitedBy = "",
  verification,
}: EventSubmitFormProps & { verification?: ReturnType<typeof useTurnstile> }) {
  const [organization, setOrganization] = useState(initialOrg);
  const [eventName, setEventName] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [venue, setVenue] = useState("");
  const [organizerUrl, setOrganizerUrl] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const retry = useRef<{ fingerprint: string; key: string } | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!organization.trim() || !eventName.trim() || !startDate.trim() || !venue.trim()) {
      setError("Complete organization, event name, date, and venue.");
      return;
    }
    if (!contactName.trim() || !contactEmail.trim()) {
      setError("Enter your contact name and email so TNGO can confirm your listing.");
      return;
    }
    if (!consent) {
      setError("Please confirm TNGO may store and review your event submission.");
      return;
    }

    const messageLines = [
      `EVENT SUBMISSION — TNGO.TV EVENT CALENDAR`,
      `Organization / Club: ${organization.trim()}`,
      `Event Name: ${eventName.trim()}`,
      `Category: ${category}`,
      `Dates: ${startDate.trim()}${endDate.trim() ? ` to ${endDate.trim()}` : ""}`,
      `Venue / Location: ${venue.trim()}`,
      `Official Event Page: ${organizerUrl.trim() || "Not provided"}`,
      `Google Maps Link: ${mapsUrl.trim() || "Not provided"}`,
      invitedBy ? `Invited By: ${invitedBy}` : null,
      notes.trim() ? `Notes: ${notes.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const bodyPayload = {
      intent: "calendar",
      name: contactName.trim(),
      replyEmail: contactEmail.trim(),
      country: "",
      subject: `[EVENT] ${eventName.trim()} (${organization.trim()})`.slice(0, 160),
      message: messageLines.slice(0, 2000),
      consentConfirmed: true,
      website,
    };
    const fingerprint = JSON.stringify(bodyPayload);
    const key =
      retry.current?.fingerprint === fingerprint ? retry.current.key : crypto.randomUUID();
    retry.current = { fingerprint, key };

    setBusy(true);
    try {
      const res = await fetch("/api/v1/tngo-enquiries", {
        method: "POST",
        headers: {
          ...verification?.headers(),
          "content-type": "application/json",
          "idempotency-key": key,
        },
        body: fingerprint,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        accepted?: boolean;
        reference?: string;
        message?: string;
        error?: string;
      };
      if (
        !res.ok ||
        payload.accepted !== true ||
        typeof payload.reference !== "string" ||
        !/^TNGO-[A-Z0-9-]{8,32}$/.test(payload.reference)
      ) {
        throw new Error(
          botCheckMessage(payload.error) ||
            payload.message ||
            "Could not submit your event right now. Please retry.",
        );
      }
      setReference(payload.reference);
      retry.current = null;
      setSubmitted(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      verification?.reset();
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-2xl border border-tv-lime/50 bg-tv-panel p-8 sm:p-10">
        <h2 className="mt-2 text-3xl font-bold text-white">
          {eventName} is in our calendar queue.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-tv-muted">
          Thank you for sending your event details to TNGO.TV. Our editorial calendar team will
          verify your dates, venue, and logo and publish your listing on the TNGO Event Calendar.
        </p>
        {reference ? (
          <p className="mt-3 text-xs font-semibold text-tv-lime" role="status">
            Editorial reference: {reference}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link prefetch={false} href="/calendar" className="tv-btn-lime">
            VIEW EVENT CALENDAR
          </Link>
          <button
            type="button"
            onClick={() => {
              setEventName("");
              setStartDate("");
              setEndDate("");
              setVenue("");
              setNotes("");
              setReference("");
              setSubmitted(false);
            }}
            className="tv-btn-ghost"
          >
            SUBMIT ANOTHER EVENT
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mx-auto max-w-3xl border border-tv-line bg-tv-panel p-6 sm:p-8"
    >
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="sr-only"
      />
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-5">
        <div>
          <h2 className="mt-1 text-2xl font-bold text-white">Event details</h2>
        </div>
        <div className="inline-flex items-center gap-2 border border-tv-line bg-tv-ink px-3 py-1.5">
          <span className="tv-mono text-xs font-bold text-tv-muted">Sponsored by</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={SHOT_BONUS_SPONSOR.logo}
            alt={SHOT_BONUS_SPONSOR.name}
            className="h-5 w-auto object-contain"
          />
        </div>
      </div>

      {invitedBy ? (
        <p className="mt-4 border border-tv-lime/40 bg-tv-ink px-4 py-3 text-xs text-tv-lime">
          You were invited by <strong>{invitedBy}</strong> to list your event on the TNGO.TV Event
          Calendar.
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-4 border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs font-semibold text-red-300"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Organization / Club / Range Name *</span>
          <input
            required
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="e.g. Rio Salado Sportsman's Club"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            maxLength={120}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Category *</span>
          <select
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted sm:col-span-2">
          <span>Event Name *</span>
          <input
            required
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="e.g. 2027 Desert Precision Challenge"
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            maxLength={160}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Start Date *</span>
          <input
            required
            type="date"
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>End Date (optional)</span>
          <input
            type="date"
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted sm:col-span-2">
          <span>Venue &amp; City / State *</span>
          <input
            required
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="e.g. Quail Creek Sporting Ranch, Okeechobee, FL"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            maxLength={200}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Official Organizer / Registration URL</span>
          <input
            type="url"
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="https://..."
            value={organizerUrl}
            onChange={(e) => setOrganizerUrl(e.target.value)}
            maxLength={300}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Google Maps Link (optional)</span>
          <input
            type="url"
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="https://maps.google.com/..."
            value={mapsUrl}
            onChange={(e) => setMapsUrl(e.target.value)}
            maxLength={300}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Organizer Contact Name *</span>
          <input
            required
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="Match Director / Coordinator"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            maxLength={120}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted">
          <span>Organizer Contact Email *</span>
          <input
            required
            type="email"
            className="min-h-[44px] border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="events@yourclub.org"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            maxLength={254}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-tv-muted sm:col-span-2">
          <span>Event Description &amp; Logo Link (optional)</span>
          <textarea
            rows={4}
            className="border border-tv-line bg-tv-ink px-3 py-2 text-sm text-white"
            placeholder="Include registration status, discipline details, or a link to your organization logo (500 × 200px recommended)."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
          />
        </label>
      </div>

      <label className="mt-5 flex items-start gap-3 text-xs text-tv-muted">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#c6d92c]"
        />
        <span>
          I agree that TNGO.TV may store and review these event details to publish them on the TNGO
          Event Calendar.
        </span>
      </label>

      {verification ? (
        <div className="mt-4">
          <TurnstileField action="enquire" widget={verification.widget} />
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-tv-line pt-5">
        <Link
          prefetch={false}
          href="/calendar"
          className="tv-mono text-xs text-tv-muted hover:text-white"
        >
          Back to Event Calendar
        </Link>
        <button type="submit" disabled={busy} className="tv-btn-lime">
          {busy ? "Sending…" : "Send event details"}
        </button>
      </div>
    </form>
  );
}
