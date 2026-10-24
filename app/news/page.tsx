import type { Metadata } from "next";
import { headers } from "next/headers";
import { EditorialFooter } from "../editorial/public-shell";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { listCalendarEvents } from "../../lib/server/calendar";
import { CalendarSection } from "../calendar/calendar-ui";
import { NEWS_SECTIONS, isIndexableNewsPath } from "../../lib/domain/news";
import { NewsIndexSection } from "./news-index";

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
    },
    robots: { index, follow: index, googleBot: { index, follow: index } },
  };
}

/** /news keeps Figma section structure with empty media tiles when a series has no stories. */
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
        <NewsIndexSection feed={feed} />
        <CalendarSection events={events} placecards />
      </main>
      <EditorialFooter />
    </>
  );
}
