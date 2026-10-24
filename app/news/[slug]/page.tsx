import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EditorialFooter } from "../../editorial/public-shell";
import { spotlightMedia } from "../../../lib/server/news-spotlight";
import { publicNewsArticle } from "../../../lib/server/home-news";
import { getNewsArticle, listNewsArticles } from "../../../lib/server/news";
import {
  CANONICAL_ORIGIN,
  hasNewsPhoto,
  articleImage,
  articlePath,
  canonicalArticleUrl,
  findSeries,
  isIndexableNewsPath,
  parseBody,
  seriesMasthead,
} from "../../../lib/domain/news";
import {
  NEWS_MORE_CARDS,
  NewsArticleView,
  newsArticleJsonLd,
} from "../news-ui";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getNewsArticle(slug).catch(() => null);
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
  const article = await getNewsArticle(slug);
  if (!article || !publicNewsArticle(article)) notFound();
  const spotlight = await spotlightMedia(article);
  const related = (
    await listNewsArticles({ limit: NEWS_MORE_CARDS + 1 }).catch(() => [])
  )
    .filter((other) => other.slug !== article.slug && publicNewsArticle(other))
    .slice(0, NEWS_MORE_CARDS);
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
      <NewsArticleView
        article={article}
        series={findSeries(article.series)}
        blocks={parseBody(article.bodyJson)}
        related={related}
        spotlight={spotlight}
      />
      <EditorialFooter />
    </>
  );
}
