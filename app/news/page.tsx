import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { homepageNewsFeed } from "../../lib/server/home-news";
import { listCalendarEvents } from "../../lib/server/calendar";
import { isIndexableNewsPath } from "../../lib/domain/news";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/news.json";
import { newsBindings } from "./news-exact-bindings";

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

/** /news is the approved News frame: Feature, the latest four, the series rows and the Sporting
 * calendar. Sections never hide; unfilled slots keep their placeholders (owner, 27 Oct). */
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
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={newsBindings(frames, feed, events)} />;
}
