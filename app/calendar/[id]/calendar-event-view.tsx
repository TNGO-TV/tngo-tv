import React from "react";
import Link, { PublicAnchor } from "../../visitor-navigation";
import { eventHasImage, type CalendarEvent } from "../../../lib/domain/calendar";

function formatEventDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatShortDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function CalendarEventView({
  event,
  related,
}: {
  event: CalendarEvent;
  related: CalendarEvent[];
}) {
  return (
    <main id="main-content" className="tv-surface">
      <article className="py-10 lg:py-14">
        <div className="tv-container max-w-4xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-4">
            <Link href="/calendar" className="tv-btn-ghost">
              ← Back to Sporting Calendar
            </Link>
            <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
              {event.discipline || "COMPETITION"}
            </span>
          </div>

          <div className="border border-tv-line bg-tv-panel">
            {eventHasImage(event) ? (
              <div className="aspect-video w-full overflow-hidden border-b border-tv-line bg-tv-ink">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={event.image}
                  alt={event.name}
                  loading="eager"
                  fetchPriority="high"
                  className="h-full w-full object-cover object-center"
                />
              </div>
            ) : null}

            <div className="p-6 sm:p-10">
              <div className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                {formatEventDate(event.date)}
              </div>
              <h1 className="mt-3 text-3xl font-bold leading-tight tracking-[-0.025em] text-white sm:text-5xl">
                {event.name}
              </h1>

              <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-tv-line pt-6 sm:grid-cols-3">
                <div>
                  <dt className="tv-mono text-[11px] uppercase tracking-wider text-tv-muted">
                    DATE
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-white">
                    {formatShortDate(event.date)}
                  </dd>
                </div>
                <div>
                  <dt className="tv-mono text-[11px] uppercase tracking-wider text-tv-muted">
                    DISCIPLINE
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-white">
                    {event.discipline || "Shooting Sports"}
                  </dd>
                </div>
                <div>
                  <dt className="tv-mono text-[11px] uppercase tracking-wider text-tv-muted">
                    LOCATION
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-white">
                    {event.location || "TBA"}
                  </dd>
                </div>
              </dl>

              {event.link ? (
                <div className="mt-8 border-t border-tv-line pt-6">
                  <PublicAnchor
                    href={event.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tv-btn-lime"
                  >
                    Official Match Information ↗
                  </PublicAnchor>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </article>

      {related.length > 0 ? (
        <section className="border-t border-tv-line py-12">
          <div className="tv-container">
            <h2 className="mb-6 text-2xl font-bold tracking-tight text-white">
              More Upcoming Events
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <Link
                  key={item.id}
                  href={`/calendar/${encodeURIComponent(item.id)}`}
                  className="group flex flex-col justify-between gap-4 border border-tv-line bg-tv-panel p-5 transition-colors hover:border-tv-lime"
                >
                  <div>
                    <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                      {formatShortDate(item.date)}
                    </span>
                    <h3 className="mt-2 text-base font-bold leading-snug text-white group-hover:text-tv-lime">
                      {item.name}
                    </h3>
                  </div>
                  <div className="text-xs text-tv-muted">
                    {[item.discipline, item.location].filter(Boolean).join(" · ")}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
