// TNGO News: index and article building blocks (Figma "TNGO TV", page 05 News).
// Text is only headings, Notion story content and "sponsored by"; empty slots are plain 16:9 tiles.
import type { NewsArticleRecord, NewsBlock, NewsSeries, NewsSpan, NewsSponsor } from "../../lib/domain/news";
import { CANONICAL_ORIGIN, articleImage, articlePath, canonicalArticleUrl, displayEditionDate, seriesTitle } from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";

export const NEWS_ROW_CARDS = 4;
export const NEWS_MORE_CARDS = 3;

/** A 16:9 tile. Any landscape photo (4:3, 3:2, 16:9) fills it with object-fit: cover; no photo leaves it empty. */
export function NewsTile({ article, sizes, eager, className }: { article?: NewsArticleRecord | null; sizes: string; eager?: boolean; className?: string }) {
  const key = article?.heroImageKey;
  return (
    <span className={className ? `nwTile ${className}` : "nwTile"} aria-hidden={key ? undefined : true}>
      {key && article && <img src={articleImage(article, 1280)} srcSet={heroSrcSet(key)} sizes={sizes}
        alt={article.imageAlt || article.headline} width={1600} height={900}
        loading={eager ? undefined : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />}
    </span>
  );
}

export function NewsCard({ article, sizes }: { article: NewsArticleRecord; sizes: string }) {
  return (
    <a className="nwCard" href={articlePath(article.slug)}>
      <NewsTile article={article} sizes={sizes} />
      <time className="nwCardDate" dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time>
      <h3 className="nwCardTitle">{article.headline}</h3>
    </a>
  );
}

/** An empty card: tile and text bars, decorative only. */
export function NewsEmptyCard() {
  return (
    <div className="nwCard nwCardEmpty" aria-hidden="true">
      <span className="nwTile" />
      <span className="nwBar nwBarDate" />
      <span className="nwBar nwBarTitle" />
      <span className="nwBar nwBarTitle nwBarShort" />
    </div>
  );
}

export function NewsCards({ articles, count, sizes, className }: { articles: NewsArticleRecord[]; count: number; sizes: string; className?: string }) {
  return (
    <div className={className ? `nwCards ${className}` : "nwCards"}>
      {articles.slice(0, count).map(article => <NewsCard key={article.slug} article={article} sizes={sizes} />)}
      {Array.from({ length: Math.max(count - articles.length, 0) }, (_, i) => <NewsEmptyCard key={`empty-${i}`} />)}
    </div>
  );
}

export function SponsorLockup({ sponsor, className }: { sponsor: NewsSponsor; className?: string }) {
  return (
    <span className={className ? `nwSponsor ${className}` : "nwSponsor"}>
      <span className="nwSponsorLabel">sponsored by</span>
      <a className="nwSponsorLogo" href={sponsor.url} rel="sponsored noopener" target="_blank">
        <img src={sponsor.logo} width={sponsor.logoWidth} height={sponsor.logoHeight} alt={sponsor.name} />
      </a>
    </span>
  );
}

const ROW_SIZES = "(max-width: 700px) 82vw, (max-width: 1367px) 320px, (min-width: 1600px) 416px, 318px";

export function NewsSeriesRow({ series, articles }: { series: NewsSeries; articles: NewsArticleRecord[] }) {
  const id = `news-${series.id}`;
  return (
    <section className="nwSeries" aria-labelledby={id} data-series={series.id}>
      <div className={series.sponsor ? "nwSeriesHead nwSeriesHeadSponsored" : "nwSeriesHead"}>
        <h2 id={id}>{series.heading}</h2>
        {series.sponsor && <><span className="nwRule" aria-hidden="true" /><SponsorLockup sponsor={series.sponsor} /></>}
      </div>
      <NewsCards articles={articles} count={NEWS_ROW_CARDS} sizes={ROW_SIZES} />
    </section>
  );
}

export function NewsIndexView({ lead, rows }: { lead: NewsArticleRecord | null; rows: Array<{ series: NewsSeries; articles: NewsArticleRecord[] }> }) {
  return (
    <main className="nwPage nwIndex">
      <div className="nwTitle">
        <h1>News</h1>
        {lead
          ? <a className="nwLead" href={articlePath(lead.slug)}><NewsTile article={lead} sizes="100vw" eager /><span className="frameVisuallyHidden">{lead.headline}</span></a>
          : <NewsTile className="nwLead" sizes="100vw" />}
      </div>
      {rows.map(row => <NewsSeriesRow key={row.series.id} series={row.series} articles={row.articles} />)}
    </main>
  );
}

// ---------- article body ----------
function Spans({ spans }: { spans: NewsSpan[] }) {
  return <>{spans.map((span, index) => {
    let node: React.ReactNode = span.t;
    if (span.c) node = <code>{node}</code>;
    if (span.i) node = <em>{node}</em>;
    if (span.b) node = <strong>{node}</strong>;
    if (span.href) node = <a href={span.href} rel="noopener" target="_blank">{node}</a>;
    return <span key={index}>{node}</span>;
  })}</>;
}

export const isItalicLine = (spans: NewsSpan[]) => spans.length > 0 && spans.every(span => span.i || !span.t.trim());

/** Roles for paragraphs: the opening italic line is the date line; after a story heading the first italic paragraph is the standfirst and the next the dateline. */
export function paragraphRoles(blocks: NewsBlock[]): Array<string | undefined> {
  const roles: Array<string | undefined> = [];
  let afterHeading = -1;
  blocks.forEach((block, index) => {
    if (block.type === "h2" || block.type === "h3" || block.type === "h4") { afterHeading = 0; roles.push(undefined); return; }
    if (block.type === "p") {
      const italic = isItalicLine(block.spans);
      if (index === 0 && italic) { roles.push("nwDateLine"); return; }
      roles.push(italic && afterHeading === 0 ? "nwStandfirst" : italic && afterHeading === 1 ? "nwDateline" : undefined);
      afterHeading = italic && afterHeading >= 0 && afterHeading < 2 ? afterHeading + 1 : -1;
      return;
    }
    afterHeading = -1; roles.push(undefined);
  });
  return roles;
}

export function NewsStoryBody({ blocks }: { blocks: NewsBlock[] }) {
  const roles = paragraphRoles(blocks);
  return <div className="nwBody">{blocks.map((block, index) => {
    if (block.type === "h2") return <div key={index} className="nwSectionHead"><span className="nwSectionRule" aria-hidden="true" /><h2><Spans spans={block.spans} /></h2></div>;
    if (block.type === "h3" || block.type === "h4") return <h3 key={index}><Spans spans={block.spans} /></h3>;
    if (block.type === "p") return <p key={index} className={roles[index]}><Spans spans={block.spans} /></p>;
    if (block.type === "quote") return <blockquote key={index}><Spans spans={block.spans} /></blockquote>;
    if (block.type !== "ul" && block.type !== "ol") return <hr key={index} />;
    const List = block.type;
    return <List key={index}>{block.items.map((item, i) => <li key={i}><Spans spans={item} /></li>)}</List>;
  })}</div>;
}

const MORE_SIZES = "(max-width: 700px) 82vw, (max-width: 1367px) 320px, (min-width: 1600px) 568px, 432px";

export function NewsArticleView({ article, series, blocks, related }: { article: NewsArticleRecord; series?: NewsSeries; blocks: NewsBlock[]; related: NewsArticleRecord[] }) {
  const opensWithDate = blocks[0]?.type === "p" && isItalicLine(blocks[0].spans);
  return (
    <main className="nwPage nwArticle">
      <header className="nwArticleHead">
        <p className="nwEdition">
          <span>{series?.masthead ?? "TNGO News"}</span>
          {series?.sponsor && <SponsorLockup sponsor={series.sponsor} className="nwSponsorSmall" />}
        </p>
        <h1>{article.headline}</h1>
        {article.blurb && <p className="nwBlurb">{article.blurb}</p>}
      </header>
      <figure className="nwHero">
        <NewsTile article={article} sizes="100vw" eager className="nwHeroTile" />
        {article.heroImageKey && article.imageCredit && <figcaption className="nwCredit">{article.imageCredit}</figcaption>}
      </figure>
      <div className="nwStory">
        <article className="nwColumn" aria-label={article.headline}>
          {!opensWithDate && <p className="nwDateLine"><time dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time></p>}
          <NewsStoryBody blocks={blocks} />
        </article>
        <section className="nwMore" aria-labelledby="news-more">
          <h2 id="news-more">More from TNGO News</h2>
          <NewsCards articles={related} count={NEWS_MORE_CARDS} sizes={MORE_SIZES} className="nwCardsMore" />
        </section>
      </div>
    </main>
  );
}

/** schema.org NewsArticle for search engines. */
export function newsArticleJsonLd(article: NewsArticleRecord) {
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.headline.slice(0, 110),
    description: article.blurb || undefined,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    image: [`${CANONICAL_ORIGIN}${articleImage(article, 1920)}`],
    articleSection: seriesTitle(article.series),
    mainEntityOfPage: canonicalArticleUrl(article.slug),
    author: { "@type": "Organization", name: "TNGO TV", url: CANONICAL_ORIGIN },
    publisher: { "@type": "Organization", name: "TNGO TV", url: CANONICAL_ORIGIN, logo: { "@type": "ImageObject", url: `${CANONICAL_ORIGIN}/branding/tngo-white.png` } },
  };
}

