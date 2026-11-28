import type { Metadata } from "next";
import { defaultHomepage } from "../lib/domain/homepage";
import { publishedHomeMedia } from "../lib/server/home-editorial";
import { listCalendarEvents } from "../lib/server/calendar";
import { homepageNewsFeed } from "../lib/server/home-news";
import { HomepageView } from "./homepage-view";
import { headers } from "next/headers";
import { homepageFrames } from "./homepage/frames";
import { deviceFromRequest } from "./viewport";
export const metadata: Metadata = {
  metadataBase: null,
  alternates: { canonical: "https://tngo.tv/" },
};
export const dynamic = "force-dynamic";
export default async function Home() {
  const device = deviceFromRequest(await headers());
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
      frames={{ [device]: homepageFrames[device] }}
    />
  );
}
