import type { Metadata } from "next";
import Link from "next/link";
import { visibleHomeMedia } from "../../lib/domain/home-editorial";
import { withSchedule } from "../../lib/domain/calendar-schedule";
import { listCalendarEvents } from "../../lib/server/calendar";
import { publishedHomeMedia } from "../../lib/server/home-editorial";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { AgeGateBoundary } from "../age-gate";
import { LinkRows, PhotoHero } from "../ui/photo-page";
import { LiveBroadcastTrailer } from "../homepage/live-broadcast-trailer";
import "./shooting-sports.css";

export const metadata: Metadata = {
  alternates: { canonical: "/shooting-sports" },
  title: "Shooting Sports | TNGO TV",
  description: "Match coverage, competitors and the 2027 shooting sports calendar on TNGO TV.",
};

const AREAS = [
  {
    title: "Match coverage",
    body: "Films and Stories from matches.",
    href: "/watch",
    cta: "Watch films",
  },
  {
    title: "Competitors",
    body: "Who is shooting, and what they shoot with.",
    href: "/creators",
    cta: "Meet creators",
  },
  {
    title: "Calendar",
    body: "Matches and events for 2027.",
    href: "/calendar",
    cta: "Open calendar",
  },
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
  const [published, newsFeed, homeMedia] = await Promise.all([
    listCalendarEvents({ upcoming: true, limit: 6 }).catch(() => []),
    homepageNewsFeed(true).catch(() => null),
    publishedHomeMedia().catch(() => []),
  ]);
  const events = withSchedule(published, { upcoming: true, limit: 6 });
  const next = events[0];
  const sportStories = (newsFeed?.categories.sport ?? []).slice(0, 6);
  const trailerRecord = visibleHomeMedia(homeMedia).find(
    (item) => item.slot === "live-broadcast-trailer",
  );

  return (
    <main id="main-content" className="tv-surface">
      <AgeGateBoundary />
      <PhotoHero
        title="Shooting sports"
        lede="Match films, the people who shoot them, and the dates for the 2027 season."
        aside={
          next ? (
            <>
              <p className="sportsNext">Next on the calendar</p>
              <h2>
                <Link href={`/calendar/${next.id}`}>{next.name}</Link>
              </h2>
              <p>{next.dates ?? displayDate(next.date)}</p>
              <p>{[next.discipline, next.location].filter(Boolean).join(", ")}</p>
            </>
          ) : null
        }
      >
        <Link href="/calendar" className="tv-btn-lime">
          See the 2027 calendar
        </Link>
        <Link href="/watch" className="tv-btn-ghost photoHeroSecond">
          Watch films
        </Link>
      </PhotoHero>

      <LiveBroadcastTrailer record={trailerRecord} mode="shooting-sports" />

      <section className="photoSection" aria-label="Coverage areas">
        <div className="tv-container">
          <h2>Where to start</h2>
          <LinkRows rows={AREAS} />
        </div>
      </section>

      <section className="photoSection photoSection--raised" aria-label="Upcoming matches">
        <div className="tv-container">
          <div className="photoSectionHead">
            <h2>Upcoming matches</h2>
            <Link href="/calendar" className="photoLink">
              Full calendar
            </Link>
          </div>
          <ul className="sportsMatches">
            {events.map((event) => (
              <li key={event.id}>
                <Link href={`/calendar/${event.id}`}>
                  <span className="sportsMatchDate">{event.dates ?? displayDate(event.date)}</span>
                  <span className="sportsMatchName">{event.name}</span>
                  <span className="sportsMatchPlace">
                    {[event.discipline, event.location].filter(Boolean).join(", ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="photoSection" aria-label="TNGO Sport News">
        <div className="tv-container">
          <div className="photoSectionHead">
            <h2>Sport news</h2>
            <Link href="/news" className="photoLink">
              All news
            </Link>
          </div>
          {sportStories.length > 0 ? (
            <ul className="photoCards" data-columns="3">
              {sportStories.map((story) => (
                <li key={story.slug}>
                  <Link href={story.href} className="photoCard">
                    {story.image ? (
                      <span className="photoCardMedia">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={story.image}
                          srcSet={story.srcSet}
                          sizes="(min-width: 1000px) 420px, (min-width: 640px) 50vw, 100vw"
                          alt={story.alt ?? ""}
                          loading="lazy"
                        />
                      </span>
                    ) : null}
                    <span className="photoCardMeta">{displayDate(story.date)}</span>
                    <h3>{story.headline}</h3>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sportsNoNews">No sport news yet.</p>
          )}
        </div>
      </section>
    </main>
  );
}
