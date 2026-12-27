"use client";

import React, { useMemo, useState } from "react";
import Link from "../visitor-navigation";
import {
  BETA_JAN_FEB_2027_EVENTS,
  CALENDAR_ORGANIZER_LOGOS,
  EVENT_CALENDAR_COPY,
  EVENT_HIGHLIGHTS,
  MASTER_CALENDAR_2027_EVENTS,
  SHOT_BONUS_SPONSOR,
  type MasterCalendarEvent,
} from "../../lib/domain/calendar-2027";
import { useCardCarousel } from "../ui/use-card-carousel";
import { Glyph } from "../ui/glyph";
import "./calendar-showcase.css";

type FilterTab = "beta" | "2027-01" | "2027-02" | "all-2027";

type OrganizerGroup = {
  organization: string;
  logo: string;
  organizerUrl: string;
  events: MasterCalendarEvent[];
};

function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

function splitBroadcastDate(dateDisplay: string): { primary: string; year: string } {
  const parts = dateDisplay.split(",").map((s) => s.trim());
  if (parts.length >= 2) {
    return { primary: parts[0].toUpperCase(), year: parts[1] };
  }
  return { primary: dateDisplay.toUpperCase(), year: "2027" };
}

function groupEventsByOrganization(events: readonly MasterCalendarEvent[]): OrganizerGroup[] {
  const map = new Map<string, OrganizerGroup>();
  for (const ev of events) {
    const existing = map.get(ev.organization);
    if (existing) {
      existing.events.push(ev);
    } else {
      map.set(ev.organization, {
        organization: ev.organization,
        logo: ev.logo,
        organizerUrl: ev.organizerUrl,
        events: [ev],
      });
    }
  }
  return Array.from(map.values());
}

function OrganizerScheduleGroup({ group, limit }: { group: OrganizerGroup; limit?: number }) {
  const events = limit ? group.events.slice(0, limit) : group.events;
  return (
    <section className="calShow-orgGroup" aria-label={`${group.organization} upcoming events`}>
      {/* SINGLE Organization Logo Identity Column — NEVER repeated per event row */}
      <div className="calShow-orgRail">
        <div className="calShow-orgRailSticky">
          <div className="calShow-orgLogoFrame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={group.logo}
              alt={group.organization}
              width={500}
              height={200}
              loading="lazy"
              className="calShow-logoImg"
            />
          </div>

          <div className="calShow-orgMeta">
            <h4 className="calShow-orgName">{group.organization}</h4>
            <p className="calShow-orgCount">
              {events.length < group.events.length
                ? `First ${events.length} of ${group.events.length} events`
                : `${events.length} Upcoming ${events.length === 1 ? "Event" : "Events"}`}
            </p>
            <button
              type="button"
              className="calShow-orgSiteLink"
              onClick={() => openExternal(group.organizerUrl)}
            >
              Official Site <Glyph name="out" />
            </button>
          </div>
        </div>
      </div>

      {/* BKFC-Grade Broadcast Fixture Schedule */}
      <div className="calShow-fixtureList">
        {events.map((event) => {
          const isSoldOut = /sold out/i.test(event.status);
          const dateParts = splitBroadcastDate(event.dateDisplay);
          return (
            <article key={event.id} className="calShow-fixtureRow">
              <div className="calShow-dateBlock" aria-label={event.dateDisplay}>
                <span className="calShow-datePrimary">{dateParts.primary}</span>
                <span className="calShow-dateYear">{dateParts.year}</span>
              </div>

              <div className="calShow-fixtureInfo">
                <div className="calShow-fixtureTop">
                  <span
                    className={
                      isSoldOut
                        ? "calShow-fixtureStatus calShow-fixtureStatusSoldOut"
                        : "calShow-fixtureStatus"
                    }
                  >
                    {event.status}
                  </span>
                </div>
                <h5 className="calShow-fixtureTitle">{event.name}</h5>
                <p className="calShow-fixtureVenue">{event.venue}</p>
              </div>

              <div className="calShow-actions">
                <button
                  type="button"
                  className="calShow-blockBtn"
                  onClick={() => openExternal(event.organizerUrl)}
                >
                  Event Info <Glyph name="out" />
                </button>
                <button
                  type="button"
                  className="calShow-mapBtn"
                  aria-label={`Open ${event.venue} in Maps`}
                  onClick={() => openExternal(event.mapsUrl)}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
                    <circle cx="12" cy="11" r="2.2" />
                  </svg>
                  Map
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function EventHighlights() {
  const cards = useCardCarousel(EVENT_HIGHLIGHTS.length);
  return (
    <section className="calShow-featured" aria-label="Featured events">
      <div className="calShow-featuredHead">
        <h3>Event Highlights</h3>
        <button
          type="button"
          aria-label="Previous event"
          disabled={cards.first === 0}
          onClick={() => cards.move(-1)}
        >
          <Glyph name="left" />
        </button>
        <button
          type="button"
          aria-label="Next event"
          disabled={cards.first === cards.last}
          onClick={() => cards.move(1)}
        >
          <Glyph name="right" />
        </button>
      </div>
      <div className="tv-cardRow calShow-highlightRail" {...cards.rail}>
        {EVENT_HIGHLIGHTS.map((item, index) => (
          <button
            key={item.image}
            type="button"
            className="calShow-highlight"
            inert={cards.outside(index)}
            onClick={() => openExternal(item.url)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={"/calendar/highlights/" + item.image + ".webp"}
              width={900}
              height={506}
              alt=""
              loading="lazy"
            />
            <span>{item.date}</span>
            <strong>{item.name}</strong>
            <span>{item.venue}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function CalendarShowcase({ mode = "page" }: { mode?: "home" | "page" | "news" }) {
  const [filter, setFilter] = useState<FilterTab>(mode === "home" ? "beta" : "all-2027");
  const [activeOrg, setActiveOrg] = useState<string>(mode === "home" ? "NRL Hunter" : "ALL");
  const [inviteOpen, setInviteOpen] = useState<boolean>(mode === "page");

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

  const organizerGroups = useMemo(() => groupEventsByOrganization(windowEvents), [windowEvents]);

  async function handleInviteSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteError("");
    setInviteMessage("");
    setFallbackMailto("");
    setBusy(true);
    try {
      const csrfToken = String(new FormData(event.currentTarget).get("csrf_token") ?? "").trim();
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (csrfToken) headers["x-tngo-csrf"] = csrfToken;
      const res = await fetch("/api/v1/calendar/invite", {
        method: "POST",
        headers,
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

  const organizerItems = CALENDAR_ORGANIZER_LOGOS;

  return (
    <div>
      {mode !== "news" && (
        <>
          {/* BROADCAST HEADER + SHOT BONUS SPONSOR LOCKUP */}
          <div className="calShow-header">
            <div className="calShow-headerMain">
              <div className="calShow-headerTop">
                <div className="calShow-sponsor">
                  <span className="calShow-sponsorLabel">
                    {mode === "page" ? "Sponsored by" : "SPONSORED BY"}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={SHOT_BONUS_SPONSOR.logo}
                    alt={SHOT_BONUS_SPONSOR.name}
                    width={816}
                    height={116}
                    className="calShow-sponsorLogo"
                  />
                </div>
              </div>
              {mode === "page" ? (
                <h1 className="calShow-titlePage">2027 Event Calendar</h1>
              ) : (
                <h2 className="calShow-titleHome">2027 Event Calendar</h2>
              )}
              <p className="calShow-copy">
                {mode === "page"
                  ? "Shooting matches, hunts, fishing tournaments and trade shows for 2027. If yours is missing, send it to us."
                  : EVENT_CALENDAR_COPY}
              </p>
            </div>

            <div className="calShow-headerCtas">
              <Link prefetch={false} href="/calendar/submit" className="tv-btn-lime">
                Submit an Event
              </Link>
              {mode === "home" ? (
                <Link prefetch={false} href="/calendar" className="tv-btn-ghost">
                  Full Calendar
                </Link>
              ) : null}
            </div>
          </div>

          <EventHighlights />
          {/* PARTICIPATING ASSOCIATIONS & SANCTIONING SERIES — SEAMLESS INFINITE MARQUEE */}
          <div
            className="calShow-marqueeWrap"
            aria-label="Organisations, Associations, Match Directors and Officials"
          >
            <p className="calShow-marqueeEyebrow">
              Organisations, Associations, Match Directors and Officials
            </p>
            <div className="calShow-marqueeViewport">
              <div className="calShow-marqueeTrack">
                {[0, 1].map((dupIndex) =>
                  organizerItems.map((org) => {
                    const opticalHeights: Record<string, number> = {
                      idpa: 32,
                      "nrl-hunter": 38,
                      "prs-usa": 38,
                      "nrl-22": 40,
                      pcsl: 40,
                      nra: 42,
                      "ncsa-nssa": 42,
                      "ipsc-uspsa": 42,
                      "nsca-championship": 44,
                      "tactical-games": 44,
                    };
                    const h = (opticalHeights[org.id] ?? 40) * 1.25;
                    const isDup = dupIndex === 1;
                    return (
                      <button
                        key={`${org.id}-${dupIndex}`}
                        type="button"
                        title={isDup ? undefined : `Visit ${org.name}`}
                        tabIndex={isDup ? -1 : undefined}
                        aria-hidden={isDup ? true : undefined}
                        onClick={() => openExternal(org.url)}
                        className={
                          isDup
                            ? "calShow-marqueeItem calShow-marqueeItemDup"
                            : "calShow-marqueeItem"
                        }
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={org.logo}
                          alt={isDup ? "" : org.name}
                          loading="eager"
                          style={{ height: `${h}px` }}
                          className="calShow-marqueeLogo"
                        />
                      </button>
                    );
                  }),
                )}
              </div>
            </div>
          </div>
        </>
      )}
      {/* UPCOMING EVENTS SCHEDULE */}
      <div className="calShow-schedHead">
        <div>
          <h3 className="calShow-schedTitle">
            {mode === "home" ? "January and February 2027 Events" : "2027 Event Schedule"}
          </h3>
        </div>

        {mode !== "home" ? (
          <div className="calShow-tabRow" role="group" aria-label="Filter schedule by date window">
            {(
              [
                ["beta", `Jan – Feb (${BETA_JAN_FEB_2027_EVENTS.length})`],
                ["2027-01", "Jan 2027"],
                ["2027-02", "Feb 2027"],
                ["all-2027", `All 2027 (${MASTER_CALENDAR_2027_EVENTS.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key);
                  setActiveOrg("ALL");
                }}
                className={
                  filter === key ? "calShow-tabBtn calShow-tabBtnActive" : "calShow-tabBtn"
                }
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <span className="calShow-schedCount">
            {BETA_JAN_FEB_2027_EVENTS.length} CONFIRMED EVENTS
          </span>
        )}
      </div>

      {/* SLEEK BROADCAST UNDERLINE SERIES FILTERS */}
      <div className="calShow-orgTabs" role="group" aria-label="Filter events by organization">
        {mode !== "home" ? (
          <button
            type="button"
            aria-pressed={selectedOrg === "ALL"}
            onClick={() => setActiveOrg("ALL")}
            className={
              selectedOrg === "ALL" ? "calShow-tabBtn calShow-tabBtnActive" : "calShow-tabBtn"
            }
          >
            All Series <span className="calShow-tabCount">{windowEvents.length}</span>
          </button>
        ) : null}
        {orgTabs.map((org) => (
          <button
            key={org.name}
            type="button"
            aria-pressed={selectedOrg === org.name}
            onClick={() => setActiveOrg(org.name)}
            className={
              selectedOrg === org.name ? "calShow-tabBtn calShow-tabBtnActive" : "calShow-tabBtn"
            }
          >
            {org.name} <span className="calShow-tabCount">{org.count}</span>
          </button>
        ))}
      </div>

      {/* ORGANIZER-GROUPED SCHEDULE */}
      {/* Overlap the home panels so the tallest organization's rendered rows determine the height, including after reflow. */}
      <div
        className="calShow-groupStack"
        data-stable={mode === "home" || undefined}
        role="region"
        aria-label={`Event schedule: ${selectedOrg === "ALL" ? "All Series" : selectedOrg} (${
          selectedOrg === "ALL"
            ? windowEvents.length
            : (orgTabs.find((org) => org.name === selectedOrg)?.count ?? 0)
        } events)`}
      >
        {organizerGroups.map((group) => {
          const inactive = selectedOrg !== "ALL" && selectedOrg !== group.organization;
          if (mode !== "home" && inactive) return null;
          return (
            <div key={group.organization} aria-hidden={inactive} inert={inactive}>
              <OrganizerScheduleGroup group={group} limit={mode === "home" ? 4 : undefined} />
            </div>
          );
        })}
      </div>

      {mode === "home" ? (
        <div className="calShow-homeFooter">
          <div className="calShow-homeFooterActions">
            <button
              type="button"
              className="calShow-inviteToggleBtn"
              aria-expanded={inviteOpen}
              onClick={() => setInviteOpen((open) => !open)}
            >
              {inviteOpen ? "Close Organizer Invite" : "Invite a Club or Match Director"}
            </button>
            <Link prefetch={false} href="/calendar" className="tv-btn-lime">
              Full 2027 Calendar ({MASTER_CALENDAR_2027_EVENTS.length}) <Glyph name="right" />
            </Link>
          </div>
        </div>
      ) : null}

      {/* ORGANIZER INVITE BAR — OPEN ON /calendar, ON-DEMAND ON HOMEPAGE */}
      {inviteOpen ? (
        <div id="invite" className="calShow-inviteBox">
          <div className="calShow-inviteHead">
            <div className="calShow-inviteIntro">
              <h3 className="calShow-inviteTitle">Know a match we should list?</h3>
              <p className="calShow-inviteDesc">
                Send the organizer an invite. They get one email with a link to add their match,
                show or range day. Listing is free.
              </p>
            </div>
            <button type="button" onClick={() => void copyFormLink()} className="calShow-copyBtn">
              {copiedLink ? "Form link copied" : "Copy Form Link"}
            </button>
          </div>

          <form
            className="calShow-inviteForm"
            method="post"
            onSubmit={(e) => void handleInviteSubmit(e)}
          >
            <input
              type="hidden"
              name="csrf_token"
              data-tngo-csrf="1"
              defaultValue=""
              suppressHydrationWarning
            />
            <div className="calShow-field">
              <label htmlFor="calShow-org-name" className="calShow-label">
                Club, Range or Match Name
              </label>
              <input
                id="calShow-org-name"
                className="calShow-input"
                type="text"
                placeholder="e.g. Desert Ridge Precision Club"
                value={organizerName}
                onChange={(e) => setOrganizerName(e.target.value)}
                maxLength={120}
              />
            </div>

            <div className="calShow-field">
              <label htmlFor="calShow-org-email" className="calShow-label">
                Organizer Email Address <span className="calShow-req">*</span>
              </label>
              <input
                id="calShow-org-email"
                className="calShow-input"
                type="email"
                required
                placeholder="director@yourclub.com"
                value={organizerEmail}
                onChange={(e) => setOrganizerEmail(e.target.value)}
                maxLength={254}
              />
            </div>

            <div className="calShow-field">
              <label htmlFor="calShow-sender-name" className="calShow-label">
                Your Name <span className="calShow-opt">(optional)</span>
              </label>
              <input
                id="calShow-sender-name"
                className="calShow-input"
                type="text"
                placeholder="So they know who referred them"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                maxLength={100}
              />
            </div>

            <div className="calShow-fieldAction">
              <button type="submit" disabled={busy} className="calShow-submitBtn">
                {busy ? "Sending Invite…" : "Send Listing Invite"}
              </button>
            </div>
          </form>

          {inviteError ? (
            <p role="alert" className="calShow-feedbackError">
              {inviteError}
            </p>
          ) : null}
          {inviteMessage ? (
            <div role="status" className="calShow-feedbackOk">
              <span>{inviteMessage}</span>
              {fallbackMailto ? (
                <button
                  type="button"
                  onClick={() => openExternal(fallbackMailto)}
                  className="calShow-feedbackLink"
                >
                  Open in Email App
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
