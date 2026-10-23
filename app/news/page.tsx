import type { Metadata } from "next";
import { headers } from "next/headers";
import { EditorialFooter } from "../editorial/public-shell";
import { HomeNewsSection } from "../home-sections/home-news-section";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { listCalendarEvents } from "../../lib/server/calendar";
import { CalendarSection } from "../calendar/calendar-ui";
import {
  NEWS_DEFAULT_IMAGE,
  NEWS_SECTIONS,
  isIndexableNewsPath,
} from "../../lib/domain/news";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, "/news");
  return {
    title: "News | TNGO TV",
    alternates: {
      canonical: "https://tngo.tv/news",
      types: { "application/rss+xml": "https://tngo.tv/news/rss.xml" },
    },
    openGraph: {
      title: "TNGO News",
      url: "https://tngo.tv/news",
      type: "website",
      images: [{ url: NEWS_DEFAULT_IMAGE, width: 1920, height: 1080 }],
    },
    robots: { index, follow: index, googleBot: { index, follow: index } },
  };
}

export default async function NewsIndexPage() {
  const [feed, events] = await Promise.all([
    homepageNewsFeed(true),
    listCalendarEvents({ upcoming: true, limit: 5 }).catch(() => []),
  ]);
  return (
    <>
      <main className="edPage">
        <nav className="edSection edTabs" aria-label="News sections">
          {NEWS_SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.title}
            </a>
          ))}
          <a href="#sporting-calendar">Sporting calendar</a>
        </nav>
        <h1 className="edHidden">News</h1>
        <HomeNewsSection feed={feed} full />
        <CalendarSection events={events} />
      </main>
      <EditorialFooter />
    </>
  );
}
