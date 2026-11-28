// TNGO News: index and article building blocks (Figma "TNGO TV", page 05 News).
// Published editorial content; absent or incompatible media keeps its Figma slot.
import Link, { PublicAnchor } from "../figma-layouts/visitor-navigation";
import "../watch/watch.css";
import "./news-placecards.css";
import { FilmPlayer } from "../watch/film-player";
import { Placecard } from "../home-sections/placecard";
import { RowHeading } from "../editorial/public-shell";
import type { SpotlightMedia } from "../../lib/server/news-spotlight";
import type {
  NewsArticleRecord,
  NewsBlock,
  NewsSeries,
  NewsSpan,
  NewsSponsor,
} from "../../lib/domain/news";
import {
  CANONICAL_ORIGIN,
  hasNewsPhoto,
  articleImage,
  articlePath,
  canonicalArticleUrl,
  displayEditionDate,
  seriesTitle,
} from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";

export const NEWS_ROW_CARDS = 3;
export const NEWS_MORE_CARDS = 3;
export function NewsTile({
  article,
  sizes,
  eager,
  className,
}: {
  article?: NewsArticleRecord | null;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  if (!article?.heroImageKey || !hasNewsPhoto(article))
    return <Placecard kind="image" className={className} />;
  return (
    <span className={className ? `edMedia ${className}` : "edMedia"}>
      <>
        {eager && (
          <link
            rel="preload"
            as="image"
            href={articleImage(article, 1280)}
            imageSrcSet={heroSrcSet(article.heroImageKey)}
            imageSizes={sizes}
            fetchPriority="high"
          />
        )}
        <picture>
          <source srcSet={heroSrcSet(article.heroImageKey)} sizes={sizes} />
          <img
            src={articleImage(article, 1280)}
            srcSet={heroSrcSet(article.heroImageKey)}
            sizes={sizes}
            alt={article.imageAlt || article.headline}
            width={article.heroWidth || 1920}
            height={article.heroHeight || 1080}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : undefined}
          />
        </picture>
      </>
    </span>
  );
}
export function NewsCard({ article, sizes }: { article: NewsArticleRecord; sizes: string }) {
  return (
    <PublicAnchor className="edCard" href={articlePath(article.slug)}>
      <NewsTile article={article} sizes={sizes} />
      <h3>{article.headline}</h3>
      <time className="edMeta" dateTime={article.editionDate}>
        {displayEditionDate(article.editionDate)}
      </time>
    </PublicAnchor>
  );
}
export function SponsorLockup({ sponsor }: { sponsor: NewsSponsor; className?: string }) {
  return (
    <span className="edSponsor">
      <span>Sponsored by</span>
      <PublicAnchor href={sponsor.url} rel="sponsored noopener" target="_blank">
        <picture>
          <img
            src={sponsor.logo}
            srcSet={`${sponsor.logo} 1x`}
            loading="lazy"
            width={sponsor.logoWidth}
            height={sponsor.logoHeight}
            alt="ShotBonus"
          />
        </picture>
      </PublicAnchor>
    </span>
  );
}
// ---------- article body ----------
function Spans({ spans }: { spans: NewsSpan[] }) {
  return (
    <>
      {spans.map((span, index) => {
        let node: React.ReactNode = span.t;
        if (span.c) node = <code>{node}</code>;
        if (span.i) node = <em>{node}</em>;
        if (span.b) node = <strong>{node}</strong>;
        if (span.href)
          node = (
            <PublicAnchor href={span.href} rel="noopener" target="_blank">
              {node}
            </PublicAnchor>
          );
        return <span key={index}>{node}</span>;
      })}
    </>
  );
}

export const isItalicLine = (spans: NewsSpan[]) =>
  spans.length > 0 && spans.every((span) => span.i || !span.t.trim());

/** After the opening date line, each story heading may have an italic standfirst and dateline. */
export function paragraphRoles(blocks: NewsBlock[]): Array<string | undefined> {
  const roles: Array<string | undefined> = [];
  let afterHeading = -1;
  blocks.forEach((block, index) => {
    if (block.type === "h2" || block.type === "h3" || block.type === "h4") {
      afterHeading = 0;
      roles.push(undefined);
      return;
    }
    if (block.type === "p") {
      const italic = isItalicLine(block.spans);
      if (index === 0 && italic) {
        roles.push("nwDateLine");
        return;
      }
      roles.push(
        italic && afterHeading === 0
          ? "nwStandfirst"
          : italic && afterHeading === 1
            ? "nwDateline"
            : undefined,
      );
      afterHeading = italic && afterHeading >= 0 && afterHeading < 2 ? afterHeading + 1 : -1;
      return;
    }
    afterHeading = -1;
    roles.push(undefined);
  });
  return roles;
}

export function NewsStoryBody({
  blocks,
  films = {},
}: {
  blocks: NewsBlock[];
  films?: Record<string, React.ReactNode>;
}) {
  const roles = paragraphRoles(blocks);
  return (
    <div className="edBody nwBody">
      {blocks.map((block, index) => {
        if (block.type === "h2")
          return (
            <div key={index} className="nwSectionHead">
              <span className="nwSectionRule" aria-hidden="true" />
              <h2>
                <Spans spans={block.spans} />
              </h2>
            </div>
          );
        if (block.type === "h3" || block.type === "h4")
          return (
            <h3 key={index}>
              <Spans spans={block.spans} />
            </h3>
          );
        if (block.type === "p")
          return (
            <p key={index} className={roles[index]}>
              <Spans spans={block.spans} />
            </p>
          );
        if (block.type === "quote")
          return (
            <blockquote key={index}>
              <Spans spans={block.spans} />
            </blockquote>
          );
        if (block.type === "image")
          return (
            <figure key={index}>
              <picture>
                <img
                  src={block.src}
                  srcSet={`${block.src} 1x`}
                  alt={block.alt}
                  width={block.width ?? 960}
                  height={block.height ?? 540}
                  sizes="(max-width: 960px) 100vw, 960px"
                  loading="lazy"
                  style={{ maxWidth: "100%", height: "auto" }}
                />
              </picture>
              {block.credit && <figcaption>{block.credit}</figcaption>}
            </figure>
          );
        if (block.type === "film")
          return <div key={index}>{films[block.id] ?? <Placecard kind="film" />}</div>;
        if (block.type !== "ul" && block.type !== "ol") return <hr key={index} />;
        const List = block.type;
        return (
          <List key={index}>
            {block.items.map((item, i) => (
              <li key={i}>
                <Spans spans={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

const MORE_SIZES = "(max-width:700px) calc(100vw - 40px),33vw";
export function NewsArticleView({
  article,
  blocks,
  related,
  spotlight,
}: {
  article: NewsArticleRecord;
  series?: NewsSeries;
  blocks: NewsBlock[];
  related: NewsArticleRecord[];
  spotlight?: SpotlightMedia;
}) {
  const review = spotlight?.review;
  return (
    <main className="edPage edArticlePage">
      <article className="edSection edArticle">
        <Link prefetch={false} href="/news">
          News
        </Link>
        {review && (
          <FilmPlayer
            className="edArticleFilm"
            title={review.title}
            endpoint={
              review.playbackEndpoint ??
              `/api/v1/official-channel-media/${encodeURIComponent(review.id)}/playback`
            }
            captionsEndpoint={review.captionsEndpoint}
          />
        )}
        <h1>{article.headline}</h1>
        <time className="edMeta" dateTime={article.editionDate}>
          {displayEditionDate(article.editionDate)}
        </time>
        {!review && <NewsTile article={article} sizes="100vw" eager />}
        {!review && hasNewsPhoto(article) && article.imageCredit && (
          <p className="edMeta">{article.imageCredit}</p>
        )}
        <NewsStoryBody blocks={blocks} />
        {spotlight?.brandHref && (
          <nav className="edArticleLinks" aria-label="Brand Spotlight">
            {review && (
              <PublicAnchor href={`/watch/films/${encodeURIComponent(review.id)}`}>
                Review film
              </PublicAnchor>
            )}
            {spotlight.stories.length > 0 && (
              <PublicAnchor href="#spotlight-stories">Stories</PublicAnchor>
            )}
            {spotlight.flares.length > 0 && (
              <PublicAnchor href="#spotlight-flares">Flares</PublicAnchor>
            )}
            <PublicAnchor href={spotlight.brandHref}>Brand channel</PublicAnchor>
          </nav>
        )}
      </article>
      {spotlight && spotlight.stories.length > 0 && (
        <section className="edSection edPortrait" id="spotlight-stories">
          <h2>Stories</h2>
          <div className="edGrid">
            {spotlight.stories.map((s) => (
              <PublicAnchor
                className="edCard"
                href={`/watch/films/${encodeURIComponent(s.id)}`}
                key={s.id}
              >
                {/* The public reader can return a 16:9 channel hero, not a verified 9:16 Story poster. */}
                <h3>{s.title}</h3>
              </PublicAnchor>
            ))}
          </div>
        </section>
      )}
      {spotlight && spotlight.flares.length > 0 && (
        <section className="edSection edFlares" id="spotlight-flares">
          <h2>Flares</h2>
          <div className="edGrid">
            {spotlight.flares.map((f) => (
              <PublicAnchor className="edCard" href={`${spotlight.brandHref}#flares`} key={f.id}>
                <span className="edMedia">
                  <picture>
                    <img
                      src={f.imagePath}
                      srcSet={`${f.imagePath} 1x`}
                      alt={f.alt}
                      width={f.width}
                      height={f.height}
                      loading="lazy"
                    />
                  </picture>
                </span>
                {f.body && <h3>{f.body}</h3>}
              </PublicAnchor>
            ))}
          </div>
        </section>
      )}
      <section className="edSection edRelated">
        <RowHeading title="Related stories" href="/news" />
        <div className="edGrid">
          {related.slice(0, 3).map((a) => (
            <NewsCard key={a.slug} article={a} sizes={MORE_SIZES} />
          ))}
          {Array.from({ length: Math.max(0, 3 - related.length) }, (_, i) => (
            <div key={`related-empty-${i}`} className="edCard edPlacecardCard" aria-hidden="true">
              <span className="edMedia edPlacecard" data-placeholder-kind="image" />
              <span className="edTextPlaceholder edPlacecardText" data-placeholder="text">
                Title
              </span>
              <span
                className="edTextPlaceholder edPlacecardText edPlacecardMetaText"
                data-placeholder="text"
              >
                Label
              </span>
            </div>
          ))}
        </div>
      </section>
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
    image: hasNewsPhoto(article)
      ? [`${CANONICAL_ORIGIN}${articleImage(article, 1920)}`]
      : undefined,
    articleSection: seriesTitle(article.series),
    mainEntityOfPage: canonicalArticleUrl(article.slug),
    author: { "@type": "Organization", name: "TNGO TV", url: CANONICAL_ORIGIN },
    publisher: {
      "@type": "Organization",
      name: "TNGO TV",
      url: CANONICAL_ORIGIN,
      logo: {
        "@type": "ImageObject",
        url: `${CANONICAL_ORIGIN}/branding/tngo-white.png`,
      },
    },
  };
}
