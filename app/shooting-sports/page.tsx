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
  description: "Shooting Sports on TNGO TV.",
};

const AREAS = [
  ["Match coverage", "Films and Stories from the line.", "/watch", "Watch films"],
  ["Competitors", "The shooters, their gear and how they got there.", "/creators", "Meet creators"],
  ["Calendar", "Every match we cover, month by month.", "/calendar", "Open calendar"],
] as const;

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
            <p className="sportsEyebrow">Shooting sports</p>
            <h1 className="sportsHeroTitle">Beyond the score.</h1>
            <p className="sportsHeroLede">
              Competition, people and perspective. Match coverage, competitor stories and the
              sporting calendar.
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
                  {action} →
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
              Full sporting calendar →
            </Link>
          </div>
          {events.length > 0 ? (
            <div className="sportsCardGrid">
              {events.map((event) => (
                <article key={event.id} className="sportsItemCard">
                  <span className="sportsItemMeta">
                    {event.date}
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
              No upcoming matches scheduled yet. Check the{" "}
              <Link href="/calendar" className="tv-link">
                Sporting Calendar
              </Link>{" "}
              for season dates.
            </p>
          )}
        </div>
      </section>

      <section className="sportsSection" aria-label="TNGO Sport News">
        <div className="tv-container">
          <div className="sportsSectionHead">
            <h2>TNGO Sport News</h2>
            <Link href="/news" className="tv-link">
              All TNGO News →
            </Link>
          </div>
          {sportStories.length > 0 ? (
            <div className="sportsCardGrid">
              {sportStories.map((story) => (
                <article key={story.slug} className="sportsItemCard">
                  <span className="sportsItemMeta">{story.date}</span>
                  <h3>
                    <Link href={story.href}>{story.headline}</Link>
                  </h3>
                </article>
              ))}
            </div>
          ) : (
            <p className="sportsEmptyBox">
              Sport News stories publish here as they are approved in the TNGO Newsroom.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
