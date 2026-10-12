import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getNewsArticle } from "../../../lib/server/news";
import {
  CANONICAL_ORIGIN, articleImage, articlePath, canonicalArticleUrl, displayEditionDate,
  isIndexableNewsPath, parseBody, seriesMasthead,
} from "../../../lib/domain/news";
import { ArticleBody } from "../article-body";
import { heroSrcSet } from "../../../lib/domain/news-image";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getNewsArticle(slug).catch(() => null);
  if (!article) return { title: "Story not found | TNGO TV", robots: { index: false, follow: false } };
  const host = (await headers()).get("host") ?? "";
  const index = isIndexableNewsPath(host, articlePath(slug));
  const image = `${CANONICAL_ORIGIN}${articleImage(article, 1280)}`;
  const url = canonicalArticleUrl(article.slug);
  return {
    title: `${article.headline} | ${seriesMasthead(article.series)}`,
    description: article.blurb || article.headline,
    alternates: { canonical: url },
    openGraph: {
      type: "article", url, title: article.headline, description: article.blurb || undefined, siteName: "TNGO TV",
      publishedTime: article.publishedAt, modifiedTime: article.updatedAt,
      images: [{ url: image, width: 1280, height: 720, alt: article.heroImageKey ? (article.imageAlt || article.headline) : "TNGO" }],
    },
    twitter: { card: "summary_large_image", title: article.headline, description: article.blurb || undefined, images: [image] },
    robots: { index, follow: index, googleBot: { index, follow: index, "max-image-preview": "large" } },
  };
}

export default async function NewsArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await getNewsArticle(slug);
  if (!article) notFound();
  const masthead = seriesMasthead(article.series);
  const blocks = parseBody(article.bodyJson);
  // The Newsroom writes its own date line as the first italic paragraph; show ours only when it is absent.
  const first = blocks[0];
  const hasDateLine = first?.type === "p" && first.spans.every(span => span.i || !span.t.trim());
  const image = `${CANONICAL_ORIGIN}${articleImage(article, 1920)}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.headline.slice(0, 110),
    description: article.blurb || undefined,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    image: [image],
    mainEntityOfPage: canonicalArticleUrl(article.slug),
    author: { "@type": "Organization", name: "TNGO TV", url: CANONICAL_ORIGIN },
    publisher: { "@type": "Organization", name: "TNGO TV", url: CANONICAL_ORIGIN, logo: { "@type": "ImageObject", url: `${CANONICAL_ORIGIN}/branding/tngo-white.png` } },
  };
  return (
    <main className="newsArticle">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <article>
        <header className="newsMasthead">
          <Link className="newsBack" href="/news">← News</Link>
          <p className="newsKicker">{masthead}</p>
          <h1>{article.headline}</h1>
          {!hasDateLine && <p className="newsDate"><time dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time></p>}
        </header>
        {article.heroImageKey && (
          <figure className="newsHero">
            <img src={articleImage(article, 1280)} srcSet={heroSrcSet(article.heroImageKey)} sizes="(max-width: 800px) 100vw, 760px"
              alt={article.imageAlt || article.headline} width={1600} height={900} fetchPriority="high" />
            {article.imageCredit && <figcaption>{article.imageCredit}</figcaption>}
          </figure>
        )}
        <ArticleBody blocks={blocks} />
      </article>
      <footer className="newsArticleFoot">
        <Link href="/news">More from TNGO News →</Link>
      </footer>
    </main>
  );
}
