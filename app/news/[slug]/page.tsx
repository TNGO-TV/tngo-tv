import type { Metadata } from "next";
import { headers } from "next/headers";
import React from "react";
import { notFound } from "next/navigation";
import { spotlightMedia } from "../../../lib/server/news-spotlight";
import { publicNewsArticle } from "../../../lib/server/home-news";
import { getNewsArticle, listNewsArticles } from "../../../lib/server/news";
import {
  CANONICAL_ORIGIN,
  hasNewsPhoto,
  articleImage,
  articlePath,
  canonicalArticleUrl,
  isIndexableNewsPath,
  parseBody,
  seriesMasthead,
} from "../../../lib/domain/news";
import {
  NEWS_MORE_CARDS,
  NewsStoryBody,
  newsArticleJsonLd,
} from "../news-ui";
import { FilmPlayer } from "../../watch/film-player";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/news--_slug.json";
import { articleBindings } from "../article-exact-bindings";

export const dynamic = "force-dynamic";
const readArticle = React.cache(getNewsArticle);
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await readArticle(slug).catch(() => null);
  if (!article || !publicNewsArticle(article))
    return { title: "News | TNGO TV", robots: { index: false, follow: false } };
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, articlePath(slug));
  const image = `${CANONICAL_ORIGIN}${articleImage(article, 1280)}`;
  const url = canonicalArticleUrl(article.slug);
  return {
    title: `${article.headline} | ${seriesMasthead(article.series)}`,
    description: article.blurb || undefined,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title: article.headline,
      description: article.blurb || undefined,
      siteName: "TNGO TV",
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
      images: hasNewsPhoto(article)
        ? [
            {
              url: image,
              width: 1280,
              height: 720,
              alt: article.heroImageKey
                ? article.imageAlt || article.headline
                : "TNGO",
            },
          ]
        : [],
    },
    twitter: {
      card: hasNewsPhoto(article) ? "summary_large_image" : "summary",
      title: article.headline,
      description: article.blurb || undefined,
      images: hasNewsPhoto(article) ? [image] : [],
    },
    robots: {
      index,
      follow: index,
      googleBot: { index, follow: index, "max-image-preview": "large" },
    },
  };
}

export default async function NewsArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await readArticle(slug);
  if (!article || !publicNewsArticle(article)) notFound();
  const [spotlight, articles] = await Promise.all([
    spotlightMedia(article).catch(() => undefined),
    listNewsArticles({ limit: NEWS_MORE_CARDS + 1 }).catch(() => []),
  ]);
  const related = articles
    .filter((other) => other.slug !== article.slug && publicNewsArticle(other))
    .slice(0, NEWS_MORE_CARDS);
  const blocks = parseBody(article.bodyJson);
  const review = spotlight?.review;
  // Brand Spotlight extras (review film page, Stories, Flares, brand channel) follow the body.
  const body = <div className="figmaProse">
    <NewsStoryBody blocks={blocks} />
    {spotlight?.brandHref && <p className="figmaProseLinks">
      {review && <a href={`/watch/films/${encodeURIComponent(review.id)}`}>Review film</a>}
      <a href={spotlight.brandHref}>Brand channel</a>
    </p>}
  </div>;
  const frames = layouts as unknown as RouteLayouts;
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(newsArticleJsonLd(article)).replace(
            /</g,
            "\\u003c",
          ),
        }}
      />
      <FigmaLayoutView layouts={frames} bindings={articleBindings(frames, {
        article, blocks, body, related,
        review: review ? { title: review.title, node: <FilmPlayer title={review.title} endpoint={review.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(review.id)}/playback`} captionsEndpoint={review.captionsEndpoint} /> } : null,
      })} />
    </>
  );
}
