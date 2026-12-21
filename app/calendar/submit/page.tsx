import React from "react";
import type { Metadata } from "next";
import { EventSubmitForm } from "./submit-form";

const INTRO =
  "Running a match, hunt, tournament or show? Send us the details. We check them, then add your event to the TNGO calendar.";

export const metadata: Metadata = {
  title: "Submit an Event | TNGO.TV Event Calendar",
  description: INTRO,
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
    <main id="main-content" className="tv-surface tv-surface-light py-10 lg:py-16">
      <div className="tv-container">
        <div className="mx-auto mb-8 max-w-3xl">
          <h1 className="mt-2 text-4xl font-bold leading-[1.08] text-white sm:text-5xl">
            List your event
          </h1>
          <p className="mt-3 text-base leading-relaxed text-tv-muted">{INTRO}</p>
        </div>

        <EventSubmitForm initialOrg={initialOrg} invitedBy={invitedBy} />
      </div>
    </main>
  );
}
