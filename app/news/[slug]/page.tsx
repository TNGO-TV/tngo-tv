import { logError } from "../../../lib/server/log";
import type { Metadata } from "next";
import { headers } from "next/headers";
import React from "react";
import { notFound } from "next/navigation";
import { ArticleFrame } from "../article-frame";
import { publicNewsArticle } from "../../../lib/server/home-news";
import { getNewsArticle } from "../../../lib/server/news";
import { safeJsonLd } from "../../../lib/domain/safe-json-ld";
import {
  CANONICAL_ORIGIN,
  hasNewsPhoto,
  articleImage,
  articlePath,
  canonicalArticleUrl,
  isIndexableNewsPath,
  seriesMasthead,
} from "../../../lib/domain/news";
import { newsArticleJsonLd } from "../news-ui";
export const dynamic = "force-dynamic";
const readArticle = React.cache(getNewsArticle);
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await readArticle(slug).catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.news.metadata", error);
    }
    return null;
  });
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
              alt: article.heroImageKey ? article.imageAlt || article.headline : "TNGO",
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
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(newsArticleJsonLd(article)),
        }}
      />
      <ArticleFrame article={article} />
    </>
  );
}
