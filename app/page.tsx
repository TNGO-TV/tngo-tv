import type { Metadata } from "next";
import { defaultHomepage } from "../lib/domain/homepage";
import { publishedHomeMedia } from "../lib/server/home-editorial";
import { listCalendarEvents } from "../lib/server/calendar";
import { homepageNewsFeed } from "../lib/server/home-news";
import { HomepageView } from "./homepage-view";
export const metadata: Metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";
export default async function Home() {
  const [media, news, events] = await Promise.all([
    publishedHomeMedia().catch(() => []),
    homepageNewsFeed(),
    listCalendarEvents({ upcoming: true, limit: 5 }).catch(() => []),
  ]);
  return (
    <HomepageView
      content={defaultHomepage}
      media={media}
      news={news}
      events={events}
    />
  );
}
