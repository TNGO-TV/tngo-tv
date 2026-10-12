import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { listNewsArticles } from "../../lib/server/news";
import { NEWS_DEFAULT_IMAGE, articleImage, articlePath, displayEditionDate, isIndexableNewsPath, seriesMasthead, type NewsArticleRecord } from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";

/** One shape everywhere (16:9): the same photo scales between the lead and the side cards, never re-framed. */
function CardImage({ article, sizes, lazy }: { article: NewsArticleRecord; sizes: string; lazy?: boolean }) {
  const alt = article.heroImageKey ? (article.imageAlt || article.headline) : "";
  return <img className="newsCardImage" src={articleImage(article, 1280)} srcSet={article.heroImageKey ? heroSrcSet(article.heroImageKey) : undefined}
    sizes={sizes} alt={alt} width={1600} height={900} loading={lazy ? "lazy" : undefined} decoding="async" />;
}

export const dynamic = "force-dynamic";

const DESCRIPTION = "The TNGO Monday MUSE and TNGO TV news: the week in shooting sports, hunting and the firearms and defence industry, with every source linked.";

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
    <main className="newsIndex">
      <header className="newsIndexHead">
        <p className="newsKicker">TNGO News</p>
        <h1>News</h1>
        <p>The week in shooting sports, hunting and the firearms and defence industry. The Monday MUSE leads every Monday; every story links its sources.</p>
      </header>
      {result.status === "rejected" && <p role="status">News could not load. <Link href="/news">Try again</Link></p>}
      {result.status === "fulfilled" && !lead && <p className="newsEmpty">The first edition is on its way. Check back on Monday morning.</p>}
      {lead && (
        <a className="newsLeadCard" href={articlePath(lead.slug)}>
          <CardImage article={lead} sizes="(max-width: 800px) 100vw, 56vw" />
          <div>
            <p className="newsCardMeta"><span>{seriesMasthead(lead.series)}</span><time dateTime={lead.editionDate}>{displayEditionDate(lead.editionDate)}</time></p>
            <h2>{lead.headline}</h2>
            {lead.blurb && <p>{lead.blurb}</p>}
            <span className="newsRead">Read the full story →</span>
          </div>
        </a>
      )}
      {rest.length > 0 && (
        <section className="newsGrid" aria-label="Earlier editions">
          {rest.map(article => (
            <a key={article.slug} className="newsCard" href={articlePath(article.slug)}>
              <CardImage article={article} sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw" lazy />
              <p className="newsCardMeta"><span>{seriesMasthead(article.series)}</span><time dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time></p>
              <h2>{article.headline}</h2>
              {article.blurb && <p>{article.blurb}</p>}
            </a>
          ))}
        </section>
      )}
      <p className="newsFeedLink"><a href="/news/rss.xml">RSS feed</a></p>
    </main>
  );
}
