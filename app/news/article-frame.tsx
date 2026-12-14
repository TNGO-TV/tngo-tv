import React from "react";
import Link, { PublicAnchor } from "../visitor-navigation";
import { logError } from "../../lib/server/log";
import { spotlightMedia } from "../../lib/server/news-spotlight";
import { getPublicWatchFilm } from "../../lib/server/public-watch-film";
import { publicNewsArticle } from "../../lib/server/home-news";
import { listNewsArticles, relatedNews } from "../../lib/server/news";
import {
  NEWS_SERIES,
  articleImage,
  articlePath,
  displayEditionDate,
  findSeries,
  hasNewsPhoto,
  parseBody,
  seriesTitle,
  type NewsArticleRecord,
  type NewsBlock,
} from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";
import { NewsStoryBody, NEWS_MORE_CARDS, extractArticleHeadings } from "./news-ui";
import { FilmPlayer } from "../watch/film-player";
import "./news-redesign.css";

function estimateReadMinutes(blocks: NewsBlock[]): number {
  let words = 0;
  for (const block of blocks) {
    if ("spans" in block) {
      words += block.spans
        .map((s) => s.t)
        .join(" ")
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;
    } else if (block.type === "ul" || block.type === "ol") {
      for (const item of block.items) {
        words += item
          .map((s) => s.t)
          .join(" ")
          .trim()
          .split(/\s+/)
          .filter(Boolean).length;
      }
    }
  }
  return Math.max(1, Math.round(words / 220));
}

export async function ArticleFrame({
  article,
  preview = false,
}: {
  article: NewsArticleRecord;
  preview?: boolean;
}) {
  const [spotlight, primaryRelated, latestArticles] = await Promise.all([
    spotlightMedia(article).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.spotlight", error);
      }
      return undefined;
    }),
    relatedNews(article, NEWS_MORE_CARDS).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.related", error);
      }
      return [];
    }),
    listNewsArticles({ limit: 8 }).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.latest", error);
      }
      return [];
    }),
  ]);

  // Combine series-related articles with latest published news across all desks so neither
  // the editorial rail nor the bottom 3-column strip ever leaves sparse empty holes.
  const seenSlugs = new Set<string>([article.slug]);
  const mergedMore: NewsArticleRecord[] = [];
  for (const candidate of [...primaryRelated, ...latestArticles]) {
    if (seenSlugs.has(candidate.slug) || !publicNewsArticle(candidate)) continue;
    seenSlugs.add(candidate.slug);
    mergedMore.push(candidate);
  }
  const railStories = latestArticles
    .filter((item) => item.slug !== article.slug && publicNewsArticle(item))
    .slice(0, 4);
  const related = mergedMore.slice(0, NEWS_MORE_CARDS);

  const blocks = parseBody(article.bodyJson).map((block) => {
    if (
      preview &&
      block.type === "image" &&
      block.src.startsWith("/news/body-images/" + article.slug + "/")
    ) {
      return {
        ...block,
        src:
          "/api/studio/news/photo?slug=" +
          encodeURIComponent(article.slug) +
          "&body=" +
          encodeURIComponent(block.src.split("/").at(-1)!),
      };
    }
    return block;
  });

  const headings = extractArticleHeadings(blocks);
  const readMinutes = estimateReadMinutes(blocks);

  const films = Object.fromEntries(
    await Promise.all(
      [...new Set(blocks.flatMap((b) => (b.type === "film" ? [b.id] : [])))].map(async (id) => {
        const film = await getPublicWatchFilm(id);
        return [
          id,
          film && (
            <FilmPlayer
              title={film.title}
              endpoint={
                film.playbackEndpoint ??
                `/api/v1/official-channel-media/${encodeURIComponent(id)}/playback`
              }
              captionsEndpoint={film.captionsEndpoint}
            />
          ),
        ];
      }),
    ),
  );

  const series = findSeries(article.series);
  const review = spotlight?.review;
  const heroSrc = preview
    ? `/api/studio/news/photo?slug=${encodeURIComponent(article.slug)}`
    : hasNewsPhoto(article)
      ? articleImage(article, 1280)
      : null;

  return (
    <main id="main-content" className="tv-surface">
      {/* 1. NEWSROOM DESK SUB-NAVIGATION BAR */}
      <nav aria-label="TNGO Newsroom sections" className="nw-desk-bar">
        <div className="tv-container">
          <div className="nw-desk-inner">
            <div className="nw-desk-links">
              <Link prefetch={false} href="/news" className="nw-desk-pill">
                All News
              </Link>
              {NEWS_SERIES.map((item) => (
                <Link
                  key={item.id}
                  prefetch={false}
                  href={`/news#${item.id}`}
                  className={
                    item.id === article.series ? "nw-desk-pill nw-desk-pill-active" : "nw-desk-pill"
                  }
                >
                  {item.heading}
                </Link>
              ))}
            </div>
            <div className="nw-desk-links">
              <Link prefetch={false} href="/events" className="nw-desk-pill">
                2027 Calendar
              </Link>
              <a href="/news/rss.xml" className="nw-desk-pill">
                RSS
              </a>
            </div>
          </div>
        </div>
      </nav>

      {/* 2. 12-COLUMN BROADCAST ARTICLE LAYOUT */}
      <article className="py-8 lg:py-12">
        <div className="tv-container">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
            {/* MAIN EDITORIAL COLUMN */}
            <div className="min-w-0 lg:col-span-8">
              {/* Top Meta & Sponsor Strip */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-tv-line pb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href="/news" className="tv-btn-ghost">
                    ← Newsroom
                  </Link>
                  <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                    {seriesTitle(article.series)}
                  </span>
                </div>
                {series?.sponsor ? (
                  <PublicAnchor
                    href={series.sponsor.url}
                    entityName={series.sponsor.name}
                    section="news"
                    className="nw-sponsor-lockup"
                  >
                    <span>Sponsored by</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={series.sponsor.logo}
                      width={series.sponsor.logoWidth}
                      height={series.sponsor.logoHeight}
                      alt={series.sponsor.name}
                      loading="lazy"
                    />
                  </PublicAnchor>
                ) : null}
              </div>

              {/* Headline, Standfirst & Byline */}
              <header className="mb-7">
                <h1 className="text-3xl font-bold leading-tight tracking-[-0.025em] text-white sm:text-4xl">
                  {article.headline}
                </h1>
                {article.blurb ? (
                  <p className="mt-4 text-base leading-relaxed text-tv-muted sm:text-lg">
                    {article.blurb}
                  </p>
                ) : null}
                <div className="tv-mono mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-tv-line py-3 text-xs text-tv-muted">
                  <span className="font-semibold text-white">TNGO.TV EDITORIAL DESK</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={article.editionDate}>
                    {displayEditionDate(article.editionDate)}
                  </time>
                  <span aria-hidden="true">·</span>
                  <span>{readMinutes} MIN READ</span>
                  {preview ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-tv-lime">STUDIO PREVIEW</span>
                    </>
                  ) : null}
                </div>
              </header>

              {/* Constrained Zero-Crop 16:9 Lead Photo Frame */}
              {heroSrc ? (
                <figure className="nw-lead-frame">
                  <div className="nw-lead-media">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={heroSrc}
                      srcSet={
                        !preview && article.heroImageKey
                          ? heroSrcSet(article.heroImageKey)
                          : undefined
                      }
                      sizes="(max-width: 1024px) 100vw, 760px"
                      alt={article.imageAlt || article.headline}
                      width={article.heroWidth || 1920}
                      height={article.heroHeight || 1080}
                      loading="eager"
                      fetchPriority="high"
                    />
                  </div>
                  {article.imageAlt || article.imageCredit ? (
                    <figcaption className="nw-lead-caption">
                      <span>{article.imageAlt || article.headline}</span>
                      {article.imageCredit ? (
                        <span className="tv-mono text-[10px] uppercase tracking-wider text-tv-lime">
                          {article.imageCredit}
                        </span>
                      ) : null}
                    </figcaption>
                  ) : null}
                </figure>
              ) : null}

              {/* Story Body */}
              <div className="nw-article-prose">
                <NewsStoryBody blocks={blocks} films={films} />
              </div>

              {/* Brand Spotlight Review Film & Channel Link */}
              {review ? (
                <section className="mt-10 border border-tv-line bg-tv-panel p-6">
                  <div className="tv-mono mb-3 text-xs font-semibold uppercase tracking-wider text-tv-lime">
                    REVIEW FILM
                  </div>
                  <h2 className="mb-4 text-xl font-bold text-white">{review.title}</h2>
                  <FilmPlayer
                    title={review.title}
                    endpoint={
                      review.playbackEndpoint ??
                      `/api/v1/official-channel-media/${encodeURIComponent(review.id)}/playback`
                    }
                    captionsEndpoint={review.captionsEndpoint}
                  />
                </section>
              ) : null}

              {spotlight?.brandHref ? (
                <div className="mt-8 flex flex-wrap gap-3 border-t border-tv-line pt-6">
                  {review ? (
                    <Link
                      prefetch={false}
                      href={`/watch/films/${encodeURIComponent(review.id)}`}
                      className="tv-btn-lime"
                    >
                      Watch Review Film
                    </Link>
                  ) : null}
                  <Link prefetch={false} href={spotlight.brandHref} className="tv-btn-ghost">
                    Visit Brand Channel
                  </Link>
                </div>
              ) : null}
            </div>

            {/* RIGHT STICKY EDITORIAL RAIL */}
            <aside aria-label="Article navigation and latest news" className="lg:col-span-4">
              <div className="nw-rail-sticky">
                {/* Jump Navigation */}
                {headings.length > 0 ? (
                  <section className="nw-rail-card">
                    <h2 className="nw-rail-title">In This Story</h2>
                    <ul className="nw-toc-list">
                      {headings.map((heading) => (
                        <li key={heading.id}>
                          <a href={`#${heading.id}`}>{heading.text}</a>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* Latest Dispatches Across All Desks */}
                {railStories.length > 0 ? (
                  <section className="nw-rail-card">
                    <h2 className="nw-rail-title">Latest Dispatches</h2>
                    <div>
                      {railStories.map((item) => (
                        <Link
                          key={item.slug}
                          prefetch={false}
                          href={articlePath(item.slug)}
                          className="nw-rail-story group"
                        >
                          <div className="nw-rail-thumb">
                            {hasNewsPhoto(item) ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={articleImage(item, 640)}
                                alt={item.imageAlt || item.headline}
                                loading="lazy"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="tv-mono block text-[10px] font-semibold uppercase tracking-wider text-tv-lime">
                              {seriesTitle(item.series)}
                            </span>
                            <h3 className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-white group-hover:text-tv-lime">
                              {item.headline}
                            </h3>
                            <time
                              className="tv-mono mt-1 block text-[11px] text-tv-muted"
                              dateTime={item.editionDate}
                            >
                              {displayEditionDate(item.editionDate)}
                            </time>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* TNGO Network Quick Links */}
                <section className="nw-rail-card">
                  <h2 className="nw-rail-title">TNGO Network</h2>
                  <div className="flex flex-col gap-2">
                    <Link prefetch={false} href="/events" className="tv-btn-ghost">
                      2027 Event Calendar →
                    </Link>
                    <a
                      href="https://shop.tngo.tv"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tv-btn-lime"
                    >
                      Visit TNGO Store →
                    </a>
                    <Link prefetch={false} href="/academy" className="tv-btn-ghost">
                      TNGO Academy Courses →
                    </Link>
                  </div>
                </section>
              </div>
            </aside>
          </div>
        </div>
      </article>

      {/* 3. MORE FROM TNGO NEWS (Always Balanced 3-Column Strip) */}
      {related.length > 0 ? (
        <section className="border-t border-tv-line bg-tv-ink py-12">
          <div className="tv-container">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
                  KEEP READING
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                  More from TNGO News
                </h2>
              </div>
              <Link prefetch={false} href="/news" className="tv-btn-ghost">
                All Newsroom Articles →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <Link
                  prefetch={false}
                  key={item.slug}
                  href={articlePath(item.slug)}
                  className="group flex flex-col border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
                >
                  <div className="aspect-video w-full overflow-hidden border-b border-tv-line bg-tv-ink">
                    {hasNewsPhoto(item) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={articleImage(item, 1280)}
                        srcSet={item.heroImageKey ? heroSrcSet(item.heroImageKey) : undefined}
                        sizes="(max-width: 768px) 100vw, 33vw"
                        alt={item.imageAlt || item.headline}
                        loading="lazy"
                        className="h-full w-full object-contain object-center"
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div>
                      <span className="tv-mono block text-[10px] font-semibold uppercase tracking-wider text-tv-lime">
                        {seriesTitle(item.series)}
                      </span>
                      <h3 className="mt-1.5 text-base font-bold leading-snug text-white group-hover:text-tv-lime">
                        {item.headline}
                      </h3>
                    </div>
                    <time className="tv-mono text-xs text-tv-muted" dateTime={item.editionDate}>
                      {displayEditionDate(item.editionDate)}
                    </time>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
