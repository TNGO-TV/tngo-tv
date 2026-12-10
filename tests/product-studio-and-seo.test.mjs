import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("Product Studio D1 migration 0232 persists rich merchandising/SEO fields and keeps COGS private", async (t) => {
  const { db } = await d1Fixture(t);
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => db });
  const saved = await shop.saveShopProduct(
    {
      title: "TNGO x Cerakote Sniper Grey Range Kit",
      slug: "tngo-cerakote-range-kit",
      brand: "TNGO Collabs",
      sku: "TNGO-CK-001",
      subtitle: "Limited-run H-Series Cerakote range kit",
      description:
        "Built for shooters with H-Series Sniper Grey Cerakote, serialized card, and custom foam insert.",
      collection: "tngo-collabs",
      category: "Sporting Goods > Range Gear",
      tags: ["cerakote", "collab", "range-kit"],
      priceMinor: 14900,
      compareAtMinor: 17900,
      costMinor: 6800,
      memberDiscountPct: 12,
      loyaltyPointsMultiplier: 15,
      stock: 25,
      lowStockThreshold: 4,
      status: "published",
      fulfillmentType: "collab",
      requiresFfl: false,
      ageGate: 18,
      requiresAdultSignature: false,
      weightGrams: 1250,
      dimensions: { lengthMm: 320, widthMm: 220, heightMm: 90 },
      gtin: "012345678905",
      mpn: "CK-SNIPER-01",
      condition: "new",
      featured: true,
      badge: "Custom Cerakote",
      specs: [
        { label: "Coating", value: "H-Series Cerakote" },
        { label: "Origin", value: "Made in USA" },
      ],
      variants: [
        {
          id: "v1",
          title: "Sniper Grey",
          sku: "TNGO-CK-001-SG",
          priceMinor: 14900,
          stock: 15,
          options: { Finish: "Sniper Grey" },
        },
      ],
      videoUrl: "/watch",
      seoTitle: "TNGO Cerakote Sniper Grey Range Kit | TNGO Store",
      seoDescription:
        "Shop the TNGO Cerakote Sniper Grey Range Kit — TNGO Members save 12% and earn Loyalty Points on every purchase.",
      seoFocusKeyword: "Cerakote range kit",
      imageAlt: "TNGO Cerakote Sniper Grey Range Kit studio view",
    },
    db,
  );
  assert.ok(saved.id);
  assert.equal(saved.version, 1);

  const publicItem = await shop.shopProduct("tngo-cerakote-range-kit", db);
  assert.equal(publicItem.brand, "TNGO Collabs");
  assert.equal(publicItem.sku, "TNGO-CK-001");
  assert.equal(publicItem.collection, "tngo-collabs");
  assert.equal(publicItem.compare_at_minor, 17900);
  assert.equal(publicItem.member_discount_pct, 12);
  assert.equal(publicItem.loyalty_points_multiplier, 15);
  assert.equal(publicItem.badge, "Custom Cerakote");
  assert.equal(publicItem.specs.length, 2);
  assert.equal(publicItem.variants.length, 1);
  assert.equal(publicItem.seo_title, "TNGO Cerakote Sniper Grey Range Kit | TNGO Store");
  // Private studio economics must NEVER leak to publicProduct
  assert.equal("cost_minor" in publicItem, false);
  assert.equal("low_stock_threshold" in publicItem, false);

  // Minimal status toggle must preserve all rich fields
  await shop.saveShopProduct(
    {
      id: saved.id,
      version: saved.version,
      title: "TNGO x Cerakote Sniper Grey Range Kit",
      slug: "tngo-cerakote-range-kit",
      priceMinor: 14900,
      stock: 25,
      status: "published",
    },
    db,
  );
  const afterMinimal = await shop.shopProduct("tngo-cerakote-range-kit", db);
  assert.equal(afterMinimal.brand, "TNGO Collabs");
  assert.equal(afterMinimal.specs.length, 2);
});

test("Bulk CSV import creates new products and updates existing slugs cleanly", async (t) => {
  const { db } = await d1Fixture(t);
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => db });
  const first = await shop.bulkSaveShopProducts(
    [
      {
        title: "TNGO Range Cap",
        slug: "tngo-range-cap",
        brand: "TNGO",
        priceMinor: 3200,
        stock: 40,
        status: "published",
      },
      {
        title: "TNGO Monthly Kit Box",
        slug: "tngo-monthly-kit-box",
        brand: "TNGO Collabs",
        collection: "tngo-collabs",
        priceMinor: 9900,
        stock: 15,
        status: "published",
      },
    ],
    db,
  );
  assert.equal(first.created, 2);
  assert.equal(first.updated, 0);
  assert.equal(first.errors.length, 0);

  const second = await shop.bulkSaveShopProducts(
    [
      {
        title: "TNGO Range Cap v2",
        slug: "tngo-range-cap",
        priceMinor: 3500,
        stock: 50,
        status: "published",
      },
    ],
    db,
  );
  assert.equal(second.created, 0);
  assert.equal(second.updated, 1);

  const updated = await shop.shopProduct("tngo-range-cap", db);
  assert.equal(updated.title, "TNGO Range Cap v2");
  assert.equal(updated.price_minor, 3500);
});

test("SEO analyzer, JSON-LD, Store XML Sitemap, and Google Merchant Center Feed generate valid output", async () => {
  const seo = await loadD1Module("lib/domain/shop-seo.ts");

  const generated = seo.autoGenerateProductSeo({
    title: "Cerakote Range Kit",
    brand: "TNGO Collabs",
    category: "Range Gear",
    priceMinor: 14900,
    memberDiscountPct: 10,
    requiresFfl: false,
  });
  assert.equal(generated.slug, "tngo-collabs-cerakote-range-kit");
  assert.ok(generated.seoTitle.includes("TNGO Store"));
  assert.ok(generated.seoDescription.length >= 90 && generated.seoDescription.length <= 160);

  const analysis = seo.analyzeProductSeo({
    title: "Cerakote Range Kit",
    slug: generated.slug,
    brand: "TNGO Collabs",
    sku: "TNGO-CK-01",
    gtin: "012345678905",
    description:
      "Limited-run TNGO Collab range kit with custom H-Series Cerakote finish, precision organizer tray, and serialized collector card built for daily range use.",
    priceMinor: 14900,
    stock: 20,
    seoTitle: generated.seoTitle,
    seoDescription: generated.seoDescription,
    seoFocusKeyword: generated.seoFocusKeyword,
    imageUrl: "/api/shop/images/p1",
    imageAlt: generated.imageAlt,
    specs: [
      { label: "Finish", value: "H-Series Cerakote" },
      { label: "Origin", value: "USA" },
    ],
  });
  assert.ok(analysis.score >= 85, `Expected SEO score >= 85, got ${analysis.score}`);
  assert.equal(analysis.grade, "Excellent");

  const jsonLd = seo.buildProductJsonLd({
    id: "p1",
    title: "Cerakote Range Kit",
    slug: generated.slug,
    brand: "TNGO Collabs",
    sku: "TNGO-CK-01",
    gtin: "012345678905",
    collection: "tngo-collabs",
    priceMinor: 14900,
    currency: "USD",
    stock: 20,
    imageUrl: "/api/shop/images/p1",
    specs: [{ label: "Finish", value: "H-Series Cerakote" }],
  });
  assert.equal(jsonLd["@context"], "https://schema.org");
  assert.equal(jsonLd["@graph"][0]["@type"], "Product");
  assert.equal(jsonLd["@graph"][0].offers.availability, "https://schema.org/InStock");
  assert.equal(jsonLd["@graph"][1]["@type"], "BreadcrumbList");

  const sitemapXml = seo.buildShopSitemapXml([
    { slug: generated.slug, title: "Cerakote Range Kit", image: "/api/shop/images/p1" },
  ]);
  assert.match(sitemapXml, /<urlset[^>]*xmlns:image=/);
  assert.match(sitemapXml, /https:\/\/shop\.tngo\.tv\/shop\/tngo-collabs-cerakote-range-kit/);
  assert.match(
    sitemapXml,
    /<image:loc>https:\/\/shop\.tngo\.tv\/api\/shop\/images\/p1<\/image:loc>/,
  );

  const feedXml = seo.buildGoogleMerchantFeedXml([
    {
      id: "p1",
      slug: generated.slug,
      title: "Cerakote Range Kit",
      brand: "TNGO Collabs",
      sku: "TNGO-CK-01",
      gtin: "012345678905",
      price_minor: 14900,
      currency: "USD",
      stock: 20,
      condition: "new",
      image: "/api/shop/images/p1",
    },
  ]);
  assert.match(feedXml, /xmlns:g="http:\/\/base\.google\.com\/ns\/1\.0"/);
  assert.match(feedXml, /<g:price>149\.00 USD<\/g:price>/);
  assert.match(feedXml, /<g:availability>in_stock<\/g:availability>/);
  assert.match(feedXml, /<g:gtin>012345678905<\/g:gtin>/);
});
