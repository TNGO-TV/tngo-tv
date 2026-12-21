import type { Metadata } from "next";
import Link from "next/link";
import { visibleHomeMedia } from "../../lib/domain/home-editorial";
import { listCalendarEvents } from "../../lib/server/calendar";
import { publishedHomeMedia } from "../../lib/server/home-editorial";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { AgeGateBoundary } from "../age-gate";
import { LiveBroadcastTrailer } from "../homepage/live-broadcast-trailer";
import "./shooting-sports.css";

export const metadata: Metadata = {
  alternates: { canonical: "/shooting-sports" },
  title: "Shooting Sports | TNGO TV",
  description: "Match coverage, competitors and the 2027 shooting sports calendar on TNGO TV.",
};

const AREAS = [
  ["Match coverage", "Films and Stories from matches.", "/watch", "Watch films"],
  ["Competitors", "Who is shooting, and what they shoot with.", "/creators", "Meet creators"],
  ["Calendar", "Matches and events for 2027.", "/calendar", "Open calendar"],
] as const;

function displayDate(value: string) {
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function ShootingSportsPage() {
  const [events, newsFeed, homeMedia] = await Promise.all([
    listCalendarEvents({ upcoming: true, limit: 6 }).catch(() => []),
    homepageNewsFeed(true).catch(() => null),
    publishedHomeMedia().catch(() => []),
  ]);
  const sportStories = (newsFeed?.categories.sport ?? []).slice(0, 6);
  const trailerRecord = visibleHomeMedia(homeMedia).find(
    (item) => item.slot === "live-broadcast-trailer",
  );

  return (
    <main id="main-content" className="tv-surface sportsPage">
      <AgeGateBoundary />
      <header className="sportsHero">
        <div className="tv-container">
          <div className="sportsHeroInner">
            <h1 className="sportsHeroTitle">Shooting sports</h1>
            <p className="sportsHeroLede">
              Match films, the people who shoot them, and the dates for the 2027 season.
            </p>
          </div>
        </div>
      </header>

      <LiveBroadcastTrailer record={trailerRecord} mode="shooting-sports" />

      <section className="sportsSection" aria-label="Coverage areas">
        <div className="tv-container">
          <div className="sportsPillarGrid">
            {AREAS.map(([title, text, href, action]) => (
              <section key={title} className="sportsPillarCard">
                <div>
                  <h2>{title}</h2>
                  <p>{text}</p>
                </div>
                <Link href={href} className="tv-link">
                  {action}
                </Link>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="sportsSection" aria-label="Upcoming matches">
        <div className="tv-container">
          <div className="sportsSectionHead">
            <h2>Upcoming matches</h2>
            <Link href="/calendar" className="tv-link">
              Full calendar
            </Link>
          </div>
          {events.length > 0 ? (
            <div className="sportsCardGrid">
              {events.map((event) => (
                <article key={event.id} className="sportsItemCard">
                  <span className="sportsItemMeta">
                    {displayDate(event.date)}
                    {event.discipline ? ` · ${event.discipline}` : ""}
                  </span>
                  <h3>
                    <Link href={`/calendar/${event.id}`}>{event.name}</Link>
                  </h3>
                  {event.location && <p className="sportsItemLocation">{event.location}</p>}
                </article>
              ))}
            </div>
          ) : (
            <p className="sportsEmptyBox">
              The 2027 match dates are on the{" "}
              <Link href="/calendar" className="tv-link">
                event calendar
              </Link>
              .
            </p>
          )}
        </div>
      </section>

      <section className="sportsSection" aria-label="TNGO Sport News">
        <div className="tv-container">
          <div className="sportsSectionHead">
            <h2>Sport news</h2>
            <Link href="/news" className="tv-link">
              All news
            </Link>
          </div>
          {sportStories.length > 0 ? (
            <div className="sportsCardGrid">
              {sportStories.map((story) => (
                <article key={story.slug} className="sportsItemCard">
                  <span className="sportsItemMeta">{displayDate(story.date)}</span>
                  <h3>
                    <Link href={story.href}>{story.headline}</Link>
                  </h3>
                </article>
              ))}
            </div>
          ) : (
            <p className="sportsEmptyBox">No sport news yet.</p>
          )}
        </div>
      </section>
    </main>
  );
}
