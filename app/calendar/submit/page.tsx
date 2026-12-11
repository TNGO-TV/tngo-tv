import React from "react";
import type { Metadata } from "next";
import { EVENT_CALENDAR_COPY } from "../../../lib/domain/calendar-2027";
import { EventSubmitForm } from "./submit-form";

export const metadata: Metadata = {
  title: "Submit an Event | TNGO.TV Event Calendar",
  description: EVENT_CALENDAR_COPY,
  alternates: { canonical: "/calendar/submit" },
};

export const dynamic = "force-dynamic";

export default async function CalendarSubmitPage({
  searchParams,
}: {
  searchParams?: Promise<{ org?: string; ref?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const initialOrg = typeof params.org === "string" ? params.org.slice(0, 120) : "";
  const invitedBy = typeof params.ref === "string" ? params.ref.slice(0, 100) : "";

  return (
    <main id="main-content" className="tv-surface py-10 lg:py-16">
      <div className="tv-container">
        <div className="mx-auto mb-8 max-w-3xl">
          <p className="tv-mono text-xs font-bold uppercase tracking-wider text-tv-lime">
            TNGO.TV EVENT CALENDAR
          </p>
          <h1 className="mt-2 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
            List Your Event on TNGO
          </h1>
          <p className="mt-3 text-base leading-relaxed text-tv-muted">{EVENT_CALENDAR_COPY}</p>
        </div>

        <EventSubmitForm initialOrg={initialOrg} invitedBy={invitedBy} />
      </div>
    </main>
  );
}
