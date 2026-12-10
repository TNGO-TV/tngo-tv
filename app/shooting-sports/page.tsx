import type { Metadata } from "next";
import Link from "next/link";
import { listCalendarEvents } from "../../lib/server/calendar";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { AgeGateBoundary } from "../age-gate";
import { PageHead } from "../ui/page-head";

export const metadata: Metadata = {
  alternates: { canonical: "/shooting-sports" },
  title: "Shooting Sports | TNGO TV",
  description: "Shooting Sports on TNGO TV.",
};

const AREAS = [
  ["Match coverage", "Films and Stories from the line.", "/watch", "Watch films"],
  ["Competitors", "The shooters, their gear and how they got there.", "/creators", "Meet creators"],
  ["Calendar", "Every match we cover, month by month.", "/calendar", "Open calendar"],
] as const;

export default async function ShootingSportsPage() {
  const [events, newsFeed] = await Promise.all([
    listCalendarEvents({ upcoming: true, limit: 6 }).catch(() => []),
    homepageNewsFeed(true).catch(() => null),
  ]);
  const sportStories = (newsFeed?.categories.sport ?? []).slice(0, 6);

  return (
    <main id="main-content" className="tv-surface">
      <AgeGateBoundary />
      <PageHead
        eyebrow="Shooting sports"
        title="Beyond the score."
        lede="Competition, people and perspective. Match coverage, competitor stories and the sporting calendar."
      />
      <section className="tv-section">
        <div className="tv-container grid gap-6 md:grid-cols-3">
          {AREAS.map(([title, text, href, action]) => (
            <section key={title} className="tv-panel flex flex-col justify-between gap-4">
              <div>
                <h2 className="mb-2 text-lg font-bold">{title}</h2>
                <p className="text-tv-muted">{text}</p>
              </div>
              <Link href={href} className="tv-link">
                {action} →
              </Link>
            </section>
          ))}
        </div>
      </section>

      <section className="tv-section" aria-label="Upcoming matches">
        <div className="tv-container">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="tv-h2">Upcoming matches</h2>
            <Link href="/calendar" className="tv-link">
              Full sporting calendar →
            </Link>
          </div>
          {events.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => (
                <article key={event.id} className="tv-panel flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-tv-muted">
                    {event.date}
                    {event.discipline ? ` · ${event.discipline}` : ""}
                  </span>
                  <h3 className="text-base font-bold">
                    <Link href={`/calendar/${event.id}`}>{event.name}</Link>
                  </h3>
                  {event.location && <p className="text-sm text-tv-muted">{event.location}</p>}
                </article>
              ))}
            </div>
          ) : (
            <p className="tv-empty">
              No upcoming matches scheduled yet. Check the{" "}
              <Link href="/calendar" className="tv-link">
                Sporting Calendar
              </Link>{" "}
              for season dates.
            </p>
          )}
        </div>
      </section>

      <section className="tv-section" aria-label="TNGO Sport News">
        <div className="tv-container">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="tv-h2">TNGO Sport News</h2>
            <Link href="/news" className="tv-link">
              All TNGO News →
            </Link>
          </div>
          {sportStories.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {sportStories.map((story) => (
                <article key={story.slug} className="tv-panel flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-tv-muted">
                    {story.date}
                  </span>
                  <h3 className="text-base font-bold">
                    <Link href={story.href}>{story.headline}</Link>
                  </h3>
                </article>
              ))}
            </div>
          ) : (
            <p className="tv-empty">
              Sport News stories publish here as they are approved in the TNGO Newsroom.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
