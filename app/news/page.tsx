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

function NewsStoryCard({ story }: { story: HomeNewsStory }) {
  return (
    <Link
      prefetch={false}
      href={story.href}
      className="group flex flex-col border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
    >
      <div className="aspect-video w-full overflow-hidden border-b border-tv-line bg-tv-ink">
        {story.image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={story.image}
            srcSet={story.srcSet}
            sizes="(max-width: 768px) 100vw, 25vw"
            alt={story.alt}
            loading="lazy"
            className="h-full w-full object-contain object-center"
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <h3 className="text-base font-bold leading-snug text-white group-hover:text-tv-lime">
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

  return (
    <main id="main-content" className="tv-surface">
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
      <section className="border-b border-tv-line py-10 lg:py-14">
        <div className="tv-container">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-tv-line pb-6">
            <div>
              <div className="tv-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-tv-lime">
                <span className="h-2 w-2 rounded-full bg-tv-lime" aria-hidden="true" />
                <span>INDEPENDENT EDITORIAL DESK</span>
              </div>
              <h1 className="mt-2 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
                TNGO Newsroom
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
                <Link
                  prefetch={false}
                  href={lead.href}
                  className="group flex h-full flex-col border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
                >
                  <div className="aspect-video w-full overflow-hidden border-b border-tv-line bg-tv-ink">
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
                  <div className="flex flex-1 flex-col justify-between gap-4 p-6">
                    <div>
                      <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                        {seriesTitle(lead.series)}
                      </span>
                      <h2 className="mt-2 text-2xl font-bold leading-tight text-white group-hover:text-tv-lime sm:text-3xl">
                        {lead.headline}
                      </h2>
                    </div>
                    <time className="tv-mono text-xs text-tv-muted" dateTime={lead.date}>
                      {displayEditionDate(lead.date)}
                    </time>
                  </div>
                </Link>
              ) : (
                <p className="border border-tv-line bg-tv-panel p-6 text-sm text-tv-muted">
                  No articles are published yet.
                </p>
              )}
            </div>

            {/* Latest 4 Rail */}
            <div className="flex flex-col gap-3 lg:col-span-5">
              <div className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-muted">
                LATEST DISPATCHES
              </div>
              {sideStories.length > 0 ? (
                <div className="flex flex-1 flex-col gap-3">
                  {sideStories.map((story) => (
                    <Link
                      prefetch={false}
                      key={story.slug}
                      href={story.href}
                      className="group flex items-center gap-4 border border-tv-line bg-tv-panel p-3 transition-colors hover:border-tv-lime"
                    >
                      <div className="aspect-video w-28 shrink-0 overflow-hidden border border-tv-line bg-tv-ink">
                        {story.image ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={story.image}
                            srcSet={story.srcSet}
                            sizes="112px"
                            alt={story.alt}
                            loading="lazy"
                            className="h-full w-full object-contain object-center"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="tv-mono block text-[10px] font-semibold uppercase tracking-wider text-tv-lime">
                          {seriesTitle(story.series)}
                        </span>
                        <h3 className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-white group-hover:text-tv-lime">
                          {story.headline}
                        </h3>
                        <time
                          className="tv-mono mt-1 block text-[11px] text-tv-muted"
                          dateTime={story.date}
                        >
                          {displayEditionDate(story.date)}
                        </time>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-tv-muted">More articles appear as they are published.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. EDITORIAL SERIES ROWS (a series with no published articles is not drawn) */}
      {NEWS_SERIES.map((series) => {
        const items = (feed.categories[series.id as keyof typeof feed.categories] ?? []).slice(
          0,
          4,
        );
        if (items.length === 0) return null;
        return (
          <section key={series.id} id={series.id} className="border-b border-tv-line py-10">
            <div className="tv-container">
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

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {items.map((story) => (
                  <NewsStoryCard key={story.slug} story={story} />
                ))}
              </div>
            </div>
          </section>
        );
      })}

      {/* 3. UPCOMING SPORTING CALENDAR STRIP */}
      <section className="py-12">
        <div className="tv-container">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                COMPETITION SCHEDULE
              </span>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                Sporting Calendar
              </h2>
            </div>
            <Link href="/calendar" className="tv-btn-lime">
              View Full Calendar
            </Link>
          </div>

          {events.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
              {events.map((event) => (
                <Link
                  prefetch={false}
                  key={event.id}
                  href={`/calendar/${encodeURIComponent(event.id)}`}
                  className="group flex flex-col justify-between gap-3 border border-tv-line bg-tv-panel p-4 transition-colors hover:border-tv-lime"
                >
                  <div>
                    <span className="tv-mono text-xs font-semibold text-tv-lime">
                      {formatEventDate(event.date)}
                    </span>
                    <h3 className="mt-2 text-sm font-bold leading-snug text-white group-hover:text-tv-lime">
                      {event.name}
                    </h3>
                  </div>
                  <div className="text-xs text-tv-muted">
                    {[event.discipline, event.location].filter(Boolean).join(" · ")}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="border border-tv-line bg-tv-panel p-6 text-sm text-tv-muted">
              No upcoming events are published yet.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
