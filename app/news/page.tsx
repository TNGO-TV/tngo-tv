import type { Metadata } from "next";
import { headers } from "next/headers";
import { FrameFooter } from "../frame-footer";
import { listNewsArticles, listNewsBySeries } from "../../lib/server/news";
import { NEWS_DEFAULT_IMAGE, NEWS_SERIES, isIndexableNewsPath } from "../../lib/domain/news";
import { NEWS_ROW_CARDS, NewsIndexView } from "./news-ui";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, "/news");
  return {
    title: "News | TNGO TV",
    alternates: { canonical: "https://tngo.tv/news", types: { "application/rss+xml": "https://tngo.tv/news/rss.xml" } },
    openGraph: { title: "TNGO News", url: "https://tngo.tv/news", type: "website", images: [{ url: NEWS_DEFAULT_IMAGE, width: 1920, height: 1080 }] },
    robots: { index, follow: index, googleBot: { index, follow: index } },
  };
}

/** News index: the newest Approved story as the lead, then one row per series with that series' newest stories (the lead included, so every series row is complete). Unavailable data shows empty tiles. */
export default async function NewsIndexPage() {
  const lead = (await listNewsArticles({ limit: 1 }).catch(() => []))[0] ?? null;
  const rows = await listNewsBySeries(NEWS_ROW_CARDS)
    .catch(() => NEWS_SERIES.map(series => ({ series, articles: [] })));
  return (
    <>
      <NewsIndexView lead={lead} rows={rows} />
      <div className="nwFoot"><FrameFooter /></div>
    </>
  );
}
