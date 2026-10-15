import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { FrameFooter } from "../frame-footer";
import { listNewsArticles } from "../../lib/server/news";
import { NEWS_DEFAULT_IMAGE, articleImage, articlePath, displayEditionDate, isIndexableNewsPath, seriesMasthead, type NewsArticleRecord } from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";

const EMPTY = "The first edition is on its way. Check back on Monday morning.";
const DESCRIPTION = "The week in shooting sports, hunting and the firearms and defence industry. The Monday MUSE leads every Monday; every story links its sources.";

function CardImage({ article, sizes, lazy }: { article: NewsArticleRecord; sizes: string; lazy?: boolean }) {
  const alt = article.imageAlt || article.headline;
  return <img src={articleImage(article, 1280)} srcSet={heroSrcSet(article.heroImageKey!)}
    sizes={sizes} alt={alt} width={1600} height={900} loading={lazy ? "lazy" : undefined} decoding="async" />;
}

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, "/news");
  return {
    title: "News | TNGO TV",
    description: DESCRIPTION,
    alternates: { canonical: "https://tngo.tv/news", types: { "application/rss+xml": "https://tngo.tv/news/rss.xml" } },
    openGraph: { title: "TNGO News", description: DESCRIPTION, url: "https://tngo.tv/news", type: "website", images: [{ url: NEWS_DEFAULT_IMAGE, width: 1920, height: 1080 }] },
    robots: { index, follow: index, googleBot: { index, follow: index } },
  };
}

export default async function NewsIndexPage() {
  const [result] = await Promise.allSettled([listNewsArticles({ limit: 30 })]);
  const articles = result.status === "fulfilled" ? result.value : [];
  const [lead, ...rest] = articles;
  return (
    <main className="framePage newsIndex">
      <p className="frameKicker">TNGO News</p>
      <h1>News</h1>
      {result.status === "rejected" && <p className="frameIntro" role="status">News could not load. <Link href="/news">Try again</Link></p>}
      {result.status === "fulfilled" && <p className="frameIntro">{lead ? DESCRIPTION : EMPTY}</p>}
      <div className="frameArtwork">
        {lead ? (
          <a className="newsLeadCard frameSlot frameWide" href={articlePath(lead.slug)}>
            {lead.heroImageKey
              ? <CardImage article={lead} sizes="100vw" />
              : <p className="frameSlotLabel">Lead story · 16:9</p>}
            <span className="frameVisuallyHidden">{lead.headline}</span>
          </a>
        ) : (
          <div className="frameSlot frameWide" role="img" aria-label="Lead story, 16:9">
            <p className="frameSlotLabel">Lead story · 16:9</p>
          </div>
        )}
      </div>
      {rest.length > 0 && (
        <section className="frameSection" aria-label="Earlier editions">
          <h2>Earlier editions</h2>
          {rest.map(article => (
            <a key={article.slug} className="frameRow" href={articlePath(article.slug)}>
              <i aria-hidden="true" />
              <span>{article.headline}<small><span>{seriesMasthead(article.series)}</span> · <time dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time></small></span>
            </a>
          ))}
        </section>
      )}
      <FrameFooter extra={<p className="frameLegal"><a href="/news/rss.xml">RSS feed</a></p>} />
    </main>
  );
}
