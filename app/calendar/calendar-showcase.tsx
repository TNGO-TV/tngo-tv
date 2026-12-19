"use client";

import React, { useMemo, useState } from "react";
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

type OrganizerGroup = {
  organization: string;
  logo: string;
  organizerUrl: string;
  events: MasterCalendarEvent[];
};

function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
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

function OrganizerScheduleGroup({ group }: { group: OrganizerGroup }) {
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
              {group.events.length} Upcoming {group.events.length === 1 ? "Event" : "Events"}
            </p>
            <button
              type="button"
              className="calShow-orgSiteLink"
              onClick={() => openExternal(group.organizerUrl)}
            >
              Official Organizer Site ↗
            </button>
          </div>
        </div>
      </div>

      {/* Upcoming Events List for this Organization */}
      <div className="calShow-fixtureList">
        {group.events.map((event) => {
          const isSoldOut = /sold out/i.test(event.status);
          return (
            <article key={event.id} className="calShow-fixtureRow">
              <div className="calShow-fixtureInfo">
                <div className="calShow-fixtureTop">
                  <span className="calShow-fixtureDate">{event.dateDisplay}</span>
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
                  Organizer Page ↗
                </button>
                <button
                  type="button"
                  className="calShow-mapBtn"
                  onClick={() => openExternal(event.mapsUrl)}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                  >
                    <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
                    <circle cx="12" cy="11" r="2.2" />
                  </svg>
                  Maps ↗
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function CalendarShowcase({ mode = "page" }: { mode?: "home" | "page" }) {
  const [filter, setFilter] = useState<FilterTab>("beta");
  const [activeOrg, setActiveOrg] = useState<string>(mode === "home" ? "NRL Hunter" : "ALL");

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

  const organizerGroups = useMemo(() => groupEventsByOrganization(visibleEvents), [visibleEvents]);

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

  const organizerItems = CALENDAR_ORGANIZER_LOGOS;

  return (
    <div>
      {/* HEADER + PROUD SHOT BONUS SPONSOR LOCKUP */}
      <div className="calShow-header">
        <div className="calShow-headerMain">
          <div className="calShow-headerTop">
            <div className="calShow-sponsor">
              <span className="calShow-sponsorLabel">SPONSORED BY</span>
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
            <h1 className="calShow-titlePage">Event Calendar</h1>
          ) : (
            <h2 className="calShow-titleHome">Event Calendar</h2>
          )}
          <p className="calShow-copy">{EVENT_CALENDAR_COPY}</p>
        </div>

        <div className="calShow-headerCtas">
          <Link prefetch={false} href="/calendar/submit" className="tv-btn-lime">
            SUBMIT AN EVENT
          </Link>
          {mode === "home" ? (
            <Link prefetch={false} href="/calendar" className="tv-btn-ghost">
              FULL CALENDAR
            </Link>
          ) : null}
        </div>
      </div>

      {/* HIGH-TRUST, CLEARLY LABELED INVITE AN ORGANIZER CARD */}
      <div className="calShow-inviteBox">
        <div className="calShow-inviteHead">
          <div className="calShow-inviteIntro">
            <p className="calShow-inviteEyebrow">INVITE A CLUB, RANGE OR MATCH DIRECTOR</p>
            <h3 className="calShow-inviteTitle">
              Know a match director or show organizer? Send them a free listing invite.
            </h3>
            <p className="calShow-inviteDesc">
              Enter their club name and email below. TNGO.TV sends one clean email with a direct
              2-minute event submission link so their 2027 matches, expos, or range days appear on
              the calendar. No spam, no mailing lists.
            </p>
          </div>
          <button type="button" onClick={() => void copyFormLink()} className="calShow-copyBtn">
            {copiedLink ? "✓ Form Link Copied" : "Copy 2-Min Form Link"}
          </button>
        </div>

        <form className="calShow-inviteForm" onSubmit={(e) => void handleInviteSubmit(e)}>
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
              {busy ? "Sending Invite…" : "Send Listing Invite →"}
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
                Open in Email App ↗
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* PARTICIPATING ASSOCIATIONS & SANCTIONING SERIES — SEAMLESS INFINITE MARQUEE */}
      <div className="calShow-marqueeWrap" aria-label="Sanctioning bodies and series">
        <p className="calShow-marqueeEyebrow">SANCTIONING BODIES &amp; SERIES</p>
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
                const h = opticalHeights[org.id] ?? 40;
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
                      isDup ? "calShow-marqueeItem calShow-marqueeItemDup" : "calShow-marqueeItem"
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

      {/* FEATURED EVENTS: JAN – FEB 2027 */}
      <div className="calShow-schedHead">
        <div>
          <h3 className="calShow-schedTitle">Jan – Feb 2027 Schedule</h3>
        </div>

        {mode === "page" ? (
          <div className="calShow-tabRow" role="tablist" aria-label="Calendar filter">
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
                onClick={() => setFilter(key)}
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
            {BETA_JAN_FEB_2027_EVENTS.length} CONFIRMED JAN–FEB 2027 EVENTS
          </span>
        )}
      </div>

      {/* ORGANIZATION TABS */}
      <div className="calShow-orgTabs" role="tablist" aria-label="Filter events by organization">
        {mode === "page" ? (
          <button
            type="button"
            role="tab"
            aria-selected={selectedOrg === "ALL"}
            onClick={() => setActiveOrg("ALL")}
            className={
              selectedOrg === "ALL" ? "calShow-tabBtn calShow-tabBtnActive" : "calShow-tabBtn"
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
            onClick={() => setActiveOrg(org.name)}
            className={
              selectedOrg === org.name ? "calShow-tabBtn calShow-tabBtnActive" : "calShow-tabBtn"
            }
          >
            {org.name} ({org.count})
          </button>
        ))}
      </div>

      {/* ORGANIZER-GROUPED SCHEDULE: SINGLE LOGO + UPCOMING EVENTS LIST */}
      <div className="calShow-groupStack" aria-label="Event schedule">
        {organizerGroups.map((group) => (
          <OrganizerScheduleGroup key={group.organization} group={group} />
        ))}
      </div>

      {mode === "home" ? (
        <div className="calShow-homeFooter">
          <span className="calShow-homeFooterMeta">
            Showing {visibleEvents.length} of {totalInSelectedOrg} {selectedOrg} events (Jan–Feb
            2027)
          </span>
          <Link prefetch={false} href="/calendar" className="tv-btn-lime">
            OPEN FULL 2027 CALENDAR ({MASTER_CALENDAR_2027_EVENTS.length}) →
          </Link>
        </div>
      ) : null}
    </div>
  );
}
