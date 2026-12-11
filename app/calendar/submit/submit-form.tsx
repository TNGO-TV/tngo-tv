"use client";

import React, { useState } from "react";
import Link from "../../visitor-navigation";
import { SHOT_BONUS_SPONSOR } from "../../../lib/domain/calendar-2027";

const CATEGORIES = [
  "Sport Shooting",
  "Hunting",
  "Fishing",
  "Outdoor Adventure",
  "Exhibition / Trade Show",
] as const;

export function EventSubmitForm({
  initialOrg = "",
  invitedBy = "",
}: {
  initialOrg?: string;
  invitedBy?: string;
}) {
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
  const [consent, setConsent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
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

    setBusy(true);
    try {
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

      const res = await fetch("/api/v1/tngo-enquiries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          intent: "brand",
          name: contactName.trim(),
          replyEmail: contactEmail.trim(),
          country: "United States",
          subject: `[EVENT] ${eventName.trim()} (${organization.trim()})`.slice(0, 160),
          message: messageLines.slice(0, 2000),
          consentAccepted: true,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(payload.message || "Could not submit your event right now. Please retry.");
      }
      setSubmitted(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-2xl border border-tv-lime/50 bg-tv-panel p-8 sm:p-10">
        <p className="tv-mono text-xs font-bold uppercase tracking-wider text-tv-lime">
          EVENT DETAILS RECEIVED
        </p>
        <h2 className="mt-2 text-3xl font-bold text-white">
          {eventName} is in our calendar queue.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-tv-muted">
          Thank you for sending your event details to TNGO.TV. Our editorial calendar team will
          verify your dates, venue, and logo and publish your listing on the TNGO Event Calendar.
        </p>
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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-5">
        <div>
          <p className="tv-mono text-xs font-bold uppercase tracking-wider text-tv-lime">
            ORGANIZER EVENT SUBMISSION
          </p>
          <h2 className="mt-1 text-2xl font-bold text-white">Send Your Event Details to TNGO</h2>
        </div>
        <div className="inline-flex items-center gap-2 border border-tv-line bg-tv-ink px-3 py-1.5">
          <span className="tv-mono text-[10px] font-bold uppercase tracking-wider text-tv-muted">
            Sponsored by
          </span>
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
          className="mt-0.5 h-4 w-4 accent-[#c8e600]"
        />
        <span>
          I agree that TNGO.TV may store and review these event details to publish them on the TNGO
          Event Calendar.
        </span>
      </label>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-tv-line pt-5">
        <Link
          prefetch={false}
          href="/calendar"
          className="tv-mono text-xs text-tv-muted hover:text-white"
        >
          ← Back to Event Calendar
        </Link>
        <button type="submit" disabled={busy} className="tv-btn-lime">
          {busy ? "SUBMITTING…" : "SEND EVENT DETAILS TO TNGO"}
        </button>
      </div>
    </form>
  );
}
