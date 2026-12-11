"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "../visitor-navigation";
import {
  BETA_JAN_FEB_2027_EVENTS,
  CALENDAR_ORGANIZER_LOGOS,
  EVENT_CALENDAR_COPY,
  MASTER_CALENDAR_2027_EVENTS,
  SHOT_BONUS_SPONSOR,
  type MasterCalendarEvent,
} from "../../lib/domain/calendar-2027";
import "./calendar-showcase.css";

type FilterTab = "beta" | "2027-01" | "2027-02" | "all-2027";

function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

function EventRowCard({ event }: { event: MasterCalendarEvent }) {
  const isSoldOut = /sold out/i.test(event.status);
  return (
    <article className="calShow-eventRow">
      {/* Exact 500x200 (5:2) Organization Logo container — ZERO CROPPING */}
      <div className="calShow-logoBox">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={event.logo}
          alt={event.organization}
          width={500}
          height={200}
          loading="lazy"
          className="calShow-logoImg"
        />
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tv-mono text-xs font-bold uppercase tracking-wider text-tv-lime">
            {event.dateDisplay}
          </span>
          <span className="tv-mono text-[11px] text-tv-muted">· {event.organization}</span>
          <span
            className={`tv-mono rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              isSoldOut
                ? "border-red-500/40 bg-red-950/40 text-red-300"
                : "border-tv-line bg-tv-panel text-tv-muted"
            }`}
          >
            {event.status}
          </span>
        </div>
        <h3 className="mt-1.5 text-lg font-bold leading-snug text-white sm:text-xl">
          {event.name}
        </h3>
        <p className="mt-1 text-sm text-tv-muted">{event.venue}</p>
      </div>

      <div className="calShow-actions">
        <button
          type="button"
          className="calShow-blockBtn"
          onClick={() => openExternal(event.organizerUrl)}
        >
          Organizer Page ↗
        </button>
        <button
          type="button"
          className="calShow-mapBtn"
          onClick={() => openExternal(event.mapsUrl)}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
            <circle cx="12" cy="11" r="2.2" />
          </svg>
          Google Maps ↗
        </button>
      </div>
    </article>
  );
}

export function CalendarShowcase({ mode = "page" }: { mode?: "home" | "page" }) {
  const [filter, setFilter] = useState<FilterTab>("beta");
  const [activeOrg, setActiveOrg] = useState<string>(mode === "home" ? "NRL Hunter" : "ALL");
  const [activeSlide, setActiveSlide] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  function resetCarousel() {
    setActiveSlide(0);
    if (listRef.current) {
      listRef.current.scrollTo({ left: 0, behavior: "auto" });
    }
  }

  function selectFilter(next: FilterTab) {
    setFilter(next);
    resetCarousel();
  }

  function selectOrg(next: string) {
    setActiveOrg(next);
    resetCarousel();
  }

  function handleCarouselScroll() {
    const el = listRef.current;
    if (!el || el.children.length === 0) return;
    const firstCard = el.children[0] as HTMLElement;
    const step = firstCard.offsetWidth + 14;
    if (step <= 0) return;
    const idx = Math.max(0, Math.min(el.children.length - 1, Math.round(el.scrollLeft / step)));
    setActiveSlide(idx);
  }

  function scrollToSlide(index: number) {
    const el = listRef.current;
    if (!el || !el.children[index]) return;
    const card = el.children[index] as HTMLElement;
    el.scrollTo({ left: card.offsetLeft, behavior: "smooth" });
    setActiveSlide(index);
  }

  // Invite-an-organizer form state
  const [organizerName, setOrganizerName] = useState("");
  const [organizerEmail, setOrganizerEmail] = useState("");
  const [senderName, setSenderName] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [fallbackMailto, setFallbackMailto] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const windowEvents = useMemo(() => {
    if (mode === "home") return BETA_JAN_FEB_2027_EVENTS;
    if (filter === "2027-01") {
      return MASTER_CALENDAR_2027_EVENTS.filter((ev) => ev.month === "2027-01");
    }
    if (filter === "2027-02") {
      return MASTER_CALENDAR_2027_EVENTS.filter((ev) => ev.month === "2027-02");
    }
    if (filter === "all-2027") {
      return MASTER_CALENDAR_2027_EVENTS;
    }
    return BETA_JAN_FEB_2027_EVENTS;
  }, [filter, mode]);

  const orgTabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of windowEvents) {
      counts.set(ev.organization, (counts.get(ev.organization) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [windowEvents]);

  const selectedOrg = useMemo(() => {
    if (activeOrg === "ALL") return "ALL";
    if (orgTabs.some((t) => t.name === activeOrg)) return activeOrg;
    return mode === "home" ? (orgTabs[0]?.name ?? "ALL") : "ALL";
  }, [activeOrg, mode, orgTabs]);

  const visibleEvents = useMemo(() => {
    const filtered =
      selectedOrg === "ALL"
        ? windowEvents
        : windowEvents.filter((ev) => ev.organization === selectedOrg);
    return mode === "home" ? filtered.slice(0, 5) : filtered;
  }, [mode, selectedOrg, windowEvents]);

  const totalInSelectedOrg = useMemo(
    () =>
      selectedOrg === "ALL"
        ? windowEvents.length
        : windowEvents.filter((ev) => ev.organization === selectedOrg).length,
    [selectedOrg, windowEvents],
  );

  async function handleInviteSubmit(event: React.FormEvent) {
    event.preventDefault();
    setInviteError("");
    setInviteMessage("");
    setFallbackMailto("");
    setBusy(true);
    try {
      const res = await fetch("/api/v1/calendar/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          organizerName: organizerName.trim(),
          organizerEmail: organizerEmail.trim(),
          senderName: senderName.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sent?: boolean;
        shareUrl?: string;
        mailtoUrl?: string;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.message || "Could not send the invite link.");
      }
      if (data.sent) {
        setInviteMessage(
          `Invite email sent to ${organizerEmail.trim()} with the organizer submission form link.`,
        );
      } else {
        setInviteMessage(
          `Organizer link ready for ${organizerEmail.trim()} — click below to open your email app or copy the form link.`,
        );
        if (data.mailtoUrl) setFallbackMailto(data.mailtoUrl);
      }
      setOrganizerName("");
      setOrganizerEmail("");
    } catch (err) {
      setInviteError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyFormLink() {
    const base = typeof window !== "undefined" ? window.location.origin : "https://tngo.tv";
    const qs = organizerName.trim() ? `?org=${encodeURIComponent(organizerName.trim())}` : "";
    const url = `${base}/calendar/submit${qs}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setInviteMessage(`Share this form link: ${url}`);
    }
  }

  // Duplicate logos once for seamless infinite scroll track
  const marqueeItems = [...CALENDAR_ORGANIZER_LOGOS, ...CALENDAR_ORGANIZER_LOGOS];

  return (
    <div>
      {/* HEADER + SHOT BONUS SPONSOR */}
      <div className="calShow-header">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="tv-mono text-xs font-bold tracking-wider text-tv-lime">
              EVENT CALENDAR
            </span>
            <span className="calShow-sponsor">
              <span className="calShow-sponsorLabel">Sponsored by</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={SHOT_BONUS_SPONSOR.logo}
                alt={SHOT_BONUS_SPONSOR.name}
                className="calShow-sponsorLogo"
              />
            </span>
          </div>
          {mode === "page" ? (
            <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
              Event Calendar
            </h1>
          ) : (
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Event Calendar
            </h2>
          )}
          <p className="calShow-copy">{EVENT_CALENDAR_COPY}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            prefetch={false}
            href="/calendar/submit"
            className="tv-btn-lime !min-h-[40px] !text-xs"
          >
            SUBMIT AN EVENT
          </Link>
          {mode === "home" ? (
            <Link prefetch={false} href="/calendar" className="tv-btn-ghost !min-h-[40px] !text-xs">
              FULL CALENDAR
            </Link>
          ) : null}
        </div>
      </div>

      {/* EMAIL A LINK TO AN ORGANIZER FORM */}
      <div className="calShow-inviteBox">
        <div className="calShow-inviteHead">
          <div>
            <p className="tv-mono text-xs font-bold uppercase tracking-wider text-tv-lime">
              INVITE AN ORGANIZER, CLUB OR RANGE
            </p>
            <p className="mt-1 text-sm text-tv-muted">
              Email a direct link to your local club, match director, or show organizer so they can
              complete our 2-minute event form and send it straight back to TNGO.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyFormLink()}
            className="tv-btn-ghost !min-h-[38px] !text-xs"
          >
            {copiedLink ? "✓ FORM LINK COPIED" : "COPY FORM LINK"}
          </button>
        </div>

        <form className="calShow-inviteForm" onSubmit={(e) => void handleInviteSubmit(e)}>
          <input
            className="calShow-input"
            type="text"
            placeholder="Club / Organizer Name"
            value={organizerName}
            onChange={(e) => setOrganizerName(e.target.value)}
            maxLength={120}
          />
          <input
            className="calShow-input"
            type="email"
            required
            placeholder="Organizer Email *"
            value={organizerEmail}
            onChange={(e) => setOrganizerEmail(e.target.value)}
            maxLength={254}
          />
          <input
            className="calShow-input"
            type="text"
            placeholder="Your Name (optional)"
            value={senderName}
            onChange={(e) => setSenderName(e.target.value)}
            maxLength={100}
          />
          <button
            type="submit"
            disabled={busy}
            className="tv-btn-lime !min-h-[44px] !px-5 !text-xs"
          >
            {busy ? "SENDING…" : "EMAIL INVITE LINK"}
          </button>
        </form>

        {inviteError ? (
          <p role="alert" className="mt-3 text-xs font-semibold text-red-400">
            {inviteError}
          </p>
        ) : null}
        {inviteMessage ? (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center gap-3 text-xs text-tv-lime"
          >
            <span>{inviteMessage}</span>
            {fallbackMailto ? (
              <button
                type="button"
                onClick={() => openExternal(fallbackMailto)}
                className="underline font-bold text-white hover:text-tv-lime"
              >
                Open in Email App ↗
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* SCROLLING ASSOCIATION / ORGANIZER LOGOS */}
      <div className="calShow-marqueeWrap" aria-label="Participating associations and organizers">
        <div className="calShow-marqueeTrack">
          {marqueeItems.map((org, idx) => (
            <button
              key={`${org.id}-${idx}`}
              type="button"
              title={`Visit ${org.name}`}
              onClick={() => openExternal(org.url)}
              className="calShow-marqueeItem cursor-pointer transition-colors hover:border-[#c8e600]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={org.logo} alt={org.name} loading="lazy" className="calShow-marqueeLogo" />
            </button>
          ))}
        </div>
      </div>

      {/* FEATURED EVENTS: JAN – FEB 2027 (BETA LAUNCH) */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="tv-mono text-xs font-bold uppercase tracking-wider text-tv-lime">
            FEATURED EVENTS · BETA LAUNCH
          </span>
          <h3 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Jan – Feb 2027 Schedule
          </h3>
        </div>

        {mode === "page" ? (
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Calendar filter">
            {(
              [
                ["beta", `Jan – Feb 2027 (${BETA_JAN_FEB_2027_EVENTS.length})`],
                ["2027-01", "January 2027 (12)"],
                ["2027-02", "February 2027 (13)"],
                ["all-2027", `2027 Master (${MASTER_CALENDAR_2027_EVENTS.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => selectFilter(key)}
                className={
                  filter === key
                    ? "tv-btn-lime !min-h-[38px] !px-4 !text-xs"
                    : "tv-btn-ghost !min-h-[38px] !px-4 !text-xs"
                }
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <span className="tv-mono text-xs uppercase tracking-wider text-tv-muted">
            {BETA_JAN_FEB_2027_EVENTS.length} CONFIRMED JAN–FEB 2027 EVENTS
          </span>
        )}
      </div>

      {/* ORGANIZATION TABS — clean tab switcher instead of a long vertical list */}
      <div
        className="mt-5 flex flex-wrap gap-2 border-b border-tv-line pb-4"
        role="tablist"
        aria-label="Filter events by organization"
      >
        {mode === "page" ? (
          <button
            type="button"
            role="tab"
            aria-selected={selectedOrg === "ALL"}
            onClick={() => selectOrg("ALL")}
            className={
              selectedOrg === "ALL"
                ? "tv-btn-lime !min-h-[36px] !px-3.5 !text-[11px]"
                : "tv-btn-ghost !min-h-[36px] !px-3.5 !text-[11px]"
            }
          >
            All Organizations ({windowEvents.length})
          </button>
        ) : null}
        {orgTabs.map((org) => (
          <button
            key={org.name}
            type="button"
            role="tab"
            aria-selected={selectedOrg === org.name}
            onClick={() => selectOrg(org.name)}
            className={
              selectedOrg === org.name
                ? "tv-btn-lime !min-h-[36px] !px-3.5 !text-[11px]"
                : "tv-btn-ghost !min-h-[36px] !px-3.5 !text-[11px]"
            }
          >
            {org.name} ({org.count})
          </button>
        ))}
      </div>

      <div
        ref={listRef}
        onScroll={handleCarouselScroll}
        className="calShow-eventList"
        aria-label="Event schedule"
      >
        {visibleEvents.map((ev) => (
          <EventRowCard key={ev.id} event={ev} />
        ))}
      </div>

      {visibleEvents.length > 1 ? (
        <div className="calShow-mobileNav" aria-label="Event slide controls">
          <div className="calShow-dots">
            {visibleEvents.map((ev, index) => (
              <button
                key={ev.id}
                type="button"
                aria-label={`View event ${index + 1} of ${visibleEvents.length}: ${ev.name}`}
                aria-current={activeSlide === index ? "true" : undefined}
                data-active={activeSlide === index ? "true" : "false"}
                className="calShow-dot"
                onClick={() => scrollToSlide(index)}
              />
            ))}
          </div>
          <span className="calShow-swipeHint">
            {Math.min(activeSlide + 1, visibleEvents.length)} / {visibleEvents.length} · Swipe →
          </span>
        </div>
      ) : null}

      {mode === "home" ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-tv-line pt-5">
          <span className="tv-mono text-xs text-tv-muted">
            Showing {visibleEvents.length} of {totalInSelectedOrg} {selectedOrg} events (Jan–Feb
            2027)
          </span>
          <Link prefetch={false} href="/calendar" className="tv-btn-lime !min-h-[42px] !text-xs">
            OPEN FULL 2027 CALENDAR ({MASTER_CALENDAR_2027_EVENTS.length}) →
          </Link>
        </div>
      ) : null}
    </div>
  );
}
