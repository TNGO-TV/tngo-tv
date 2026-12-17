import { logError } from "../lib/server/log";
import type { Metadata } from "next";
import { defaultHomepage } from "../lib/domain/homepage";
import { publicHomepage } from "../lib/server/homepage";
import { publishedHomeMedia } from "../lib/server/home-editorial";
import { listCalendarEvents } from "../lib/server/calendar";
import { homepageNewsFeed } from "../lib/server/home-news";
import { getVerifiedFoundingBrandChannels } from "../lib/server/founding-brand-channels";
import { HomepageView } from "./homepage-view";
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  description: "Browse films, brand channels and news on TNGO TV.",
};
export const dynamic = "force-dynamic";
export default async function Home() {
  const [content, media, news, events, brands] = await Promise.all([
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
    getVerifiedFoundingBrandChannels().catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.home.brands", error);
      }
      return [];
    }),
  ]);
  return (
    <HomepageView content={content} media={media} news={news} events={events} brands={brands} />
  );
}
