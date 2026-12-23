import React from "react";
import Link, { PublicAnchor } from "../visitor-navigation";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { logError } from "../../lib/server/log";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { listCalendarEvents } from "../../lib/server/calendar";
import {
  NEWS_SERIES,
  displayEditionDate,
  isIndexableNewsPath,
  seriesTitle,
} from "../../lib/domain/news";
import type { HomeNewsStory } from "../../lib/domain/home-news";
import { CalendarShowcase } from "../calendar/calendar-showcase";
import "./news-redesign.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, "/news");
  return {
    title: "News | TNGO TV",
    alternates: {
      canonical: "https://tngo.tv/news",
      types: {
        "application/rss+xml": "https://tngo.tv/news/rss.xml",
        "application/xml": "https://tngo.tv/news/sitemap.xml",
      },
    },
    openGraph: {
      title: "TNGO News",
      url: "https://tngo.tv/news",
      type: "website",
    },
    robots: { index, follow: index, googleBot: { index, follow: index } },
  };
}

function formatEventDate(iso: string) {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function NewsStoryCard({ story, sizes }: { story: HomeNewsStory; sizes: string }) {
  return (
    <Link prefetch={false} href={story.href} className="group flex flex-col">
      <div className="aspect-video w-full overflow-hidden bg-tv-ink">
        {story.image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={story.image}
            srcSet={story.srcSet}
            sizes={sizes}
            alt={story.alt}
            loading="lazy"
            className="h-full w-full object-contain object-center"
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-3 pt-4">
        <h3 className="text-base font-bold leading-snug text-white group-hover:underline">
          {story.headline}
        </h3>
        <time className="tv-mono text-xs text-tv-muted" dateTime={story.date}>
          {displayEditionDate(story.date)}
        </time>
      </div>
    </Link>
  );
}

/** /news: TNGO Newsroom in matte broadcast charcoal. Sections never hide; empty slots stay neutral dark boxes with no wireframe text. */
export default async function NewsIndexPage() {
  const [feed, events] = await Promise.all([
    homepageNewsFeed(true),
    listCalendarEvents({ upcoming: true, limit: 5 }).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.index", error);
      }
      return [];
    }),
  ]);

  const lead = feed.lead;
  const sideStories = feed.side.slice(0, 4);
  // The feature's photo is at the top, so its series lists the stories after it.
  const listed = NEWS_SERIES.flatMap((series) => {
    const all = feed.categories[series.id as keyof typeof feed.categories] ?? [];
    return all.length > 0
      ? [{ series, items: all.filter((story) => story.slug !== lead?.slug).slice(0, 3) }]
      : [];
  });
  // Two neighbouring series with one story each share a row, so neither leaves a gap.
  const rows: Array<(typeof listed)[number] & { half: boolean }> = [];
  for (let index = 0; index < listed.length; index += 1) {
    const [row, next] = [listed[index], listed[index + 1]];
    const pair = row.items.length <= 1 && next !== undefined && next.items.length <= 1;
    rows.push({ ...row, half: pair });
    if (pair) {
      rows.push({ ...next, half: true });
      index += 1;
    }
  }

  return (
    <main id="main-content" className="calendarPage tv-surface tv-surface-light">
      {/* NEWSROOM DESK BAR */}
      <nav aria-label="TNGO Newsroom sections" className="nw-desk-bar">
        <div className="tv-container">
          <div className="nw-desk-inner">
            <div className="nw-desk-links">
              <Link prefetch={false} href="/news" className="nw-desk-pill nw-desk-pill-active">
                All News
              </Link>
              {NEWS_SERIES.map((item) => (
                <Link
                  key={item.id}
                  prefetch={false}
                  href={`/news#${item.id}`}
                  className="nw-desk-pill"
                >
                  {item.heading}
                </Link>
              ))}
            </div>
            <div className="nw-desk-links">
              <Link prefetch={false} href="/calendar" className="nw-desk-pill">
                2027 Calendar
              </Link>
              <a href="/news/rss.xml" className="nw-desk-pill">
                RSS
              </a>
            </div>
          </div>
        </div>
      </nav>

      {/* 1. MASTHEAD & FEATURE LEAD + LATEST 4 */}
      <section className="py-10 lg:py-14">
        <div className="tv-container">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="mt-2 text-4xl font-bold leading-[1.08] text-white sm:text-5xl">
                TNGO News
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/calendar" className="tv-btn-ghost">
                2027 Event Calendar
              </Link>
              <a href="/news/rss.xml" className="tv-btn-ghost">
                RSS Feed
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Lead Feature */}
            <div className="lg:col-span-7">
              {lead ? (
                <Link prefetch={false} href={lead.href} className="group flex h-full flex-col">
                  <div className="aspect-video w-full overflow-hidden bg-tv-ink">
                    {lead.image ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={lead.image}
                        srcSet={lead.srcSet}
                        sizes="(max-width: 1024px) 100vw, 58vw"
                        alt={lead.alt}
                        loading="eager"
                        fetchPriority="high"
                        className="h-full w-full object-contain object-center"
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-4 pt-6">
                    <div>
                      <span className="tv-mono text-xs font-semibold text-tv-lime">
                        {seriesTitle(lead.series)}
                      </span>
                      <h2 className="mt-2 text-2xl font-bold leading-tight text-white group-hover:underline sm:text-3xl">
                        {lead.headline}
                      </h2>
                    </div>
                    <time className="tv-mono text-xs text-tv-muted" dateTime={lead.date}>
                      {displayEditionDate(lead.date)}
                    </time>
                  </div>
                </Link>
              ) : (
                <p className="text-sm text-tv-muted">No articles are published yet.</p>
              )}
            </div>

            {/* The latest four in words: each story's photo appears once, in its own series below. */}
            <div className="lg:col-span-5">
              <h2 className="text-lg font-bold text-white">Latest</h2>
              {sideStories.length > 0 ? (
                <ul className="nw-latest">
                  {sideStories.map((story) => (
                    <li key={story.slug}>
                      <Link prefetch={false} href={story.href} className="group block">
                        <span className="block text-sm font-semibold text-tv-muted">
                          {seriesTitle(story.series)}
                        </span>
                        <h3 className="mt-1 text-lg font-bold leading-snug text-white group-hover:underline">
                          {story.headline}
                        </h3>
                        <time className="mt-1 block text-sm text-tv-muted" dateTime={story.date}>
                          {displayEditionDate(story.date)}
                        </time>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-tv-muted">More articles appear as they are published.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. EDITORIAL SERIES (a series with no published articles is not drawn) */}
      <div className="tv-container nw-series">
        {rows.map(({ series, items, half }) => (
          <section key={series.id} id={series.id} data-half={half ? "true" : undefined}>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-2xl font-bold tracking-tight text-white">{series.heading}</h2>
              {series.sponsor ? (
                <PublicAnchor
                  href={series.sponsor.url}
                  entityName={series.sponsor.name}
                  section="news"
                  className="nw-sponsor-lockup"
                >
                  <span>Sponsored by</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={series.sponsor.logo}
                    width={series.sponsor.logoWidth}
                    height={series.sponsor.logoHeight}
                    alt={series.sponsor.name}
                    loading="lazy"
                  />
                </PublicAnchor>
              ) : null}
            </div>
            {items.length > 0 ? (
              <div className="nw-series-grid" data-count={items.length}>
                {items.map((story) => (
                  <NewsStoryCard
                    key={story.slug}
                    story={story}
                    sizes={
                      items.length === 3
                        ? "(max-width: 640px) 100vw, 33vw"
                        : "(max-width: 640px) 100vw, 50vw"
                    }
                  />
                ))}
              </div>
            ) : lead ? (
              <Link
                prefetch={false}
                href={lead.href}
                className="text-lg font-bold text-white hover:underline"
              >
                {lead.headline}
              </Link>
            ) : null}
          </section>
        ))}
      </div>

      {/* Full schedule and additional Studio fixtures */}
      <section id="calendar" className="py-12">
        <div className="tv-container">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                Sporting Calendar
              </h2>
            </div>
            <Link href="/calendar" className="tv-btn-lime">
              View Full Calendar
            </Link>
          </div>

          <CalendarShowcase mode="news" />
          {events.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
              {events.map((event) => (
                <Link
                  prefetch={false}
                  key={event.id}
                  href={`/calendar/${encodeURIComponent(event.id)}`}
                  className="group flex flex-col justify-between gap-3"
                >
                  <div>
                    <span className="tv-mono text-xs font-semibold text-tv-lime">
                      {formatEventDate(event.date)}
                    </span>
                    <h3 className="mt-2 text-sm font-bold leading-snug text-white group-hover:underline">
                      {event.name}
                    </h3>
                  </div>
                  <div className="text-xs text-tv-muted">
                    {[event.discipline, event.location].filter(Boolean).join(" · ")}
                  </div>
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
