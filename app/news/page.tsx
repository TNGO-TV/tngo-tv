import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { listNewsArticles } from "../../lib/server/news";
import { NEWS_DEFAULT_IMAGE, articlePath, displayEditionDate, isIndexableNewsPath, seriesMasthead } from "../../lib/domain/news";

export const dynamic = "force-dynamic";

const DESCRIPTION = "The TNGO Monday MUSE and TNGO TV news: the week in shooting sports, hunting and the firearms and defence industry, with every source linked.";

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, "/news");
  return {
    title: "News | TNGO TV",
    description: DESCRIPTION,
    alternates: { canonical: "https://tngo.tv/news", types: { "application/rss+xml": "https://tngo.tv/news/rss.xml" } },
    openGraph: { title: "TNGO News", description: DESCRIPTION, url: "https://tngo.tv/news", type: "website", images: [{ url: NEWS_DEFAULT_IMAGE, width: 1200, height: 630 }] },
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
          <img src={lead.heroImageUrl ?? NEWS_DEFAULT_IMAGE} alt={lead.heroImageUrl ? (lead.imageAlt || lead.headline) : ""} />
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
              <img src={article.heroImageUrl ?? NEWS_DEFAULT_IMAGE} alt={article.heroImageUrl ? (article.imageAlt || article.headline) : ""} loading="lazy" />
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
