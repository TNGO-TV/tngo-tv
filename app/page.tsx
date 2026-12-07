import { logError } from "../lib/server/log";
import type { Metadata } from "next";
import { defaultHomepage } from "../lib/domain/homepage";
import { publicHomepage } from "../lib/server/homepage";
import { publishedHomeMedia } from "../lib/server/home-editorial";
import { listCalendarEvents } from "../lib/server/calendar";
import { homepageNewsFeed } from "../lib/server/home-news";
import { HomepageView } from "./homepage-view";
import { headers } from "next/headers";
import { homepageFrames } from "./homepage/frames";
import { deviceFromRequest } from "./viewport";
export const metadata: Metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";
export default async function Home() {
  const device = deviceFromRequest(await headers());
  const [content, media, news, events] = await Promise.all([
    publicHomepage().catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.home.content", error);
      }
      return defaultHomepage;
    }),
    publishedHomeMedia().catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.home.media", error);
      }
      return [];
    }),
    homepageNewsFeed(),
    listCalendarEvents({ upcoming: true, limit: 5 }).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.home.calendar", error);
      }
      return [];
    }),
  ]);
  return (
    <HomepageView
      content={content}
      media={media}
      news={news}
      events={events}
      frames={{ [device]: homepageFrames[device] }}
    />
  );
}
