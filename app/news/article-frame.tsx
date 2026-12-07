import React from "react";
import Link, { PublicAnchor } from "../figma-layouts/visitor-navigation";
import { logError } from "../../lib/server/log";
import { spotlightMedia } from "../../lib/server/news-spotlight";
import { getPublicWatchFilm } from "../../lib/server/public-watch-film";
import { publicNewsArticle } from "../../lib/server/home-news";
import { relatedNews } from "../../lib/server/news";
import {
  articleImage,
  articlePath,
  displayEditionDate,
  findSeries,
  hasNewsPhoto,
  parseBody,
  seriesTitle,
  type NewsArticleRecord,
} from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";
import { NewsStoryBody, NEWS_MORE_CARDS } from "./news-ui";
import { FilmPlayer } from "../watch/film-player";
import "./news-redesign.css";

export async function ArticleFrame({
  article,
  preview = false,
}: {
  article: NewsArticleRecord;
  preview?: boolean;
}) {
  const [spotlight, articles] = await Promise.all([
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
  ]);

  const related = articles.filter(publicNewsArticle);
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
    <main id="main-content" className="tngo-news-r1">
      <article className="py-10 lg:py-14">
        <div className="nw-container max-w-4xl">
          {/* Breadcrumb & Series */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-4">
            <div className="flex items-center gap-3">
              <Link href="/news" className="nw-btn-ghost">
                ← Back to Newsroom
              </Link>
              <span className="nw-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
                {seriesTitle(article.series)}
              </span>
            </div>
            {series?.sponsor ? (
              <PublicAnchor
                href={series.sponsor.url}
                target="_blank"
                rel="sponsored noopener noreferrer"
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

          {/* Headline & Metadata */}
          <header className="mb-8">
            <h1 className="text-3xl font-bold leading-[1.1] tracking-[-0.025em] text-white sm:text-5xl">
              {article.headline}
            </h1>
            {article.blurb ? (
              <p className="mt-4 text-lg leading-relaxed text-[#9CA3AF]">{article.blurb}</p>
            ) : null}
            <div className="nw-mono mt-5 flex flex-wrap items-center gap-4 text-xs text-[#9CA3AF]">
              <time dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time>
              {preview ? <span className="text-[#C8E600]">STUDIO PREVIEW</span> : null}
            </div>
          </header>

          {/* Hero Photo */}
          {heroSrc ? (
            <figure className="mb-10">
              <div className="aspect-video w-full overflow-hidden border border-[#262A30] bg-[#141619]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={heroSrc}
                  srcSet={
                    !preview && article.heroImageKey ? heroSrcSet(article.heroImageKey) : undefined
                  }
                  sizes="(max-width: 896px) 100vw, 896px"
                  alt={article.imageAlt || article.headline}
                  width={article.heroWidth || 1920}
                  height={article.heroHeight || 1080}
                  loading="eager"
                  fetchPriority="high"
                  className="h-full w-full object-cover object-center"
                />
              </div>
              {article.imageCredit ? (
                <figcaption className="mt-2 text-xs text-[#9CA3AF]">
                  {article.imageCredit}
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
            <section className="mt-10 border border-[#262A30] bg-[#141619] p-6">
              <div className="nw-mono mb-3 text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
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
            <div className="mt-8 flex flex-wrap gap-3 border-t border-[#262A30] pt-6">
              {review ? (
                <Link
                  prefetch={false}
                  href={`/watch/films/${encodeURIComponent(review.id)}`}
                  className="nw-btn-lime"
                >
                  Watch Review Film
                </Link>
              ) : null}
              <Link prefetch={false} href={spotlight.brandHref} className="nw-btn-ghost">
                Visit Brand Channel
              </Link>
            </div>
          ) : null}
        </div>
      </article>

      {/* Related Stories */}
      {related.length > 0 ? (
        <section className="border-t border-[#262A30] py-12">
          <div className="nw-container">
            <h2 className="mb-6 text-2xl font-bold tracking-tight text-white">
              More from TNGO News
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <Link
                  prefetch={false}
                  key={item.slug}
                  href={articlePath(item.slug)}
                  className="group flex flex-col border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
                >
                  <div className="aspect-video w-full overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
                    {hasNewsPhoto(item) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={articleImage(item, 1280)}
                        srcSet={item.heroImageKey ? heroSrcSet(item.heroImageKey) : undefined}
                        sizes="(max-width: 768px) 100vw, 33vw"
                        alt={item.imageAlt || item.headline}
                        loading="lazy"
                        className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <h3 className="text-base font-bold leading-snug text-white group-hover:text-[#C8E600]">
                      {item.headline}
                    </h3>
                    <time className="nw-mono text-xs text-[#9CA3AF]" dateTime={item.editionDate}>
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
