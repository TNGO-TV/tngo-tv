import { cache } from "react";
import { safeJsonLd } from "../../../lib/domain/safe-json-ld";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopShell } from "../shop-shell";
import { ShopApp } from "../shop-app";
import { ShopError, shopCatalogue, shopProduct } from "../../../lib/server/shop";
import { getPublishedShopCms } from "../../../lib/server/shop-cms";
import { UpsellRail } from "../upsell-rail";
import { buildProductJsonLd, SHOP_ORIGIN } from "../../../lib/domain/shop-seo";
import { getCustomerUser } from "../../customer-auth";

const getProduct = cache((slug: string) => shopProduct(slug));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ product: string }>;
}): Promise<Metadata> {
  const { product: slug } = await params;
  const product = await getProduct(slug).catch(() => null);
  if (!product) {
    return {
      title: "Product | TNGO Store",
      robots: { index: false, follow: false },
    };
  }
  const title = product.seo_title?.trim() || `${product.title} | TNGO Store`;
  const description =
    product.seo_description?.trim() ||
    product.description?.trim().slice(0, 160) ||
    `Shop ${product.title} on TNGO Store — TNGO Members save ${product.member_discount_pct}% and earn Loyalty Points.`;
  const canonical = `${SHOP_ORIGIN}/shop/${encodeURIComponent(product.slug)}`;
  const ogImage = product.image ? `${SHOP_ORIGIN}${product.image}` : undefined;

  return {
    title,
    description,
    alternates: { canonical },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    openGraph: {
      type: "website",
      siteName: "TNGO Store",
      url: canonical,
      title,
      description,
      ...(ogImage ? { images: [{ url: ogImage, alt: product.image_alt || product.title }] } : {}),
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ product: string }> }) {
  const { product: slug } = await params;
  const [product, user, { products }, cms] = await Promise.all([
    getProduct(slug).catch((error) => {
      if (error instanceof ShopError && error.status === 404) notFound();
      throw error;
    }),
    getCustomerUser(),
    shopCatalogue().catch(() => ({ products: [] })),
    getPublishedShopCms(),
  ]);

  const jsonLd = buildProductJsonLd({
    id: product.id,
    title: product.title,
    slug: product.slug,
    subtitle: product.subtitle,
    description: product.description,
    brand: product.brand,
    sku: product.sku,
    collection: product.collection,
    category: product.category,
    priceMinor: product.price_minor,
    compareAtMinor: product.compare_at_minor,
    currency: product.currency,
    stock: product.stock,
    gtin: product.gtin,
    mpn: product.mpn,
    condition: product.condition,
    requiresFfl: product.requires_ffl,
    memberDiscountPct: product.member_discount_pct,
    loyaltyPointsMultiplier: product.loyalty_points_multiplier,
    seoTitle: product.seo_title,
    seoDescription: product.seo_description,
    imageAlt: product.image_alt,
    imageUrl: product.image,
    gallery: product.gallery,
    specs: product.specs,
    updatedAt: product.updated_at,
  });

  return (
    <ShopShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <ShopApp mode="product" id={slug} initialProduct={product} viewer={user?.accountUserId} />
      <div className="tv-container py-8">
        <UpsellRail upsell={cms.upsell} products={products} excludeSlug={product.slug} />
      </div>
    </ShopShell>
  );
}
