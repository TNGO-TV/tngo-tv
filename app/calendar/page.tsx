import React from "react";
import Link from "../figma-layouts/visitor-navigation";
import type { Metadata } from "next";
import { logError } from "../../lib/server/log";
import { listCalendarEvents } from "../../lib/server/calendar";
import { eventHasImage } from "../../lib/domain/calendar";
import "./calendar-redesign.css";

export const metadata: Metadata = {
  title: "Sporting calendar | TNGO TV",
  alternates: { canonical: "/calendar" },
};

export const dynamic = "force-dynamic";

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  const year = date.getUTCFullYear();
  const mon = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${mon}`;
}

function formatMonthHeading(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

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

export default async function CalendarPage({
  searchParams,
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const requested = (await searchParams)?.month;
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) ? requested : currentMonth;

  const events = await listCalendarEvents({ month }).catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.calendar.index", error);
    }
    return [];
  });

  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);
  const monthHeading = formatMonthHeading(month);

  return (
    <main id="main-content" className="tngo-cal-r1">
      {/* HEADER & MONTH SWITCHER */}
      <section className="border-b border-[#262A30] py-10 lg:py-14">
        <div className="cal-container">
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-[#262A30] pb-6">
            <div>
              <div className="cal-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                <span>COMPETITION SCHEDULE</span>
              </div>
              <h1 className="mt-2 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
                Sporting Calendar
              </h1>
              <p className="mt-3 max-w-2xl text-base text-[#9CA3AF]">
                Upcoming precision rifle, practical pistol, clay target, and multi-gun matches
                tracked by TNGO Newsroom.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/calendar?month=${prevMonth}`} className="cal-btn-ghost">
                ← {formatMonthHeading(prevMonth)}
              </Link>
              {month !== currentMonth ? (
                <Link href="/calendar" className="cal-btn-ghost">
                  This Month
                </Link>
              ) : null}
              <Link href={`/calendar?month=${nextMonth}`} className="cal-btn-ghost">
                {formatMonthHeading(nextMonth)} →
              </Link>
            </div>
          </div>

          <div className="mt-8 flex items-center justify-between">
            <h2 className="text-2xl font-bold tracking-tight text-white">{monthHeading}</h2>
            <span className="cal-mono text-xs uppercase tracking-wider text-[#9CA3AF]">
              {events.length} {events.length === 1 ? "EVENT" : "EVENTS"}
            </span>
          </div>

          {/* EVENTS GRID */}
          {events.length > 0 ? (
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => (
                <Link
                  key={event.id}
                  href={`/calendar/${encodeURIComponent(event.id)}`}
                  className="group flex flex-col border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
                >
                  <div className="aspect-video w-full overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
                    {eventHasImage(event) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={event.image}
                        alt={event.name}
                        loading="lazy"
                        className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div>
                      <span className="cal-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
                        {formatEventDate(event.date)}
                      </span>
                      <h3 className="mt-2 text-lg font-bold leading-snug text-white group-hover:text-[#C8E600]">
                        {event.name}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262A30] pt-3 text-xs text-[#9CA3AF]">
                      <span>{event.discipline || "Shooting Sports"}</span>
                      <span>{event.location}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="mt-6 border border-[#262A30] bg-[#141619] p-10 text-center">
              <p className="text-base font-semibold text-white">
                No published matches scheduled for {monthHeading}.
              </p>
              <p className="mt-2 text-sm text-[#9CA3AF]">
                Check adjacent months or visit the TNGO Newsroom for recent match reports.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link href={`/calendar?month=${nextMonth}`} className="cal-btn-lime">
                  View {formatMonthHeading(nextMonth)}
                </Link>
                <Link href="/news" className="cal-btn-ghost">
                  TNGO Newsroom
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
