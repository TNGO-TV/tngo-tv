import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { safeJsonLd } from "../../../../lib/domain/safe-json-ld";
import { SHOP_ORIGIN } from "../../../../lib/domain/shop-seo";
import { SHOP_COLLECTIONS, findShopCollection } from "../../../../lib/domain/shop-state-journey";
import { shopCatalogue } from "../../../../lib/server/shop";
import { ShopShell } from "../../shop-shell";
import { StoreCatalogue } from "../../store-catalogue";
import "../../storefront.css";
import "../../shop-internal.css";

export const dynamic = "force-dynamic";

type CollectionSearchParams = Promise<{
  q?: string | string[];
  sort?: string | string[];
  after?: string | string[];
}>;

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const col = findShopCollection(slug);
  if (!col) {
    return {
      title: "Collection | TNGO Store",
      robots: { index: false, follow: false },
    };
  }
  const canonical = `${SHOP_ORIGIN}/shop/collections/${encodeURIComponent(col.slug)}`;
  return {
    title: col.seoTitle,
    description: col.seoDescription,
    alternates: { canonical },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    },
    openGraph: {
      type: "website",
      siteName: "TNGO Store",
      url: canonical,
      title: col.seoTitle,
      description: col.seoDescription,
    },
  };
}

export default async function ShopCollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: CollectionSearchParams;
}) {
  const { slug } = await params;
  const col = findShopCollection(slug);
  if (!col) notFound();

  const resolvedSearch = (await searchParams) ?? {};
  const userQuery = firstParam(resolvedSearch.q).trim().slice(0, 80);
  const sortRaw = firstParam(resolvedSearch.sort);
  const sort =
    sortRaw === "price-asc" || sortRaw === "price-desc" || sortRaw === "newest"
      ? sortRaw
      : "featured";
  const after = firstParam(resolvedSearch.after).trim() || undefined;

  const queryFilter =
    col.filterMode === "query" ? userQuery || col.filterValue : userQuery || undefined;
  const collectionFilter = col.filterMode === "collection" ? col.filterValue : undefined;

  const { products, next } = await shopCatalogue(after, undefined, {
    query: queryFilter,
    collection: collectionFilter,
    sort,
  }).catch(() => ({ products: [], next: null }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "TNGO Store", item: `${SHOP_ORIGIN}/shop` },
          {
            "@type": "ListItem",
            position: 2,
            name: col.title,
            item: `${SHOP_ORIGIN}/shop/collections/${encodeURIComponent(col.slug)}`,
          },
        ],
      },
      {
        "@type": "CollectionPage",
        name: col.title,
        description: col.seoDescription,
        url: `${SHOP_ORIGIN}/shop/collections/${encodeURIComponent(col.slug)}`,
      },
    ],
  };

  return (
    <ShopShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <main id="main-content" className="si-page storeTheme">
        <header className="si-hero">
          <div className="tv-container">
            <nav className="si-breadcrumbs" aria-label="Breadcrumb">
              <Link href="/shop" className="si-breadcrumbLink">
                TNGO Store
              </Link>
              <span aria-hidden="true">/</span>
              <span>{col.title}</span>
            </nav>

            <p className="si-eyebrow">{col.eyebrow}</p>
            <h1 className="si-h1">{col.title}</h1>
            <p className="si-lede">{col.description}</p>

            <div className="si-highlights">
              {col.highlights.map((item) => (
                <span key={item} className="si-highlightChip">
                  <span className="si-highlightDot" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>

            <nav className="si-pillNav" aria-label="Store collections">
              <Link href="/shop" className="si-pill" data-active="false">
                All Store
              </Link>
              {SHOP_COLLECTIONS.map((item) => (
                <Link
                  key={item.slug}
                  href={`/shop/collections/${item.slug}`}
                  className="si-pill"
                  data-active={item.slug === col.slug ? "true" : "false"}
                >
                  {item.title}
                </Link>
              ))}
              <Link href="/shop/configurator" className="si-pill" data-active="false">
                Rifle Configurator
              </Link>
              <Link href="/shop/dealers" className="si-pill" data-active="false">
                Dealer Map
              </Link>
              <Link href="/shop/ffl-guide" className="si-pill" data-active="false">
                How Buying &amp; FFL Works
              </Link>
            </nav>
          </div>
        </header>

        <section className="si-section" aria-label={`${col.title} catalogue`}>
          <div className="tv-container">
            <StoreCatalogue
              products={products}
              query={userQuery}
              collection={collectionFilter ?? ""}
              sort={sort}
              after={after}
              next={next}
            />
          </div>
        </section>
      </main>
    </ShopShell>
  );
}
