import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { FrameFooter } from "../../frame-footer";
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
    <main className="framePage newsArticle">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <p className="frameKicker">{masthead}</p>
      <h1>{article.headline}</h1>
      <p className="frameIntro">{article.blurb || "The published story appears here."}</p>
      {!hasDateLine && <p className="newsDate"><time dateTime={article.editionDate}>{displayEditionDate(article.editionDate)}</time></p>}
      <div className="frameArtwork">
        {article.heroImageKey ? (
          <figure className="newsHero">
            <div className="frameSlot frameWide">
              <img src={articleImage(article, 1280)} srcSet={heroSrcSet(article.heroImageKey)} sizes="100vw"
                alt={article.imageAlt || article.headline} width={1600} height={900} fetchPriority="high" />
            </div>
            {article.imageCredit && <figcaption>{article.imageCredit}</figcaption>}
          </figure>
        ) : (
          <div className="frameSlot frameWide" role="img" aria-label="Published article image, 16:9">
            <p className="frameSlotLabel">Published article image · 16:9</p>
          </div>
        )}
      </div>
      <section className="frameSection" aria-labelledby="news-story-heading">
        <h2 id="news-story-heading">The story</h2>
        <ArticleBody blocks={blocks} />
      </section>
      <FrameFooter extra={<p className="frameLegal"><Link href="/news">More from TNGO News</Link></p>} />
    </main>
  );
}
