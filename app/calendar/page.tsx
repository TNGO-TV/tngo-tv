import { CalendarSchema, EventLinks } from "./event-links";
import React from "react";
import Link from "../visitor-navigation";
import type { Metadata } from "next";
import { logError } from "../../lib/server/log";
import { listCalendarEvents } from "../../lib/server/calendar";
import { eventHasImage } from "../../lib/domain/calendar";
import { EVENT_CALENDAR_COPY } from "../../lib/domain/calendar-2027";
import { CalendarShowcase } from "./calendar-showcase";

export const metadata: Metadata = {
  title: "Event Calendar | TNGO TV",
  description: EVENT_CALENDAR_COPY,
  alternates: { canonical: "/calendar" },
};

export const dynamic = "force-dynamic";

function formatEventDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export default async function CalendarPage() {
  const d1Events = await listCalendarEvents({ upcoming: true, limit: 12 }).catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.calendar.index", error);
    }
    return [];
  });

  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <CalendarSchema events={d1Events} />
      <section className="border-b border-tv-line py-10 lg:py-14">
        <div className="tv-container">
          <CalendarShowcase mode="page" />

          {d1Events.length > 0 ? (
            <div className="mt-14 border-t border-tv-line pt-10">
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Studio-Published Fixtures
                </h2>
                <span className="tv-mono text-xs uppercase tracking-wider text-tv-muted">
                  {d1Events.length} {d1Events.length === 1 ? "EVENT" : "EVENTS"}
                </span>
              </div>
              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {d1Events.map((event) => (
                  <article
                    key={event.id}
                    className="flex flex-col border border-tv-line bg-tv-panel"
                  >
                    <Link
                      href={`/calendar/${encodeURIComponent(event.id)}`}
                      className="group flex flex-1 flex-col transition-colors hover:border-tv-lime"
                    >
                      <div className="aspect-video w-full overflow-hidden border-b border-tv-line bg-tv-ink">
                        {eventHasImage(event) ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={event.image}
                            alt={event.name}
                            loading="lazy"
                            className="h-full w-full object-contain"
                          />
                        ) : null}
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                        <div>
                          <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                            {formatEventDate(event.date)}
                          </span>
                          <h3 className="mt-2 text-lg font-bold leading-snug text-white group-hover:text-tv-lime">
                            {event.name}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-tv-line pt-3 text-xs text-tv-muted">
                          <span>{event.discipline || "Shooting Sports"}</span>
                          <span>{event.location}</span>
                        </div>
                      </div>
                    </Link>
                    <div className="px-5 pb-5">
                      <EventLinks event={event} />
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
