import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const root = path.resolve(import.meta.dirname, "..");

test("shop_storefront_cms migration persists draft and published CMS state and sanitizes URLs", async (t) => {
  const { db } = await d1Fixture(t);
  const domain = await loadD1Module("lib/domain/shop-cms.ts");
  const server = await loadD1Module("lib/server/shop-cms.ts", {
    getD1: () => ({ ...db, withSession: () => db }),
    ...domain,
  });

  // Defaults returned before any row exists
  const initial = await server.getPublishedShopCms();
  assert.equal(initial.announcement.enabled, true);
  assert.equal(initial.departments.length, 6);

  // Save draft with unsafe URLs — sanitizer strips them cleanly
  const draftState = await server.saveShopCms({
    actor: "owner@tngo.tv",
    publish: false,
    data: {
      ...domain.DEFAULT_SHOP_CMS,
      hero: {
        ...domain.DEFAULT_SHOP_CMS.hero,
        headline: "King of Precision Retail",
        primaryCtaHref: "javascript:alert(1)",
        imageUrl: "http://insecure.example/img.png",
      },
      upsell: {
        ...domain.DEFAULT_SHOP_CMS.upsell,
        freeShippingThresholdMinor: 25000,
        productSlugs: ["tngo-collab-rifle", "INVALID SLUG!"],
      },
    },
  });

  assert.equal(draftState.status, "draft");
  assert.equal(draftState.draft.hero.headline, "King of Precision Retail");
  assert.equal(draftState.draft.hero.primaryCtaHref, "#departments");
  assert.equal(draftState.draft.hero.imageUrl, "");
  assert.equal(draftState.draft.upsell.freeShippingThresholdMinor, 25000);
  // Public published state still returns defaults while unpublished
  assert.equal(
    (await server.getPublishedShopCms()).hero.headline,
    domain.DEFAULT_SHOP_CMS.hero.headline,
  );

  // Publish live
  const pubState = await server.saveShopCms({
    actor: "owner@tngo.tv",
    publish: true,
    data: draftState.draft,
  });
  assert.equal(pubState.status, "published");
  assert.equal((await server.getPublishedShopCms()).hero.headline, "King of Precision Retail");
});

test("/studio/merchandise is completely removed and replaced by /shop/cms inside the shop domain", () => {
  assert.equal(fs.existsSync(path.join(root, "app/studio/merchandise")), false);
  assert.equal(fs.existsSync(path.join(root, "app/shop/cms/page.tsx")), true);
  assert.equal(fs.existsSync(path.join(root, "app/shop/cms/storefront-cms-editor.tsx")), true);
  assert.equal(fs.existsSync(path.join(root, "app/shop/cms/merchandise-app.tsx")), true);
});
