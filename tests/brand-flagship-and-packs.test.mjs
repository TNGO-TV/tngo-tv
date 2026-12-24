import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("listFeaturedBrandProducts strictly caps brand page products at 4 while reporting total store count", async (t) => {
  const { db } = await d1Fixture(t);
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => db });

  for (let i = 1; i <= 6; i++) {
    await shop.saveShopProduct(
      {
        title: `Hardy Rifle Item ${i}`,
        slug: `hardy-rifle-item-${i}`,
        brand: "Hardy Rifle Engineering",
        priceMinor: 10000 * i,
        stock: 5,
        status: "published",
        featured: i <= 2,
      },
      db,
    );
  }

  const showcase = await shop.listFeaturedBrandProducts("Hardy Rifle Engineering", 4, db);
  assert.equal(showcase.products.length, 4);
  assert.equal(showcase.totalCount, 6);
  // Featured items come first
  assert.equal(showcase.products[0].featured, true);
});

test("Brand Onboarding Pack creates D1 record, caps featured products at 4, stores R2 assets, and seeds Store in 1 click", async (t) => {
  const { db } = await d1Fixture(t);
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => db });
  const packs = await loadD1Module("lib/server/brand-onboarding-packs.ts", {
    getD1: () => db,
    saveShopProduct: shop.saveShopProduct,
  });

  const created = await packs.createBrandOnboardingPack(
    {
      brandName: "Hardy Rifle Engineering",
      tagline: "Precision carbon-wrapped rifles & suppressors",
      about: "Built in New Zealand for hunters and precision shooters.",
      websiteUrl: "https://hardyrifleengineering.co.nz",
      contactName: "Dan Hardy",
      contactEmail: "team@hardyrifle.example",
      socialLinks: [{ label: "Instagram", url: "https://instagram.com/hardyrifle" }],
      featuredVideoUrl: "https://youtube.com/watch?v=test123",
      featuredProducts: [
        { title: "Gen 6 Suppressor", priceMinor: 89900, sku: "HRE-G6", requiresFfl: true },
        { title: "Carbon Barrel Blank", priceMinor: 115000, sku: "HRE-CB" },
        { title: "Muzzle Brake", priceMinor: 24900, sku: "HRE-MB" },
        { title: "Range Cap", priceMinor: 3500, sku: "HRE-CAP" },
        { title: "Overflow Product 5 (Must Be Capped)", priceMinor: 9900, sku: "HRE-5" },
      ],
    },
    db,
    "test-secret",
  );

  assert.ok(created.id.startsWith("bpack_"));
  assert.equal(created.slug, "hardy-rifle-engineering");
  assert.equal(
    await packs.verifyPackUploadToken(created.id, created.uploadToken, "test-secret"),
    true,
  );
  assert.equal(await packs.verifyPackUploadToken(created.id, "0".repeat(64), "test-secret"), false);

  // Upload a valid PNG header to fake R2 bucket
  const stored = new Map();
  const bucket = {
    async put(key, body, meta) {
      stored.set(key, { body, meta });
    },
  };
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  await packs.attachBrandPackMedia(created.id, "logo", pngBytes, bucket, db);
  assert.equal(stored.size, 1);

  const list = await packs.listBrandOnboardingPacks(db);
  const berger = list.find((item) => item.id === "pack_berger_bullets");
  assert.ok(berger);
  assert.equal(berger.bannerUrl, "/branding/channels/berger-bullets/hero.webp");
  assert.equal(berger.logoUrl, "/branding/channels/berger-bullets/logo.webp");
  assert.equal(berger.markUrl, "/branding/channels/berger-bullets/logo.webp");
  const zinzan = list.find((item) => item.id === "pack_zin_zan");
  assert.ok(zinzan);
  assert.equal(zinzan.slug, "zin-zan");
  assert.equal(zinzan.brandName, "Zin.Zan");
  assert.equal(zinzan.status, "published");
  assert.equal(zinzan.bannerUrl, "/branding/channels/zin-zan/hero.webp");
  assert.equal(zinzan.logoUrl, "/branding/zinzan-logo.webp");
  assert.equal(zinzan.markUrl, "/branding/zinzan-logo.webp");
  const found = list.find((item) => item.id === created.id);
  assert.ok(found);
  // Strictly capped at 4 featured products
  assert.equal(found.featuredProducts.length, 4);
  assert.ok(found.logoUrl?.includes("/media/logo"));

  // 1-click publish seeds the 4 featured products into shop_products
  const pub = await packs.publishBrandOnboardingPack(created.id, { publishProducts: true }, db);
  assert.equal(pub.published, true);
  assert.equal(pub.productsCreated, 4);

  const showcase = await shop.listFeaturedBrandProducts("Hardy Rifle Engineering", 4, db);
  assert.equal(showcase.products.length, 4);
  assert.equal(showcase.totalCount, 4);
});
